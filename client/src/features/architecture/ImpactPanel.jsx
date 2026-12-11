import { ArrowRight, Focus, GitBranch, TriangleAlert, X } from 'lucide-react';
import { Button, ErrorState, LoadingState } from '../../components/ui.jsx';
import { componentTypes, criticalityLabels } from '../catalog.js';
import { formatBlastRadius } from './graph-model.js';

function ComponentList({ label, components, focus, expanded = false }) {
  return <details className="impact-details" open={expanded ? true : undefined}>
    <summary>{label}<span>{components.length}</span></summary>
    {components.length ? <ul>{components.map((component) => (
      <li key={component._id}>
        <button className="impact-component-link" type="button" onClick={() => focus([component._id])}>
          <span><strong>{component.name}</strong><small>{componentTypes[component.type]?.label} · {criticalityLabels[component.criticality]}</small></span>
          <Focus size={14} aria-hidden="true" />
        </button>
      </li>
    ))}</ul> : <p>No {label.toLowerCase()}.</p>}
  </details>;
}

function ImpactReport({ report, graph, focus, choosePath, pathId, activePath, clearOverlay }) {
  const path = report.impactPaths.find((entry) => entry.componentId === pathId);
  const { directDependents, indirectDependents, impactedCriticalComponents, totalImpactedCount, cyclicComponentGroups } = report;
  const name = (id) => graph.components.get(id)?.name;
  return <>
    <div className="impact-blast">
      <span>Potential blast radius</span>
      <strong>{formatBlastRadius(report.blastRadiusPercentage)}</strong>
      <span>{totalImpactedCount} of {report.totalComponentCount - 1} other components could be affected.</span>
      <p>Based on modeled dependencies. Runtime failure requires separate evidence.</p>
    </div>
    <dl className="impact-metrics" aria-label="Impact counts">
      <div><dt>Direct</dt><dd>{directDependents.length}</dd></div>
      <div><dt>Indirect</dt><dd>{indirectDependents.length}</dd></div>
      <div><dt>Total</dt><dd>{totalImpactedCount}</dd></div>
      <div><dt>Critical</dt><dd>{impactedCriticalComponents.length}</dd></div>
    </dl>
    {totalImpactedCount === 0 && <p className="analysis-note">No dependents are impacted by this component.</p>}
    {report.impactPaths.length > 0 && <section className="impact-path" aria-label="Representative shortest path">
      <label htmlFor="impact-path-target">Representative shortest path</label>
      <select id="impact-path-target" value={pathId} onChange={(event) => choosePath(event.target.value)}>
        <option value="">Choose a destination to trace</option>
        {report.impactPaths.map(({ componentId }) => <option key={componentId} value={componentId}>{name(componentId) ?? 'Unavailable component'}</option>)}
      </select>
      {path && (activePath ? <>
        <ol className="path-steps" aria-label="Impact propagation order">
          {path.path.map((id, i) => <li key={`${id}-${i}`}>{i > 0 && <ArrowRight size={14} aria-hidden="true" />}{name(id)}</li>)}
        </ol>
        <Button variant="ghost" onClick={clearOverlay}>Clear path</Button>
      </> : <p role="status">This path does not match the current graph. Refresh the architecture to try again.</p>)}
    </section>}
    <ComponentList label="Direct dependents" components={directDependents} focus={focus} expanded={directDependents.length > 0} />
    <ComponentList label="Indirect dependents" components={indirectDependents} focus={focus} />
    <ComponentList label="Impacted critical components" components={impactedCriticalComponents} focus={focus} />
    <ComponentList label="Immediate dependencies" components={report.directDependencies} focus={focus} />
    {cyclicComponentGroups.length > 0 && <div className="analysis-cycle-relevant">
      <strong>{cyclicComponentGroups.length} {cyclicComponentGroups.length === 1 ? 'group intersects' : 'groups intersect'} this impact</strong>
      {cyclicComponentGroups.map((group) => <p key={group[0]}>{group.map(name).join(' · ')}</p>)}
    </div>}
  </>;
}

function CycleGroups({ state, active, onChoose, graph, refreshProject }) {
  const groups = state.data ?? [];
  return <section className="project-cycles" aria-labelledby="project-cycle-title">
    <h3 id="project-cycle-title"><GitBranch size={16} aria-hidden="true" />Project cycle groups</h3>
    {state.loading && <p role="status">Checking circular dependencies…</p>}
    {state.error && <ErrorState message={state.error.message} retry={state.retry}>
      <Button onClick={refreshProject}>Refresh architecture</Button>
    </ErrorState>}
    {state.data && (groups.length === 0 ? <p>No circular dependencies detected.</p> : <>
      <p className="cycle-warning"><TriangleAlert size={15} aria-hidden="true" />{groups.length} cyclic {groups.length === 1 ? 'group' : 'groups'} in this project</p>
      <p>Focus a group to highlight its members and internal dependencies.</p>
      <ul>
        {groups.map((group, i) => <li key={group[0]}>
          <button type="button" className="cycle-group-button" aria-pressed={active === i} onClick={() => onChoose(i)}>
            <span><strong>Focus group {i + 1}</strong><small>{group.map((id) => graph.components.get(id).name).join(' · ')}</small></span>
            <Focus size={14} aria-hidden="true" />
          </button>
        </li>)}
      </ul>
      {active !== undefined && <Button variant="ghost" onClick={() => onChoose(undefined)}>Clear group highlight</Button>}
    </>)}
  </section>;
}

export default function ImpactPanel({ graph, component, onSelect, impact, cycles, focus, choosePath, pathId, activePath,
  chooseCycle, cycleIndex, clearOverlay, blocked, refreshProject }) {
  return <aside className="panel impact-panel" aria-labelledby="impact-panel-title">
    <header className="impact-panel-header">
      <h2 id="impact-panel-title">Change impact</h2>
      {component && <Button variant="ghost" disabled={blocked} onClick={() => onSelect('')}><X size={14} aria-hidden="true" />Clear analysis</Button>}
    </header>
    <div className="impact-panel-scroll">
      <div className="analysis-picker">
        <label htmlFor="analysis-component">Analyze component</label>
        <select id="analysis-component" value={component?._id ?? ''} disabled={blocked} onChange={(event) => onSelect(event.target.value)}>
          <option value="">Choose a component</option>
          {[...graph.components.values()].map((record) => <option key={record._id} value={record._id}>{record.name}</option>)}
        </select>
      </div>
      {!component && !blocked && <p className="analysis-note">Use the list or click a card on the map to see what a change to that component could affect.</p>}
      {component && <div className="selection-details">
        <h3>{component.name}</h3>
        <p>{componentTypes[component.type]?.label} · {criticalityLabels[component.criticality]}</p>
        {component.description && <p>{component.description}</p>}
        <Button variant="ghost" onClick={() => focus([component._id])}><Focus size={14} aria-hidden="true" />Focus selected node</Button>
      </div>}
      {impact.loading && <LoadingState label="Analyzing impact…" />}
      {impact.error && <ErrorState message={impact.error.message} retry={impact.retry}>
        <Button onClick={refreshProject}>Refresh architecture</Button>
      </ErrorState>}
      {impact.data && <ImpactReport report={impact.data} {...{ graph, focus, choosePath, pathId, activePath, clearOverlay }} />}
      {!blocked && <CycleGroups state={cycles} active={cycleIndex} onChoose={chooseCycle} graph={graph} refreshProject={refreshProject} />}
    </div>
  </aside>;
}
