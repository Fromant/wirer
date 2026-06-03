import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { useCircuitStore } from '../store/useCircuitStore';
import { NodeType, SubCircuitDef } from '@core/types';

// Helper to get fresh state
const state = () => useCircuitStore.getState();

beforeEach(() => {
  useCircuitStore.setState({
    nodes: [],
    wires: [],
    subCircuits: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    selectedIds: [],
    portValues: {},
    wireInProgress: null,
    isRunning: false,
    simFps: 0,
    _fpsCount: 0,
    _lastFpsReset: Date.now(),
    _yjsNodesMap: undefined,
    _yjsWiresMap: undefined,
    _yjsSubCircuitsMap: undefined,
    _yjsPortValuesMap: undefined,
    _undoManager: undefined,
    _sendStateless: undefined,
  });
});

afterEach(() => {
  // nothing to clean
});

describe('addNode', () => {
  it('adds an AND gate at the given position (snapped)', () => {
    state().addNode(NodeType.AND, 400, 300);
    const nodes = state().nodes;
    expect(nodes).toHaveLength(1);
    expect(nodes[0].type).toBe(NodeType.AND);
    expect(nodes[0].x).toBe(340);
    expect(nodes[0].y).toBe(290);
    expect(nodes[0].id).toBeTruthy();
    expect(nodes[0].label).toBe('AND');
  });

  it('adds multiple nodes with unique IDs', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.OUTPUT, 0, 0);
    state().addNode(NodeType.NOT, 0, 0);
    expect(state().nodes).toHaveLength(3);
    const ids = state().nodes.map(n => n.id);
    expect(new Set(ids).size).toBe(3);
  });

  it('adds SUBCIRCUIT with subCircuitId', () => {
    state().addNode(NodeType.SUBCIRCUIT, 100, 100, 'sub_1');
    expect(state().nodes[0].subCircuitId).toBe('sub_1');
    expect(state().nodes[0].type).toBe(NodeType.SUBCIRCUIT);
  });

  it('snaps position to grid for all gate types', () => {
    // snapToGrid(405)=400, 400-60=340; snapToGrid(295)=280, 280-30=250
    state().addNode(NodeType.OR, 405, 295);
    // snapToGrid(415)=400, 400-60=340; snapToGrid(305)=320, 320-30=290
    state().addNode(NodeType.XOR, 415, 305);
    // snapToGrid(425)=440, 440-60=380; snapToGrid(315)=320, 320-30=290
    state().addNode(NodeType.NOT, 425, 315);
    expect(state().nodes[0].x).toBe(340);
    expect(state().nodes[0].y).toBe(250);
    expect(state().nodes[1].x).toBe(340);
    expect(state().nodes[1].y).toBe(290);
    expect(state().nodes[2].x).toBe(380);
    expect(state().nodes[2].y).toBe(290);
  });
});

describe('updateNodePosition', () => {
  it('updates position converting from center to top-left (snapped)', () => {
    state().addNode(NodeType.AND, 400, 300);
    const id = state().nodes[0].id;
    state().updateNodePosition(id, 500, 400);
    expect(state().nodes[0].x).toBe(460);
    expect(state().nodes[0].y).toBe(370);
  });

  it('does nothing for nonexistent node ID', () => {
    state().addNode(NodeType.AND, 400, 300);
    state().updateNodePosition('nonexistent', 500, 400);
    expect(state().nodes).toHaveLength(1);
    expect(state().nodes[0].x).toBe(340);
  });
});

