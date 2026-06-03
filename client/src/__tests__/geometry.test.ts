import { describe, it, expect } from 'vitest';
import {
  getNodePorts,
  getPortPosition,
  getWireControlPoints,
  getPortsByDirection,
  snapToGrid,
  distanceToSegment,
  createNodeId,
  createWireId,
  NODE_WIDTH,
  NODE_HEIGHT,
  PORT_RADIUS,
} from '../utils/geometry';
import { NodeType, SubCircuitDef } from '@core/types';

describe('getNodePorts', () => {
  it('returns ports for INPUT', () => {
    const ports = getNodePorts(NodeType.INPUT);
    expect(ports).toHaveLength(1);
    expect(ports[0]).toMatchObject({ id: 'out', direction: 'output', index: 0, total: 1 });
  });

  it('returns ports for OUTPUT', () => {
    const ports = getNodePorts(NodeType.OUTPUT);
    expect(ports).toHaveLength(1);
    expect(ports[0]).toMatchObject({ id: 'in', direction: 'input', index: 0, total: 1 });
  });

  it('returns ports for AND', () => {
    const ports = getNodePorts(NodeType.AND);
    expect(ports).toHaveLength(3);
    expect(ports[0]).toMatchObject({ id: 'a', direction: 'input', index: 0, total: 2 });
    expect(ports[1]).toMatchObject({ id: 'b', direction: 'input', index: 1, total: 2 });
    expect(ports[2]).toMatchObject({ id: 'out', direction: 'output', index: 0, total: 1 });
  });

  it('returns ports for NOT', () => {
    const ports = getNodePorts(NodeType.NOT);
    expect(ports).toHaveLength(2);
    expect(ports[0]).toMatchObject({ id: 'in', direction: 'input', index: 0, total: 1 });
    expect(ports[1]).toMatchObject({ id: 'out', direction: 'output', index: 0, total: 1 });
  });

  it('returns ports for SUBCIRCUIT with def', () => {
    const sub: SubCircuitDef = {
      id: 's1', name: 'test',
      circuit: { nodes: [], wires: [] },
      inputPins: [{ externalPortId: 'a', internalNodeId: 'n', internalPortId: 'p' }],
      outputPins: [{ externalPortId: 'y', internalNodeId: 'n', internalPortId: 'p' }],
    };
    const ports = getNodePorts(NodeType.SUBCIRCUIT, 's1', [sub]);
    expect(ports).toHaveLength(2);
    expect(ports[0]).toMatchObject({ id: 'a', direction: 'input', index: 0, total: 1 });
    expect(ports[1]).toMatchObject({ id: 'y', direction: 'output', index: 0, total: 1 });
  });

  it('returns empty for SUBCIRCUIT without def', () => {
    const ports = getNodePorts(NodeType.SUBCIRCUIT, 'missing');
    expect(ports).toEqual([]);
  });

  it('returns ports for OR and XOR (same as AND)', () => {
    expect(getNodePorts(NodeType.OR)).toHaveLength(3);
    expect(getNodePorts(NodeType.XOR)).toHaveLength(3);
  });
});

describe('getPortPosition', () => {
  const node = { id: 'n1', type: NodeType.AND, x: 200, y: 100 };

  it('positions input port A on the left', () => {
    const ports = getNodePorts(NodeType.AND);
    const posA = getPortPosition(node, ports[0]);
    expect(posA.x).toBe(200); // left edge
    expect(posA.y).toBeGreaterThan(100);
    expect(posA.y).toBeLessThan(160);
  });

  it('positions input port B below A', () => {
    const ports = getNodePorts(NodeType.AND);
    const posA = getPortPosition(node, ports[0]);
    const posB = getPortPosition(node, ports[1]);
    expect(posB.y).toBeGreaterThan(posA.y);
  });

  it('positions output port on the right edge', () => {
    const ports = getNodePorts(NodeType.AND);
    const posOut = getPortPosition(node, ports[2]);
    expect(posOut.x).toBe(200 + NODE_WIDTH);
  });

  it('INPUT output port is on the right edge', () => {
    const defaultNode = { id: 'n', type: NodeType.INPUT };
    const ports = getNodePorts(NodeType.INPUT);
    const pos = getPortPosition(defaultNode, ports[0]);
    expect(pos.x).toBe(NODE_WIDTH); // output port is on right edge
    expect(pos.y).toBe(NODE_HEIGHT / 2);
  });

  it('handles node with undefined position using defaults', () => {
    const ports = getNodePorts(NodeType.OUTPUT);
    const pos = getPortPosition({ id: 'n1', type: NodeType.OUTPUT }, ports[0]);
    expect(pos.x).toBe(0);
    expect(pos.y).toBe(NODE_HEIGHT / 2);
  });
});

