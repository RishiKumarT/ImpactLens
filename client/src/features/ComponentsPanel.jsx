import { Boxes, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useOutletContext } from 'react-router';
import { createComponent, deleteComponent, updateComponent } from '../api/components.js';
import ActionDialog from '../components/ActionDialog.jsx';
import { Button, EmptyState, IconButton, SearchField } from '../components/ui.jsx';
import { componentTypes, criticalityLabels, criticalityOptions, typeOptions } from './catalog.js';
import { metadataFields, validateMetadata } from './forms.js';

const fields = [...metadataFields,
  { name: 'type', label: 'Component type', options: typeOptions, required: true },
  { name: 'criticality', label: 'Criticality', options: criticalityOptions, required: true },
];

function Filter({ label, value, onChange, options }) {
  return <select className="filter-control" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="">{label}</option>
    {options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
  </select>;
}

function CriticalityBadge({ value }) {
  return <span className={`criticality criticality-${value.toLowerCase()}`}><span aria-hidden="true" />{criticalityLabels[value]}</span>;
}

export default function ComponentsPanel() {
  const { project, locked, mutate, handleMutationError } = useOutletContext();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [criticality, setCriticality] = useState('');
  const [editor, setEditor] = useState(null);
  const results = project.components.filter((item) => (
    item.name.toLowerCase().includes(search.trim().toLowerCase())
    && (!type || item.type === type) && (!criticality || item.criticality === criticality)
  ));
  const selected = editor?.component;
  const deleting = editor?.kind === 'delete';
  const editing = editor?.kind === 'edit';
  const add = <Button variant="primary" disabled={locked} onClick={() => setEditor({ kind: 'create' })}><Plus size={16} aria-hidden="true" />Add component</Button>;

  async function save(values) {
    const payload = { name: values.name?.trim(), description: values.description?.trim() ?? '', type: values.type, criticality: values.criticality };
    if (deleting) await mutate(() => deleteComponent(project._id, selected._id), 'Component and its incident dependencies deleted.');
    else if (editing) await mutate(() => updateComponent(project._id, selected._id, payload), 'Component updated.');
    else await mutate(() => createComponent(project._id, payload), 'Component added.');
    setEditor(null);
  }

  function clearFilters() {
    setSearch('');
    setType('');
    setCriticality('');
  }

  return (
    <section className="panel" aria-labelledby="components-title">
      <div className="panel-heading"><div><h2 id="components-title">Components</h2><p>Register the services, applications and data stores in this architecture.</p></div>{add}</div>
      {project.components.length === 0 ? <EmptyState icon={Boxes} title="Add your first component">Use Add component to name a service or data store and set its type and criticality.</EmptyState> : <>
        <div className="table-toolbar">
          <SearchField label="Search components" value={search} onChange={setSearch} icon={Search} />
          <Filter label="All types" value={type} onChange={setType} options={typeOptions} />
          <Filter label="All criticalities" value={criticality} onChange={setCriticality} options={criticalityOptions} />
        </div>
        {results.length === 0 ? <EmptyState icon={Search} title="No matching components" action={<Button onClick={clearFilters}>Clear filters</Button>}>
          Try a different name or change the filters.
        </EmptyState> : (
          <div className="table-scroll" role="region" aria-label="Components table" tabIndex={0}>
            <table className="data-table components-table">
              <thead><tr><th scope="col">Component</th><th scope="col">Type</th><th scope="col">Criticality</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{results.map((item) => {
                const { label, icon: Icon } = componentTypes[item.type];
                return <tr key={item._id}>
                  <th scope="row"><div className="entity"><span className="entity-icon"><Icon size={17} aria-hidden="true" /></span><div>
                    <span className="entity-link">{item.name}</span>{item.description && <p className="entity-description">{item.description}</p>}
                    <div className="mobile-row-details"><span>{label}</span><CriticalityBadge value={item.criticality} /></div>
                  </div></div></th>
                  <td>{label}</td>
                  <td><CriticalityBadge value={item.criticality} /></td>
                  <td><div className="row-actions">
                    <IconButton label={`Edit ${item.name}`} icon={Pencil} disabled={locked} onClick={() => setEditor({ kind: 'edit', component: item })} />
                    <IconButton label={`Delete ${item.name}`} icon={Trash2} destructive disabled={locked} onClick={() => setEditor({ kind: 'delete', component: item })} />
                  </div></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
      </>}
      {editor && <ActionDialog
        title={deleting ? 'Delete component?' : editing ? 'Edit component' : 'Add component'}
        description={deleting ? `“${selected.name}” and its incoming and outgoing dependencies will be permanently deleted.` : undefined}
        initialValues={selected ? { name: selected.name, description: selected.description ?? '', type: selected.type, criticality: selected.criticality }
          : { name: '', description: '', type: 'MICROSERVICE', criticality: 'MEDIUM' }}
        fields={deleting ? [] : fields} validate={deleting ? undefined : validateMetadata}
        submitLabel={deleting ? 'Delete component' : editing ? 'Save changes' : 'Create component'} destructive={deleting}
        save={save} onClose={() => setEditor(null)} onError={handleMutationError} busy={locked}
      />}
    </section>
  );
}
