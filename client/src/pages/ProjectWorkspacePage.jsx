import { Boxes, GitBranch, LayoutGrid, Waypoints } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, NavLink, Outlet, useMatch, useParams } from 'react-router';
import { getProject } from '../api/projects.js';
import { ErrorState, LoadingState, SuccessNotice } from '../components/ui.jsx';
import { useResource } from '../hooks/useResource.js';

function ProjectWorkspace({ projectId }) {
  const load = useCallback((signal) => getProject(projectId, signal), [projectId]);
  const { data: project, error, loading, refresh } = useResource(load);
  const [notice, setNotice] = useState('');
  const [analysisSelection, setSelectedComponentId] = useState('');
  const architectureRoute = useMatch('/projects/:projectId');

  async function mutate(operation, message) {
    await operation();
    setNotice(message);
    await refresh();
  }

  function handleMutationError(failure) {
    if (failure.code === 'GRAPH_WRITE_CONFLICT' || failure.status === 404) void refresh();
  }

  if (!project && loading) return <LoadingState label="Loading architecture workspace…" />;
  if (!project && error) return (
    <>
      <div className="page-heading"><div><h1>{[400, 404].includes(error.status) ? 'Project unavailable' : 'Could not load project'}</h1></div></div>
      <ErrorState message={error.message} retry={[400, 404].includes(error.status) ? undefined : refresh}>
        <Link to="/projects" className="button button-secondary">Back to projects</Link>
      </ErrorState>
    </>
  );
  if (!project) return null;

  return (
    <>
      <header className="page-heading workspace-heading">
        <div><h1>{project.name}</h1>{project.description && <p>{project.description}</p>}</div>
        <div className="workspace-counts">
          <span><Boxes size={16} aria-hidden="true" /><strong>{project.components.length}</strong> {project.components.length === 1 ? 'component' : 'components'}</span>
          <span><Waypoints size={16} aria-hidden="true" /><strong>{project.dependencies.length}</strong> {project.dependencies.length === 1 ? 'dependency' : 'dependencies'}</span>
        </div>
      </header>
      <nav className="workspace-tabs" aria-label="Project sections">
        <NavLink to="." end><LayoutGrid size={16} aria-hidden="true" />Architecture</NavLink>
        <NavLink to="components"><Boxes size={16} aria-hidden="true" />Components</NavLink>
        <NavLink to="dependencies"><GitBranch size={16} aria-hidden="true" />Dependencies</NavLink>
      </nav>
      <SuccessNotice message={notice} />
      {error && !architectureRoute && <ErrorState message={error.message} retry={refresh} />}
      <Outlet context={{
        project, locked: loading || Boolean(error), mutate, handleMutationError, refreshProject: refresh,
        projectLoading: loading, projectError: error,
        selectedComponentId: project.components.some((component) => component._id === analysisSelection) ? analysisSelection : '',
        setSelectedComponentId,
      }} />
    </>
  );
}

export default function ProjectWorkspacePage() {
  const { projectId } = useParams();
  return <ProjectWorkspace key={projectId} projectId={projectId} />;
}
