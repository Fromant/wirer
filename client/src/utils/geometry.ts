import { NodeConfig, NodeType, SubCircuitDef } from '@core/types';

export const NODE_WIDTH = 120;
export const NODE_HEIGHT = 60;
export const PORT_RADIUS = 6;

export interface PortInfo {
  id: string;
  label: string;
  direction: 'input' | 'output';
  index: number;
  total: number;
}

export function getNodePorts(
  type: NodeType,
  subCircuitId?: string,
  subCircuits?: SubCircuitDef[],
): PortInfo[] {
  switch (type) {
    case NodeType.INPUT:
      return [{ id: 'out', label: 'Out', direction: 'output', index: 0, total: 1 }];
    case NodeType.OUTPUT:
      return [{ id: 'in', label: 'In', direction: 'input', index: 0, total: 1 }];
    case NodeType.AND:
    case NodeType.OR:
    case NodeType.XOR:
      return [
        { id: 'a', label: 'A', direction: 'input', index: 0, total: 2 },
        { id: 'b', label: 'B', direction: 'input', index: 1, total: 2 },
        { id: 'out', label: 'Out', direction: 'output', index: 0, total: 1 },
      ];
    case NodeType.NOT:
      return [
        { id: 'in', label: 'In', direction: 'input', index: 0, total: 1 },
        { id: 'out', label: 'Out', direction: 'output', index: 0, total: 1 },
      ];
    case NodeType.SUBCIRCUIT: {
      const sub = subCircuits?.find(s => s.id === subCircuitId);
      if (!sub) return [];
      return [
        ...sub.inputPins.map((p, i) => ({
          id: p.externalPortId,
          label: p.externalPortId,
          direction: 'input' as const,
          index: i,
          total: sub.inputPins.length,
        })),
        ...sub.outputPins.map((p, i) => ({
          id: p.externalPortId,
          label: p.externalPortId,
          direction: 'output' as const,
          index: i,
          total: sub.outputPins.length,
        })),
      ];
    }
    default:
      return [];
  }
}

export interface Point {
  x: number;
  y: number;
}

export function getPortPosition(
  node: NodeConfig,
  port: PortInfo,
): Point {
  const nx = node.x ?? 0;
  const ny = node.y ?? 0;
  const spacing = NODE_HEIGHT / (port.total + 1);

  if (port.direction === 'input') {
    return { x: nx, y: ny + spacing * (port.index + 1) };
  }
  return { x: nx + NODE_WIDTH, y: ny + spacing * (port.index + 1) };
}

export function getPortsByDirection(
  ports: PortInfo[],
  direction: 'input' | 'output',
): PortInfo[] {
  return ports.filter(p => p.direction === direction);
}

export const GRID_SIZE = 40;

export function snapToGrid(val: number): number {
  return Math.round(val / GRID_SIZE) * GRID_SIZE;
}

export function distanceToSegment(
  px: number, py: number,
  x1: number, y1: number,
  x2: number, y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function getWireControlPoints(
  x1: number, y1: number,
  x2: number, y2: number,
): [Point, Point] {
  const dx = Math.abs(x2 - x1) * 0.5;
  const offset = Math.max(dx, 40);
  return [
    { x: x1 + offset, y: y1 },
    { x: x2 - offset, y: y2 },
  ];
}

function generateId(): string {
  return crypto.randomUUID().slice(0, 8);
}

export function createNodeId(): string {
  return `n_${generateId()}`;
}

export function createWireId(): string {
  return `w_${generateId()}`;
}