describe('addWire', () => {
  beforeEach(() => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.AND, 200, 0);
  });

  it('adds a wire between two nodes', () => {
    const nodes = state().nodes;
    const ok = state().addWire(nodes[0].id, 'out', nodes[1].id, 'a');
    expect(ok).toBe(true);
    expect(state().wires).toHaveLength(1);
    expect(state().wires[0].sourceNodeId).toBe(nodes[0].id);
    expect(state().wires[0].targetNodeId).toBe(nodes[1].id);
  });

  it('rejects wire to self', () => {
    const n = state().nodes[0];
    const ok = state().addWire(n.id, 'out', n.id, 'out');
    expect(ok).toBe(false);
    expect(state().wires).toHaveLength(0);
  });

  it('rejects duplicate wire (same ports)', () => {
    const n = state().nodes;
    state().addWire(n[0].id, 'out', n[1].id, 'a');
    const ok = state().addWire(n[0].id, 'out', n[1].id, 'a');
    expect(ok).toBe(false);
    expect(state().wires).toHaveLength(1);
  });

  it('rejects wire when node IDs do not exist', () => {
    const ok = state().addWire('nonexistent', 'out', 'also_fake', 'a');
    expect(ok).toBe(false);
  });

  it('accepts wire between SUBCIRCUIT ports', () => {
    state().addNode(NodeType.SUBCIRCUIT, 0, 0);
    state().addNode(NodeType.AND, 200, 0);
    const ok = state().addWire(state().nodes[0].id, 'out', state().nodes[1].id, 'a');
    expect(ok).toBe(true);
  });
});

describe('removeSelected', () => {
  it('removes selected nodes and their wires', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.AND, 200, 0);
    state().addNode(NodeType.OUTPUT, 400, 0);
    const nodes = state().nodes;
    state().addWire(nodes[0].id, 'out', nodes[1].id, 'a');
    state().addWire(nodes[1].id, 'out', nodes[2].id, 'in');
    state().setSelectedIds([nodes[1].id]);
    state().removeSelected();
    expect(state().nodes).toHaveLength(2);
    expect(state().nodes.find(n => n.id === nodes[1].id)).toBeUndefined();
    expect(state().wires).toHaveLength(0);
    expect(state().selectedIds).toHaveLength(0);
  });

  it('removes selected wires and preserves input values', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.AND, 200, 0);
    const [src, tgt] = state().nodes;
    state().addWire(src.id, 'out', tgt.id, 'a');

    state().toggleInputValue(src.id);
    const inputKey = `input:${src.id}`;
    expect(state().portValues[inputKey]).toBe(true);

    state().setSelectedIds([state().wires[0].id]);
    state().removeSelected();

    expect(state().wires).toHaveLength(0);
    expect(state().portValues[inputKey]).toBe(true);
    expect(state().selectedIds).toHaveLength(0);
  });

  it('clears portValues of deleted INPUT nodes', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.OUTPUT, 200, 0);
    const [src] = state().nodes;
    state().toggleInputValue(src.id);
    state().setSelectedIds([src.id]);
    state().removeSelected();
    expect(state().portValues).toEqual({});
  });

  it('is a no-op when nothing is selected', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().removeSelected();
    expect(state().nodes).toHaveLength(1);
  });

  it('removes mixed selection of nodes and wires', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.AND, 200, 0);
    state().addNode(NodeType.OUTPUT, 400, 0);
    const [src, gate, sink] = state().nodes;
    state().addWire(src.id, 'out', gate.id, 'a');
    state().addWire(gate.id, 'out', sink.id, 'in');
    // Select the AND gate and the first wire
    state().setSelectedIds([gate.id, state().wires[0].id]);
    state().removeSelected();
    expect(state().nodes).toHaveLength(2);
    expect(state().nodes.find(n => n.id === gate.id)).toBeUndefined();
    expect(state().wires).toHaveLength(0);
  });
});

