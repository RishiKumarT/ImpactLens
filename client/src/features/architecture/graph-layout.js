import dagre from '@dagrejs/dagre';

export const NODE_WIDTH = 182;
export const NODE_HEIGHT = 88;

export function layoutGraph(nodes, edges) {
  const graph = new dagre.graphlib.Graph().setGraph({ rankdir: 'TB', nodesep: 34, ranksep: 76, edgesep: 24 });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const node of nodes) graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  for (const { source, target } of edges) graph.setEdge(source, target);
  dagre.layout(graph);

  const positioned = nodes.map((node) => {
    const { x, y } = graph.node(node.id);
    return { ...node, width: NODE_WIDTH, height: NODE_HEIGHT, position: { x: x - NODE_WIDTH / 2, y: y - NODE_HEIGHT / 2 } };
  });
  const routes = new Map();
  const attachments = new Map();
  const outgoing = new Map(nodes.map(({ id }) => [id, []]));
  const incoming = new Map(nodes.map(({ id }) => [id, []]));
  for (const { id, source, target, data } of edges) {
    const points = graph.edge(source, target).points;
    routes.set(id, points);
    attachments.set(id, { source: 0, target: 0 });
    const lane = data?.reverseLane;
    // Side routes attach outside the forward routes, which follow Dagre's approach order.
    const side = lane ? lane * Infinity : undefined;
    const curveMidpoint = points.length === 3 ? (graph.node(source).x + graph.node(target).x) / 2 : undefined;
    outgoing.get(source).push({ id, x: side ?? curveMidpoint ?? points[1].x });
    incoming.get(target).push({ id, x: side ?? curveMidpoint ?? points.at(-2).x });
  }
  for (const [groups, endpoint] of [[outgoing, 'source'], [incoming, 'target']]) {
    for (const group of groups.values()) {
      group.sort((a, b) => a.x < b.x ? -1 : a.x > b.x ? 1 : 0);
      const gaps = group.length - 1;
      const spacing = gaps > 0 ? Math.min(24, (NODE_WIDTH - 40) / gaps) : 0;
      group.forEach(({ id }, index) => { attachments.get(id)[endpoint] = (index - gaps / 2) * spacing; });
    }
  }
  return { nodes: positioned, routes, attachments };
}

export function routedCurve(points, sourceX, sourceY, targetX, targetY) {
  // A single waypoint links adjacent ranks, where a direct curve has room to fan out.
  if (!points || points.length <= 3) return null;
  const step = Math.min(12, (targetY - sourceY) / 4);
  const route = [
    { x: sourceX, y: sourceY }, { x: sourceX, y: sourceY + step },
    ...points.slice(1, -1),
    { x: targetX, y: targetY - step }, { x: targetX, y: targetY },
  ];
  let path = `M ${sourceX} ${sourceY}`;
  function toward(point, neighbor) {
    const distance = Math.hypot(neighbor.x - point.x, neighbor.y - point.y);
    const fraction = distance ? Math.min(0.25, 11 / distance) : 0;
    return `${point.x + (neighbor.x - point.x) * fraction} ${point.y + (neighbor.y - point.y) * fraction}`;
  }
  for (let i = 1; i < route.length - 1; i += 1) {
    const point = route[i];
    path += ` L ${toward(point, route[i - 1])} Q ${point.x} ${point.y} ${toward(point, route[i + 1])}`;
  }
  return `${path} L ${targetX} ${targetY}`;
}

export function movedNodeIds(original, positioned) {
  const initial = new Map(original.map((node) => [node.id, node.position]));
  return new Set(positioned.filter(({ id, position }) => {
    const previous = initial.get(id);
    return previous.x !== position.x || previous.y !== position.y;
  }).map(({ id }) => id));
}

export function reciprocalCurve(sourceX, sourceY, targetX, targetY, lane, { source = 0, target = 0 } = {}, clearance = 25) {
  const side = lane < 0 ? Math.min(sourceX, targetX) : Math.max(sourceX, targetX);
  const x = side + lane * (NODE_WIDTH / 2 + clearance);
  const startX = sourceX + source;
  const endX = targetX + target;
  return `M ${startX} ${sourceY} C ${startX} ${sourceY + 22} ${x} ${sourceY + 26} ${x} ${sourceY + 14} L ${x} ${targetY - 14} C ${x} ${targetY - 26} ${endX} ${targetY - 22} ${endX} ${targetY}`;
}
