import { Doc } from 'yjs';
import { describe, it, expect } from 'vitest';
import { runSimulation } from '../index.js';
import { NodeType, NodeConfig, WireConfig } from '../../../src/types.js';

function makeNode(id: string, type: NodeType): NodeConfig {
  return { id, type, label: type, x: 0, y: 0 };
}
function makeWire(id: string, sN: string, sP: string, tN: string, tP: string): WireConfig {
  return { id, sourceNodeId: sN, sourcePortId: sP, targetNodeId: tN, targetPortId: tP };
}

function createDoc(nodes: NodeConfig[], wires: WireConfig[], portValues: Record<string, boolean> = {}) {
  const doc = new Doc();
  const nm = doc.getMap<NodeConfig>('nodes');
  const wm = doc.getMap<WireConfig>('wires');
  const pm = doc.getMap<boolean>('portValues');
  for (const n of nodes) nm.set(n.id, n);
  for (const w of wires) wm.set(w.id, w);
  for (const [k, v] of Object.entries(portValues)) pm.set(k, v);
  return { doc };
}

describe('simulation integration', () => {
  it('simulates multi-gate circuit via return value', () => {
    const nodes = [
      makeNode('a', NodeType.INPUT),
      makeNode('b', NodeType.NOT),
      makeNode('c', NodeType.OUTPUT),
    ];
    const wires = [
      makeWire('w1', 'a', 'out', 'b', 'in'),
      makeWire('w2', 'b', 'out', 'c', 'in'),
    ];
    const { doc } = createDoc(nodes, wires, { 'input:a': true });

    const result = runSimulation(doc);

    expect(result['b:out']).toBe(false);
    expect(result['c:in']).toBe(false);
  });

  it('runSimulation is idempotent', () => {
    const { doc } = createDoc(
      [makeNode('a', NodeType.INPUT), makeNode('b', NodeType.NOT), makeNode('c', NodeType.AND)],
      [
        makeWire('w1', 'a', 'out', 'b', 'in'),
        makeWire('w2', 'b', 'out', 'c', 'a'),
        makeWire('w3', 'a', 'out', 'c', 'b'),
      ],
      { 'input:a': true },
    );

    const r1 = runSimulation(doc);
    const r2 = runSimulation(doc);

    expect(r1['b:out']).toBe(false);
    expect(r1['c:out']).toBe(false);
    expect(r2['b:out']).toBe(r1['b:out']);
    expect(r2['c:out']).toBe(r1['c:out']);
  });
});