describe('selection', () => {
  it('setSelectedIds([]) clears all selection including wires', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.AND, 200, 0);
    const [src, tgt] = state().nodes;
    state().addWire(src.id, 'out', tgt.id, 'a');
    const wire = state().wires[0];

    state().setSelectedIds([src.id, wire.id]);
    expect(state().selectedIds).toEqual([src.id, wire.id]);

    state().setSelectedIds([]);
    expect(state().selectedIds).toEqual([]);
  });

  it('selecting a node deselects previously selected wire', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.AND, 200, 0);
    const [src, tgt] = state().nodes;
    state().addWire(src.id, 'out', tgt.id, 'a');
    const wire = state().wires[0];

    state().setSelectedIds([wire.id]);
    expect(state().selectedIds).toEqual([wire.id]);

    state().setSelectedIds([src.id]);
    expect(state().selectedIds).toEqual([src.id]);
  });

  it('Shift+click adds to selection without removing existing', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.OUTPUT, 200, 0);
    const [n1, n2] = state().nodes;

    state().setSelectedIds([n1.id]);
    const s = new Set(state().selectedIds);
    s.add(n2.id);
    state().setSelectedIds(Array.from(s));

    expect(state().selectedIds).toContain(n1.id);
    expect(state().selectedIds).toContain(n2.id);
    expect(state().selectedIds).toHaveLength(2);
  });

  it('deselect with Shift+click removes node from selection', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.OUTPUT, 200, 0);
    const [n1, n2] = state().nodes;

    state().setSelectedIds([n1.id, n2.id]);
    const s = new Set(state().selectedIds);
    s.delete(n1.id);
    state().setSelectedIds(Array.from(s));

    expect(state().selectedIds).toEqual([n2.id]);
  });
});

describe('step', () => {
  it('sends stateless step message when _sendStateless is set', () => {
    const sent: unknown[] = [];
    useCircuitStore.setState({ _sendStateless: (msg) => { sent.push(msg); } });

    state().step();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({ type: 'step' });
  });

  it('does not crash when _sendStateless is not set', () => {
    expect(() => state().step()).not.toThrow();
  });

  it('does not modify portValues (server handles computation)', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().step();
    // portValues are not updated by step() on client
    expect(state().portValues).toEqual({});
  });
});

describe('toggleInputValue', () => {
  it('toggles input node value', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    const id = state().nodes[0].id;
    expect(state().portValues[`input:${id}`]).toBeFalsy();
    state().toggleInputValue(id);
    expect(state().portValues[`input:${id}`]).toBe(true);
    state().toggleInputValue(id);
    expect(state().portValues[`input:${id}`]).toBe(false);
  });

  it('sets input:value for any node type (store does not validate)', () => {
    state().addNode(NodeType.AND, 0, 0);
    const id = state().nodes[0].id;
    state().toggleInputValue(id);
    // toggleInputValue does not check node type - it sets the key regardless
    expect(state().portValues[`input:${id}`]).toBe(true);
  });
});

describe('toggleRun', () => {
  it('toggles isRunning and sends stateless messages', () => {
    const sent: unknown[] = [];
    useCircuitStore.setState({ _sendStateless: (msg) => { sent.push(msg); } });
    state().toggleRun();
    expect(state().isRunning).toBe(true);
    expect(sent).toEqual([{ type: 'run', running: true }]);
    state().toggleRun();
    expect(state().isRunning).toBe(false);
    expect(sent).toEqual([
      { type: 'run', running: true },
      { type: 'run', running: false },
    ]);
  });

  it('sends run:true after double-toggle-off-and-on', () => {
    const sent: unknown[] = [];
    useCircuitStore.setState({ _sendStateless: (msg) => { sent.push(msg); } });
    state().toggleRun(); // on
    state().toggleRun(); // off
    state().toggleRun(); // on again
    expect(sent).toEqual([
      { type: 'run', running: true },
      { type: 'run', running: false },
      { type: 'run', running: true },
    ]);
  });

  // _running is no longer written to Yjs — computed state is ephemeral via stateless messages
});

describe('setViewport', () => {
  it('updates viewport state', () => {
    state().setViewport({ x: 100, y: 200, zoom: 2 });
    expect(state().viewport).toEqual({ x: 100, y: 200, zoom: 2 });
  });

  it('handles zoom below 1', () => {
    state().setViewport({ x: 0, y: 0, zoom: 0.5 });
    expect(state().viewport.zoom).toBe(0.5);
  });
});

describe('wireInProgress', () => {
  it('sets and clears wire in progress', () => {
    state().setWireInProgress({ sourceNodeId: 'n1', sourcePortId: 'out' });
    expect(state().wireInProgress).toEqual({ sourceNodeId: 'n1', sourcePortId: 'out' });
    state().setWireInProgress(null);
    expect(state().wireInProgress).toBeNull();
  });
});

