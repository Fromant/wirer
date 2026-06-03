import { Doc } from 'yjs';
import { describe, it, expect } from 'vitest';
import { NodeType, NodeConfig, WireConfig, SubCircuitDef } from '../../../src/types.js';
import { runSimulation, getPortsForNode } from '../index.js';

function makeNode(id: string, type: NodeType, overrides: Partial<NodeConfig> = {}): NodeConfig {
  return { id, type, label: type, x: 0, y: 0, ...overrides };
}

function makeWire(id: string, sourceNodeId: string, sourcePortId: string, targetNodeId: string, targetPortId: string): WireConfig {
  return { id, sourceNodeId, sourcePortId, targetNodeId, targetPortId };
}

describe('getPortsForNode', () => {
  it('returns output port for INPUT node', () => {
    const node = makeNode('n1', NodeType.INPUT);
    expect(getPortsForNode(node, [])).toEqual([{ id: 'out', direction: 'output' }]);
  });

  it('returns input port for OUTPUT node', () => {
    const node = makeNode('n2', NodeType.OUTPUT);
    expect(getPortsForNode(node, [])).toEqual([{ id: 'in', direction: 'input' }]);
  });

  it('returns a,b,out for AND/OR/XOR', () => {
    for (const type of [NodeType.AND, NodeType.OR, NodeType.XOR]) {
      expect(getPortsForNode(makeNode('n', type), [])).toEqual([
        { id: 'a', direction: 'input' },
        { id: 'b', direction: 'input' },
        { id: 'out', direction: 'output' },
      ]);
    }
  });

  it('returns in,out for NOT', () => {
    expect(getPortsForNode(makeNode('n', NodeType.NOT), [])).toEqual([
      { id: 'in', direction: 'input' },
      { id: 'out', direction: 'output' },
    ]);
  });

  it('returns subcircuit ports', () => {
    const sub: SubCircuitDef = {
      id: 'sub1', name: 'test',
      circuit: { nodes: [], wires: [] },
      inputPins: [{ externalPortId: 'x', internalNodeId: 'n1', internalPortId: 'a' }],
      outputPins: [{ externalPortId: 'y', internalNodeId: 'n2', internalPortId: 'out' }],
    };
    const node = makeNode('n', NodeType.SUBCIRCUIT, { subCircuitId: 'sub1' });
    expect(getPortsForNode(node, [sub])).toEqual([
      { id: 'x', direction: 'input' },
      { id: 'y', direction: 'output' },
    ]);
  });

  it('returns empty for subcircuit with unknown subCircuitId', () => {
    const node = makeNode('n', NodeType.SUBCIRCUIT, { subCircuitId: 'missing' });
    expect(getPortsForNode(node, [])).toEqual([]);
  });

  it('returns empty for unknown node type', () => {
    const node = makeNode('n', 'UNKNOWN' as NodeType);
    expect(getPortsForNode(node, [])).toEqual([]);
  });
});

