import { ArrowRight, Plus, Trash2, Waypoints } from 'lucide-react';
import { useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import { createDependency, deleteDependency } from '../api/dependencies.js';
import ActionDialog from '../components/ActionDialog.jsx';
import { Button, EmptyState, IconButton } from '../components/ui.jsx';
import { componentTypes } from './catalog.js';
import { metadataFields, validateDependency } from './forms.js';

export default function DependenciesPanel() {
  const { project, locked, mutate, handleMutationError } = useOutletContext();
  const [editor, setEditor] = useState(null);
  const components = new Map(project.components.map((component) => [component._id, component]));
  const nameCounts = new Map();
  for (const { name } of project.components) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  const options = project.components.map(({ _id, name, type }) => ({
    value: _id,
    label: nameCounts.get(name) > 1 ? `${name} (${componentTypes[type].label}, ${_id.slice(-6)})` : name,
  }));
  const fields = [
    { name: 'sourceComponentId', label: 'Source component', required: true, placeholder: 'Select source', options,
      disableOption: (value, values) => value === values.targetComponentId },
    { name: 'targetComponentId', label: 'Target component', required: true, placeholder: 'Select target', options,
      disableOption: (value, values) => value === values.sourceComponentId },
    metadataFields[1],
  ];
  const deleting = editor?.kind === 'delete';
  const nameOf = (id) => components.get(id)?.name ?? `Unavailable component (${id})`;

  async function save(values) {
    if (deleting) await mutate(() => deleteDependency(project._id, editor.dependency._id), 'Dependency deleted.');
    else {
      const payload = { ...values, description: values.description.trim() };
      await mutate(() => createDependency(project._id, payload), 'Dependency added.');
    }
    setEditor(null);
  }

  return (
    <section className="panel" aria-labelledby="dependencies-title">
      <div className="panel-heading"><div><h2 id="dependencies-title">Dependencies</h2>
        <p>Source <ArrowRight className="direction-inline" size={14} aria-hidden="true" /> target means the source depends on the target.</p></div>
        <Button variant="primary" disabled={locked || components.size < 2} onClick={() => setEditor({ kind: 'create' })}>
          <Plus size={16} aria-hidden="true" />Add dependency
        </Button>
      </div>
      {project.dependencies.length === 0 ? <EmptyState icon={Waypoints} title={components.size < 2 ? 'Add at least two components' : 'No dependencies yet'}
        action={components.size < 2 ? <Link className="button button-secondary" to="../components">Manage components</Link> : undefined}>
        {components.size < 2 ? 'A directed dependency connects a source and a different target in this project.' : 'Add a relationship to record which component relies on another.'}
      </EmptyState> : (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Dependencies table">
          <table className="data-table dependencies-table">
            <thead><tr><th scope="col">Source</th><th scope="col"><span className="sr-only">Direction</span></th><th scope="col">Target</th><th scope="col">Description</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{project.dependencies.map((dependency) => {
              const source = nameOf(dependency.sourceComponentId);
              const target = nameOf(dependency.targetComponentId);
              return <tr key={dependency._id}>
                <th scope="row">{source}</th>
                <td className="direction"><ArrowRight size={16} aria-hidden="true" /><span className="sr-only">depends on</span></td>
                <td className="dependency-target">{target}</td>
                <td>{dependency.description || '—'}</td>
                <td><div className="row-actions"><IconButton label={`Delete dependency ${source} to ${target}`} icon={Trash2} destructive
                  disabled={locked} onClick={() => setEditor({ kind: 'delete', dependency, source, target })} /></div></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      )}
      {editor && <ActionDialog
        title={deleting ? 'Delete dependency?' : 'Add dependency'}
        description={deleting ? `Remove the dependency from “${editor.source}” to “${editor.target}”? Both components will remain.`
          : 'The source is the component that relies on the target.'}
        initialValues={{ sourceComponentId: '', targetComponentId: '', description: '' }}
        fields={deleting ? [] : fields} validate={deleting ? undefined : validateDependency}
        submitLabel={deleting ? 'Delete dependency' : 'Create dependency'} destructive={deleting}
        save={save} onClose={() => setEditor(null)} onError={handleMutationError} busy={locked}
      />}
    </section>
  );
}