describe('cascaded gates (multi-tick simulation on server)', () => {
  // These tests verify the store step() sends the right message.
  // Actual cascaded-gate simulation is tested in core/SimulationEngine.test.ts
  it('step() sends stateless step message', () => {
    const sent: unknown[] = [];
    useCircuitStore.setState({ _sendStateless: (msg) => { sent.push(msg); } });
    state().step();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({ type: 'step' });
  });
});

describe('undo / redo', () => {
  it('undo and redo do not crash when no undo manager', () => {
    expect(() => { state().undo(); state().redo(); }).not.toThrow();
  });

  it('undo and redo do not crash with undefined undoManager', () => {
    useCircuitStore.setState({ _undoManager: undefined as any });
    expect(() => { state().undo(); state().redo(); }).not.toThrow();
  });
});

describe('downloadSchema / loadSchema', () => {
  it('downloadSchema creates and triggers anchor element', () => {
    const createSpy = vi.spyOn(document, 'createElement');
    state().downloadSchema();
    expect(createSpy).toHaveBeenCalledWith('a');
    createSpy.mockRestore();
  });

  it('loadSchema creates file input element', () => {
    const createSpy = vi.spyOn(document, 'createElement');
    state().loadSchema();
    expect(createSpy).toHaveBeenCalledWith('input');
    createSpy.mockRestore();
  });
});

describe('subCircuit step', () => {
  it('evaluates subcircuit via store step()', async () => {
    const andSub: SubCircuitDef = {
      id: 'andSub', name: 'AND Gate',
      circuit: {
        nodes: [
          { id: 'in_a', type: NodeType.INPUT },
          { id: 'in_b', type: NodeType.INPUT },
          { id: 'inner_and', type: NodeType.AND },
          { id: 'out_y', type: NodeType.OUTPUT },
        ],
        wires: [
          { id: 'w1', sourceNodeId: 'in_a', sourcePortId: 'out', targetNodeId: 'inner_and', targetPortId: 'a' },
          { id: 'w2', sourceNodeId: 'in_b', sourcePortId: 'out', targetNodeId: 'inner_and', targetPortId: 'b' },
          { id: 'w3', sourceNodeId: 'inner_and', sourcePortId: 'out', targetNodeId: 'out_y', targetPortId: 'in' },
        ],
      },
      inputPins: [
        { externalPortId: 'pin_a', internalNodeId: 'in_a', internalPortId: 'out' },
        { externalPortId: 'pin_b', internalNodeId: 'in_b', internalPortId: 'out' },
      ],
      outputPins: [
        { externalPortId: 'pin_y', internalNodeId: 'out_y', internalPortId: 'in' },
      ],
    };

    useCircuitStore.setState({ subCircuits: [andSub] });
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.INPUT, 0, 100);
    state().addNode(NodeType.SUBCIRCUIT, 200, 50, 'andSub');
    state().addNode(NodeType.OUTPUT, 400, 50);
    const n = state().nodes;

    state().addWire(n[0].id, 'out', n[2].id, 'pin_a');
    state().addWire(n[1].id, 'out', n[2].id, 'pin_b');
    state().addWire(n[2].id, 'pin_y', n[3].id, 'in');

    state().toggleInputValue(n[0].id);
    state().toggleInputValue(n[1].id);
    state().step();
    // step() sends stateless message; simulation result arrives from server via _setPortValues
  });
});

describe('bulk setters', () => {
  it('_setNodes replaces nodes array', () => {
    state()._setNodes([{ id: 'n1', type: NodeType.INPUT }]);
    expect(state().nodes).toHaveLength(1);
    expect(state().nodes[0].id).toBe('n1');
  });

  it('_setWires replaces wires array', () => {
    state()._setWires([{ id: 'w1', sourceNodeId: 'n1', sourcePortId: 'out', targetNodeId: 'n2', targetPortId: 'in' }]);
    expect(state().wires).toHaveLength(1);
  });

  it('_setSubCircuits replaces subCircuits array', () => {
    const sub: SubCircuitDef = { id: 's1', name: 't', circuit: { nodes: [], wires: [] }, inputPins: [], outputPins: [] };
    state()._setSubCircuits([sub]);
    expect(state().subCircuits).toHaveLength(1);
  });

  it('_setPortValues replaces portValues', () => {
    state()._setPortValues({ 'n1:out': true });
    expect(state().portValues['n1:out']).toBe(true);
  });
});

