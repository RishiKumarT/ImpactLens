import { ArrowUpRight, Boxes, FolderKanban, Pencil, Plus, Search, Trash2, Waypoints } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { createProject, deleteProject, listProjects, updateProject } from '../api/projects.js';
import ActionDialog from '../components/ActionDialog.jsx';
import { Button, EmptyState, ErrorState, IconButton, LoadingState, SearchField, SuccessNotice } from '../components/ui.jsx';
import { metadataFields, validateMetadata } from '../features/forms.js';
import { useResource } from '../hooks/useResource.js';

const dates = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

function ProjectMetrics({ projects }) {
  const items = [
    { label: 'Projects', count: projects.length, icon: FolderKanban },
    { label: 'Components', count: projects.reduce((sum, project) => sum + project.componentCount, 0), icon: Boxes },
    { label: 'Dependencies', count: projects.reduce((sum, project) => sum + project.dependencyCount, 0), icon: Waypoints },
  ];

  return (
    <dl className="metrics" aria-label="Workspace totals">
      {items.map(({ label, count, icon: Icon }) => (
        <div className="metric" key={label}>
          <dt><Icon size={16} aria-hidden="true" />{label}</dt><dd>{count}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function ProjectsPage() {
  const { data: projects, error, loading, refresh } = useResource(listProjects);
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState(null);
  const [notice, setNotice] = useState('');
  const query = search.trim().toLowerCase();
  const visible = projects?.filter((project) => [project.name, project.description].some((text) => text?.toLowerCase().includes(query)));
  const locked = loading || Boolean(error);
  const selected = editor?.project;
  const deleting = editor?.kind === 'delete';
  const editing = editor?.kind === 'edit';

  async function save(values) {
    const payload = { name: values.name?.trim(), description: values.description?.trim() ?? '' };
    if (deleting) await deleteProject(selected._id);
    else if (editing) await updateProject(selected._id, payload);
    else await createProject(payload);
    setNotice(deleting ? 'Project deleted.' : editing ? 'Project updated.' : 'Project created.');
    await refresh();
    setEditor(null);
  }

  const newProject = <Button variant="primary" onClick={() => setEditor({ kind: 'create' })} disabled={locked}><Plus size={16} aria-hidden="true" />New project</Button>;

  return (
    <>
      <header className="page-heading">
        <div><h1>Projects</h1><p>Map which components depend on each other and see what a change could affect.</p></div>
        {newProject}
      </header>
      <SuccessNotice message={notice} />
      {error && <ErrorState message={error.message} retry={refresh} />}
      {!projects && loading && <LoadingState label="Loading projects…" />}
      {projects && <>
        <ProjectMetrics projects={projects} />
        <section className="panel" aria-labelledby="project-list-title" aria-busy={loading}>
          <div className="panel-heading">
            <div><h2 id="project-list-title">Architecture projects</h2><p>Select a project name to open its architecture map.</p></div>
            {projects.length > 0 && <SearchField label="Search projects" icon={Search} value={search} onChange={setSearch} />}
          </div>
          {projects.length === 0 ? <EmptyState icon={FolderKanban} title="Create your first architecture" action={newProject}>
            A project holds the services, applications and data stores in a system. Add your components, then connect them with dependencies.
          </EmptyState> : visible.length === 0 ? <EmptyState icon={Search} title="No matching projects" action={<Button onClick={() => setSearch('')}>Clear search</Button>}>
            Try a different project name or description.
          </EmptyState> : (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Projects table">
              <table className="data-table projects-table">
                <thead><tr><th scope="col">Project</th><th scope="col">Components</th><th scope="col">Dependencies</th><th scope="col">Last updated</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{visible.map((project) => (
                  <tr key={project._id}>
                    <th scope="row">
                      <div className="entity"><span className="entity-icon"><FolderKanban size={17} aria-hidden="true" /></span><div>
                        <Link className="entity-link" to={`/projects/${project._id}`}>{project.name}</Link>
                        {project.description && <p className="entity-description">{project.description}</p>}
                        <div className="mobile-row-details">
                          <span>{project.componentCount} {project.componentCount === 1 ? 'component' : 'components'}</span>
                          <span>{project.dependencyCount} {project.dependencyCount === 1 ? 'dependency' : 'dependencies'}</span>
                          <time dateTime={project.updatedAt}>{dates.format(new Date(project.updatedAt))}</time>
                        </div>
                      </div></div>
                    </th>
                    <td className="numeric">{project.componentCount}</td>
                    <td className="numeric">{project.dependencyCount}</td>
                    <td className="date"><time dateTime={project.updatedAt}>{dates.format(new Date(project.updatedAt))}</time></td>
                    <td><div className="row-actions">
                      <IconButton label={`Edit ${project.name}`} icon={Pencil} disabled={locked} onClick={() => setEditor({ kind: 'edit', project })} />
                      <IconButton label={`Delete ${project.name}`} icon={Trash2} destructive disabled={locked} onClick={() => setEditor({ kind: 'delete', project })} />
                      <Link className="button button-ghost icon-button open-project-icon" to={`/projects/${project._id}`} aria-label={`Open ${project.name}`} title="Open project"><ArrowUpRight size={17} aria-hidden="true" /></Link>
                    </div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </>}
      {editor && <ActionDialog
        title={deleting ? 'Delete project?' : editing ? 'Edit project' : 'New project'}
        description={deleting ? `“${selected.name}” and all its components and dependencies will be permanently deleted.` : undefined}
        initialValues={selected ? { name: selected.name, description: selected.description ?? '' } : { name: '', description: '' }}
        fields={deleting ? [] : metadataFields} validate={deleting ? undefined : validateMetadata}
        submitLabel={deleting ? 'Delete project' : editing ? 'Save changes' : 'Create project'} destructive={deleting}
        save={save} onClose={() => setEditor(null)} onError={(failure) => { if (failure.status === 404) void refresh(); }}
      />}
    </>
  );
}