describe('runSimulation', () => {
  it('computes AND gate output', () => {
    const nodes = [
      makeNode('a', NodeType.INPUT),
      makeNode('b', NodeType.INPUT),
      makeNode('c', NodeType.AND),
    ];
    const wires = [
      makeWire('w1', 'a', 'out', 'c', 'a'),
      makeWire('w2', 'b', 'out', 'c', 'b'),
    ];
    const portValues = { 'input:a': true, 'input:b': true };
    const { doc } = createDoc(nodes, wires, [], portValues);

    const result = runSimulation(doc);

    expect(result['c:out']).toBe(true);
  });

  it('computes OR gate output', () => {
    const nodes = [
      makeNode('a', NodeType.INPUT),
      makeNode('b', NodeType.INPUT),
      makeNode('c', NodeType.OR),
    ];
    const wires = [
      makeWire('w1', 'a', 'out', 'c', 'a'),
      makeWire('w2', 'b', 'out', 'c', 'b'),
    ];
    const { doc } = createDoc(nodes, wires, [], { 'input:a': true, 'input:b': false });

    const result = runSimulation(doc);
    expect(result['c:out']).toBe(true);
  });

  it('computes XOR gate output', () => {
    const nodes = [
      makeNode('a', NodeType.INPUT),
      makeNode('b', NodeType.INPUT),
      makeNode('c', NodeType.XOR),
    ];
    const wires = [
      makeWire('w1', 'a', 'out', 'c', 'a'),
      makeWire('w2', 'b', 'out', 'c', 'b'),
    ];
    const { doc } = createDoc(nodes, wires, [], { 'input:a': true, 'input:b': false });

    const result = runSimulation(doc);

    expect(result['c:out']).toBe(true);
  });

  it('computes NOT gate output', () => {
    const nodes = [
      makeNode('a', NodeType.INPUT),
      makeNode('b', NodeType.NOT),
    ];
    const wires = [
      makeWire('w1', 'a', 'out', 'b', 'in'),
    ];
    const { doc } = createDoc(nodes, wires, [], { 'input:a': true });

    const result = runSimulation(doc);

    expect(result['b:out']).toBe(false);
  });

  it('chains multiple gates', () => {
    const nodes = [
      makeNode('a', NodeType.INPUT),
      makeNode('b', NodeType.INPUT),
      makeNode('and1', NodeType.AND),
      makeNode('not1', NodeType.NOT),
    ];
    const wires = [
      makeWire('w1', 'a', 'out', 'and1', 'a'),
      makeWire('w2', 'b', 'out', 'and1', 'b'),
      makeWire('w3', 'and1', 'out', 'not1', 'in'),
    ];
    const { doc } = createDoc(nodes, wires, [], { 'input:a': true, 'input:b': true });

    const result = runSimulation(doc);

    // AND outputs true, NOT inverts to false
    expect(result['not1:out']).toBe(false);
  });

  it('handles empty circuit without throwing', () => {
    const { doc } = createDoc([], []);
    expect(() => runSimulation(doc)).not.toThrow();
  });

  it('handles circuit with only inputs', () => {
    const nodes = [makeNode('a', NodeType.INPUT)];
    const { doc } = createDoc(nodes, [], [], { 'input:a': true });

    const result = runSimulation(doc);

    expect(result['a:out']).toBe(true);
  });

  it('does not include input values in return result (only computed ports)', () => {
    const nodes = [makeNode('a', NodeType.INPUT)];
    const { doc } = createDoc(nodes, [], [], { 'input:a': true });

    const result = runSimulation(doc);

    expect(result['a:out']).toBe(true);
    expect(result['input:a']).toBeUndefined();
  });

  it('handles subcircuit simulation', () => {
    const internalNodes = [
      makeNode('x', NodeType.INPUT),
      makeNode('y', NodeType.INPUT),
      makeNode('z', NodeType.AND),
    ];
    const internalWires = [
      makeWire('iw1', 'x', 'out', 'z', 'a'),
      makeWire('iw2', 'y', 'out', 'z', 'b'),
    ];
    const sub: SubCircuitDef = {
      id: 'sub1', name: 'AND',
      circuit: { nodes: internalNodes, wires: internalWires },
      inputPins: [
        { externalPortId: 'in_a', internalNodeId: 'x', internalPortId: 'out' },
        { externalPortId: 'in_b', internalNodeId: 'y', internalPortId: 'out' },
      ],
      outputPins: [
        { externalPortId: 'out_z', internalNodeId: 'z', internalPortId: 'out' },
      ],
    };
    const nodes = [
      makeNode('a', NodeType.INPUT),
      makeNode('b', NodeType.INPUT),
      makeNode('sub', NodeType.SUBCIRCUIT, { subCircuitId: 'sub1' }),
    ];
    const wires = [
      makeWire('w1', 'a', 'out', 'sub', 'in_a'),
      makeWire('w2', 'b', 'out', 'sub', 'in_b'),
    ];
    const { doc } = createDoc(nodes, wires, [sub], { 'input:a': true, 'input:b': true });

    const result = runSimulation(doc);

    expect(result['sub:out_z']).toBe(true);
  });
});

function createDoc(nodes: NodeConfig[], wires: WireConfig[], subCircuits: SubCircuitDef[] = [], portValues: Record<string, boolean> = {}) {
  const doc = new Doc();
  const nodesMap = doc.getMap<NodeConfig>('nodes');
  const wiresMap = doc.getMap<WireConfig>('wires');
  const subsMap = doc.getMap<SubCircuitDef>('subCircuits');
  const pvMap = doc.getMap<boolean>('portValues');

  for (const n of nodes) nodesMap.set(n.id, n);
  for (const w of wires) wiresMap.set(w.id, w);
  for (const s of subCircuits) subsMap.set(s.id, s);
  for (const [k, v] of Object.entries(portValues)) pvMap.set(k, v);

  return { doc };
}