describe('_setYjsMaps', () => {
  it('stores Yjs map references', () => {
    const fakeMap = { set: () => {}, get: () => {}, delete: () => {}, forEach: () => {}, size: 0 } as any;
    state()._setYjsMaps({ nodes: fakeMap, wires: fakeMap, subCircuits: fakeMap, portValues: fakeMap });
    expect(state()._yjsNodesMap).toBe(fakeMap);
    expect(state()._yjsWiresMap).toBe(fakeMap);
    expect(state()._yjsSubCircuitsMap).toBe(fakeMap);
    expect(state()._yjsPortValuesMap).toBe(fakeMap);
  });
});

describe('groupToSubcircuit', () => {
  it('does nothing with fewer than 2 selected nodes', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().setSelectedIds([state().nodes[0].id]);
    state().groupToSubcircuit('test');
    expect(state().nodes).toHaveLength(1);
  });

  it('groups two connected nodes into a subcircuit', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.OUTPUT, 200, 0);
    const n = state().nodes;
    state().addWire(n[0].id, 'out', n[1].id, 'in');
    state().setSelectedIds([n[0].id, n[1].id]);

    state().groupToSubcircuit('MyGroup');

    // Original nodes replaced by one SUBCIRCUIT node
    expect(state().nodes).toHaveLength(1);
    expect(state().nodes[0].type).toBe(NodeType.SUBCIRCUIT);
    expect(state().nodes[0].label).toBe('MyGroup');
    // No wires remain (internal wire is inside subcircuit)
    expect(state().wires).toHaveLength(0);
    // Selected is the new node
    expect(state().selectedIds).toHaveLength(1);
    expect(state().selectedIds[0]).toBe(state().nodes[0].id);
  });

  it('preserves external connections when grouping', () => {
    // External INPUT -> (selected INPUT -> selected NOT) -> external OUTPUT
    state().addNode(NodeType.INPUT, 0, 0);       // ext input (n0)
    state().addNode(NodeType.INPUT, 100, 100);     // inner input (n1)
    state().addNode(NodeType.NOT, 200, 100);       // inner NOT (n2)
    state().addNode(NodeType.OUTPUT, 400, 100);    // ext output (n3)
    const [extIn, innerIn, innerNot, extOut] = state().nodes;

    state().addWire(extIn.id, 'out', innerIn.id, 'in');
    state().addWire(innerIn.id, 'out', innerNot.id, 'in');
    state().addWire(innerNot.id, 'out', extOut.id, 'in');

    // Select inner nodes only
    state().setSelectedIds([innerIn.id, innerNot.id]);
    state().groupToSubcircuit('Buffer');

    // Should have 3 nodes: extIn, extOut, new SUBCIRCUIT
    expect(state().nodes).toHaveLength(3);
    const subNode = state().nodes.find(n => n.type === NodeType.SUBCIRCUIT);
    expect(subNode).toBeTruthy();

    // Should have 2 wires: extIn -> sub, sub -> extOut
    expect(state().wires).toHaveLength(2);
    // One wire from extIn to subnode, one from subnode to extOut
    const wireToSub = state().wires.find(w => w.sourceNodeId === extIn.id);
    const wireFromSub = state().wires.find(w => w.targetNodeId === extOut.id);
    expect(wireToSub).toBeTruthy();
    expect(wireToSub!.targetNodeId).toBe(subNode!.id);
    expect(wireFromSub).toBeTruthy();
    expect(wireFromSub!.sourceNodeId).toBe(subNode!.id);

    // subCircuit definition was created
    expect(state().subCircuits).toHaveLength(1);
    expect(state().subCircuits[0].name).toBe('Buffer');
  });
});
