import { Focus, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import {
  applyNodeChanges, Background, BaseEdge, getBezierPath, Handle, MarkerType, Position, ReactFlow, useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Button, IconButton } from '../../components/ui.jsx';
import { componentTypes, criticalityLabels } from '../catalog.js';
import { cycleMembership, impactNodeStates, isInternalCycleEdge, toFlowElements } from './graph-model.js';
import { layoutGraph, movedNodeIds, reciprocalCurve, routedCurve } from './graph-layout.js';

const impactLabels = { selected: 'Selected', direct: 'Direct impact', indirect: 'Indirect impact' };
const edgeColors = { ordinary: '#858595', cyclic: '#d19cde', cycleFocus: '#e9a8f8', path: '#67e8f9' };
const fitOptions = { padding: 0.16, maxZoom: 1.15 };

function ComponentNode({ data }) {
  const { component, impact, inPath, cyclic, cycleFocused } = data;
  const { icon: Icon, label } = componentTypes[component.type] ?? componentTypes.OTHER;
  return (
    <div className="architecture-node" data-impact={impact} data-path={inPath || undefined}
      data-cyclic={cyclic || undefined} data-cycle-focused={cycleFocused || undefined}>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <div className="architecture-node-heading"><span><Icon size={16} aria-hidden="true" /></span>
        <strong title={component.name}>{component.name}</strong></div>
      <div className="architecture-node-meta"><span>{label}</span><span className={`node-criticality node-criticality-${component.criticality?.toLowerCase()}`}>
        <i aria-hidden="true" />{criticalityLabels[component.criticality] ?? 'Unknown'}</span></div>
      <div className="architecture-node-status">
        {impact !== 'neutral' && <span>{impactLabels[impact]}</span>}
        {cyclic && <span className="cycle-text">Cycle</span>}
        {inPath && <span className="path-text">Path</span>}
      </div>
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  );
}

function DependencyEdge({ id, source, target, sourceX, sourceY, targetX, targetY, markerEnd, style, data }) {
  const lane = data.reverseLane || (targetY <= sourceY ? (sourceX <= targetX ? 1 : -1) : 0);
  const startX = sourceX + data.attachment.source;
  const endX = targetX + data.attachment.target;
  const path = lane ? reciprocalCurve(sourceX, sourceY, targetX, targetY, lane, data.attachment, data.reverseLane ? 25 : 16)
    : routedCurve(data.route, startX, sourceY, endX, targetY)
      ?? getBezierPath({ sourceX: startX, sourceY, sourcePosition: Position.Bottom,
        targetX: endX, targetY, targetPosition: Position.Top })[0];
  return <g data-source={source} data-target={target} data-edge-kind={data.kind}>
    <BaseEdge id={id} path={path} markerEnd={markerEnd} style={style} interactionWidth={14} />
  </g>;
}

const nodeTypes = { architecture: ComponentNode };
const edgeTypes = { dependency: DependencyEdge };

function GraphLegend() {
  return <ul className="graph-legend" aria-label="Graph legend">
    <li><i className="legend-selected" />Selected</li>
    <li><i className="legend-direct" />Direct impact</li>
    <li><i className="legend-indirect" />Indirect impact</li>
    <li><i className="legend-cycle" />Cycle edge</li>
    <li><i className="legend-path" />Shortest path</li>
    <li className="legend-direction">A → B means A depends on B</li>
  </ul>;
}

export default function GraphCanvas({ graph, selectedId, report, groups, path, cycleFocus, onSelect, canvasRef, refreshProject, refreshing }) {
  const elements = useMemo(() => toFlowElements(graph), [graph]);
  const layout = useMemo(() => layoutGraph(elements.nodes, elements.edges), [elements]);
  const [positions, setPositions] = useState(layout.nodes);
  const moved = useMemo(() => movedNodeIds(layout.nodes, positions), [layout, positions]);
  const [edgeId, setEdgeId] = useState('');
  const { fitView, zoomIn, zoomOut } = useReactFlow();
  const membership = cycleMembership(groups);
  const states = impactNodeStates(report, selectedId);
  const focus = new Set(cycleFocus);
  const nodes = positions.map((node) => ({
    ...node, selected: node.id === selectedId, ariaLabel: `Analyze ${graph.components.get(node.id).name}`,
    data: { component: graph.components.get(node.id), impact: states.get(node.id) ?? 'neutral', inPath: path?.nodeIds.has(node.id),
      cyclic: membership.has(node.id), cycleFocused: focus.has(node.id) },
  }));
  const edges = elements.edges.map((edge) => {
    const cyclic = isInternalCycleEdge(membership, edge.source, edge.target);
    const onPath = path?.edgeIds.has(edge.id);
    const cycleFocused = cyclic && focus.has(edge.source) && focus.has(edge.target);
    const kind = onPath ? 'path' : cycleFocused ? 'cycleFocus' : cyclic ? 'cyclic' : 'ordinary';
    const color = edgeColors[kind];
    return {
      ...edge, data: { ...edge.data, kind, attachment: layout.attachments.get(edge.id),
        route: moved.has(edge.source) || moved.has(edge.target) ? undefined : layout.routes.get(edge.id) },
      zIndex: onPath || cycleFocused ? 2 : 0,
      style: { stroke: color, strokeWidth: onPath || cycleFocused ? 2.6 : 1.5,
        strokeDasharray: cyclic && !onPath ? '6 4' : undefined },
      markerEnd: { type: MarkerType.ArrowClosed, color, width: 28, height: 28, markerUnits: 'userSpaceOnUse' },
    };
  });
  const inspected = graph.dependencies.get(edgeId);

  const changeNodes = useCallback((changes) => {
    const geometry = changes.filter(({ type }) => type === 'position' || type === 'dimensions');
    if (geometry.length) setPositions((current) => applyNodeChanges(geometry, current));
  }, []);

  function activateNode(event) {
    if (!['Enter', ' '].includes(event.key) || !event.target.classList.contains('react-flow__node')) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect(event.target.dataset.id);
  }

  function resetLayout() {
    setPositions(layout.nodes);
    requestAnimationFrame(() => requestAnimationFrame(() => void fitView(fitOptions)));
  }

  return (
    <section className="panel graph-canvas-panel" ref={canvasRef} aria-labelledby="architecture-map-title">
      <div className="graph-toolbar">
        <h2 id="architecture-map-title">Architecture map</h2>
        <div className="graph-tools" aria-label="Canvas controls">
          <IconButton label="Zoom in" icon={Plus} onClick={() => void zoomIn()} />
          <IconButton label="Zoom out" icon={Minus} onClick={() => void zoomOut()} />
          <IconButton label="Fit to view" icon={Focus} onClick={() => void fitView(fitOptions)} />
          <Button onClick={resetLayout}><RotateCcw size={14} aria-hidden="true" />Reset layout</Button>
        </div>
      </div>
      <GraphLegend />
      <div className="graph-viewport" onKeyDownCapture={activateNode}>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={changeNodes}
          onNodeClick={(_event, node) => onSelect(node.id)} onEdgeClick={(_event, edge) => setEdgeId(edge.id)}
          onPaneClick={() => setEdgeId('')} nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null} selectNodesOnDrag={false}
          multiSelectionKeyCode={null} selectionKeyCode={null} minZoom={0.15} maxZoom={2.5}
          fitView fitViewOptions={fitOptions} colorMode="dark" attributionPosition="bottom-right">
          <Background color="#37373f" gap={21} size={1.1} />
        </ReactFlow>
      </div>
      <div className="graph-caption">
        {inspected ? <div role="status"><strong>{graph.components.get(inspected.sourceComponentId).name} depends on {graph.components.get(inspected.targetComponentId).name}</strong>
          {inspected.description && <p>{inspected.description}</p>}</div> : <p>Impact follows the arrows backward to components that depend on the selection.</p>}
        {inspected ? <IconButton label="Close dependency details" icon={X} onClick={() => setEdgeId('')} />
          : <Button variant="ghost" onClick={refreshProject} disabled={refreshing}>Refresh architecture</Button>}
      </div>
    </section>
  );
}