describe('getWireControlPoints', () => {
  it('returns two control points for a horizontal wire', () => {
    const [cp1, cp2] = getWireControlPoints(0, 0, 200, 0);
    expect(cp1.x).toBeGreaterThan(0);
    expect(cp1.x).toBeLessThan(200);
    expect(cp2.x).toBeGreaterThan(0);
    expect(cp2.x).toBeLessThan(200);
    expect(cp1.y).toBe(0);
    expect(cp2.y).toBe(0);
  });

  it('returns two control points for a vertical drop wire', () => {
    const [cp1, cp2] = getWireControlPoints(0, 0, 200, 100);
    expect(cp1.x).toBeGreaterThan(0);
    expect(cp2.x).toBeLessThan(200);
    expect(cp1.y).toBe(0);
    expect(cp2.y).toBe(100);
  });

  it('minimum offset is 40', () => {
    const [cp1] = getWireControlPoints(0, 0, 10, 0);
    expect(cp1.x - 0).toBeGreaterThanOrEqual(40);
  });
});

describe('getPortsByDirection', () => {
  const ports = [
    { id: 'a', label: 'A', direction: 'input' as const, index: 0, total: 2 },
    { id: 'b', label: 'B', direction: 'input' as const, index: 1, total: 2 },
    { id: 'out', label: 'Out', direction: 'output' as const, index: 0, total: 1 },
  ];

  it('returns only input ports', () => {
    const inputs = getPortsByDirection(ports, 'input');
    expect(inputs).toHaveLength(2);
    expect(inputs.every(p => p.direction === 'input')).toBe(true);
  });

  it('returns only output ports', () => {
    const outputs = getPortsByDirection(ports, 'output');
    expect(outputs).toHaveLength(1);
    expect(outputs[0].id).toBe('out');
  });

  it('returns empty array when no ports match', () => {
    expect(getPortsByDirection([], 'input')).toEqual([]);
  });
});

describe('snapToGrid', () => {
  it('snaps to nearest grid multiple', () => {
    expect(snapToGrid(0)).toBe(0);
    expect(snapToGrid(39)).toBe(40);
    expect(snapToGrid(40)).toBe(40);
    expect(snapToGrid(41)).toBe(40);
    expect(snapToGrid(79)).toBe(80);
    expect(Math.abs(snapToGrid(-1))).toBe(0);
    expect(snapToGrid(-39)).toBe(-40);
    expect(snapToGrid(-40)).toBe(-40);
    expect(snapToGrid(-41)).toBe(-40);
  });
});

describe('distanceToSegment', () => {
  it('returns 0 for point on segment', () => {
    expect(distanceToSegment(50, 0, 0, 0, 100, 0)).toBe(0);
  });

  it('returns perpendicular distance for point off segment', () => {
    expect(distanceToSegment(50, 10, 0, 0, 100, 0)).toBe(10);
  });

  it('handles zero-length segment (point distance)', () => {
    const d = distanceToSegment(10, 20, 5, 5, 5, 5);
    expect(d).toBeCloseTo(Math.hypot(5, 15));
  });

  it('clamps t to [0,1] for points beyond segment endpoints', () => {
    const d1 = distanceToSegment(-10, 0, 0, 0, 100, 0);
    expect(d1).toBe(10);
    const d2 = distanceToSegment(110, 0, 0, 0, 100, 0);
    expect(d2).toBe(10);
  });
});

describe('createNodeId / createWireId', () => {
  it('generates IDs with correct prefix', () => {
    expect(createNodeId()).toMatch(/^n_[a-f0-9]+$/);
    expect(createWireId()).toMatch(/^w_[a-f0-9]+$/);
  });

  it('generates unique IDs', () => {
    const ids = new Set(Array.from({ length: 10 }, () => createNodeId()));
    expect(ids.size).toBe(10);
  });
});
