import { ArrowRight, Network } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import { ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { getCycles, getGraph, getImpact } from '../api/analysis.js';
import { Button, EmptyState, ErrorState, LoadingState } from '../components/ui.jsx';
import GraphCanvas from './architecture/GraphCanvas.jsx';
import ImpactPanel from './architecture/ImpactPanel.jsx';
import { ArchitectureResponseError, indexGraph, matchesProjectSnapshot, pathOverlay, readCycles, readImpact } from './architecture/graph-model.js';
import { useArchitectureRead } from './architecture/useArchitectureRead.js';
import './architecture/architecture.css';

function GraphWorkspace({ graph, projectId, selectedId, setSelectedId, refreshProject, blocked, refreshing }) {
  const [overlay, setOverlay] = useState(null);
  const { fitView } = useReactFlow();
  const canvasRef = useRef(null);
  const component = graph.components.get(selectedId);
  const loadCycles = useCallback(async (signal) => readCycles(await getCycles(projectId, signal), graph), [projectId, graph]);
  const loadImpact = useCallback(async (signal) => readImpact(await getImpact(projectId, selectedId, signal), graph, selectedId), [projectId, graph, selectedId]);
  const cycles = useArchitectureRead(blocked ? null : loadCycles);
  const impact = useArchitectureRead(component && !blocked ? loadImpact : null);
  const mismatched = [cycles.error, impact.error].some((error) => error?.code === 'GRAPH_REVISION_MISMATCH');
  const paused = blocked || mismatched;
  const report = paused ? undefined : impact.data;
  const groups = paused ? [] : cycles.data ?? [];
  const activeOverlay = !paused && overlay?.revision === graph.graphRevision ? overlay : null;
  const pathId = activeOverlay?.kind === 'path' ? activeOverlay.value : '';
  const cycleIndex = activeOverlay?.kind === 'cycle' ? activeOverlay.value : undefined;
  const currentPath = report?.impactPaths.find((entry) => entry.componentId === pathId);
  const activePath = currentPath && pathOverlay(graph, currentPath.path);

  const select = useCallback((id) => {
    if (!paused && id !== selectedId) {
      setOverlay(null);
      setSelectedId(id);
    }
  }, [paused, selectedId, setSelectedId]);

  function focus(ids) {
    void fitView({ nodes: ids.map((id) => ({ id })), maxZoom: 1.1, padding: 0.25 });
    canvasRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function choosePath(id) {
    setOverlay(id ? { kind: 'path', value: id, revision: graph.graphRevision } : null);
    const path = report?.impactPaths.find((entry) => entry.componentId === id);
    if (path && pathOverlay(graph, path.path)) focus(path.path);
  }

  function chooseCycle(index) {
    setOverlay(index === undefined ? null : { kind: 'cycle', value: index, revision: graph.graphRevision });
    if (index !== undefined && groups[index]) focus(groups[index]);
  }

  return <>
    {mismatched && <ErrorState message="The server returned a different graph revision. The last loaded graph is visible while analysis is paused.">
      <Button onClick={refreshProject}>Refresh architecture</Button>
    </ErrorState>}
    <div className="graph-workspace">
      <GraphCanvas {...{ graph, selectedId, groups, canvasRef, refreshProject, refreshing, report }} onSelect={select}
        path={activePath} cycleFocus={groups[cycleIndex]} />
      <ImpactPanel {...{ graph, component, cycles, focus, choosePath, pathId, activePath, chooseCycle, cycleIndex, refreshProject }}
        impact={paused ? {} : impact} blocked={paused} onSelect={select} clearOverlay={() => setOverlay(null)} />
    </div>
  </>;
}

export default function ArchitecturePanel() {
  const { project, selectedComponentId, setSelectedComponentId, refreshProject, projectLoading, projectError } = useOutletContext();
  const load = useCallback(async (signal) => {
    const response = await getGraph(project._id, signal);
    const graph = indexGraph(response);
    if (!matchesProjectSnapshot(project, response)) {
      throw new ArchitectureResponseError('The graph has changed since this project was loaded. Refresh the architecture to synchronize the workspace.');
    }
    return graph;
  }, [project]);
  const graph = useArchitectureRead(projectLoading || projectError ? null : load);
  const snapshot = graph.data ?? graph.lastData;
  const refreshing = projectLoading || graph.loading;
  const error = projectError || graph.error;

  if (!snapshot && refreshing) return <LoadingState label="Loading architecture graph…" />;
  if (!snapshot && error) return <ErrorState message={error.message} retry={projectError ? refreshProject : graph.retry}>
    <Button onClick={refreshProject}>Refresh architecture</Button>
  </ErrorState>;
  if (!snapshot) return null;

  return <>
    {refreshing && <div className="notice" role="status">Refreshing architecture. The previous graph is visible while analysis is paused.</div>}
    {error && <ErrorState message={`Showing the last successfully loaded graph. Analysis may be stale. ${error.message}`}>
      <Button onClick={refreshProject}>Refresh architecture</Button>
    </ErrorState>}
    {snapshot.components.size ? (
      <ReactFlowProvider key={snapshot.topologyKey}><GraphWorkspace graph={snapshot} projectId={project._id} selectedId={selectedComponentId}
        setSelectedId={setSelectedComponentId} refreshProject={refreshProject} blocked={refreshing || Boolean(error)} refreshing={refreshing} />
      </ReactFlowProvider>
    ) : (
      <section className="panel architecture-canvas" aria-labelledby="architecture-map-title">
        <div className="panel-heading"><div><h2 id="architecture-map-title">Architecture map</h2></div></div>
        <EmptyState icon={Network} title="Build your architecture" action={
          <Link className="button button-primary" to="components">Add components<ArrowRight size={16} aria-hidden="true" /></Link>
        }>Add your first component, then define dependencies to explore potential change impact.</EmptyState>
      </section>
    )}
  </>;
}
