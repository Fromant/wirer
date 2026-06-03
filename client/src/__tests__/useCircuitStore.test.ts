import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { useCircuitStore } from '../store/useCircuitStore';
import { NodeType } from '@core/types';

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
    runIntervalId: null,
  });
});

afterEach(() => {
  const id = useCircuitStore.getState().runIntervalId;
  if (id !== null) clearInterval(id);
});

describe('addNode', () => {
  it('adds an AND gate at the given position (snapped)', () => {
    state().addNode(NodeType.AND, 400, 300);
    const nodes = state().nodes;
    expect(nodes).toHaveLength(1);
    expect(nodes[0].type).toBe(NodeType.AND);
    expect(nodes[0].x).toBe(340); // snap(400) = 400, 400 - 60
    expect(nodes[0].y).toBe(290); // snap(300) = 320, 320 - 30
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
});

describe('updateNodePosition', () => {
  it('updates position converting from center to top-left (snapped)', () => {
    state().addNode(NodeType.AND, 400, 300);
    const id = state().nodes[0].id;
    state().updateNodePosition(id, 500, 400);
    expect(state().nodes[0].x).toBe(460); // snap(500) = 520, 520 - 60
    expect(state().nodes[0].y).toBe(370); // snap(400) = 400, 400 - 30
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
});

describe('step', () => {
  it('computes AND gate output', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.INPUT, 0, 100);
    state().addNode(NodeType.AND, 200, 50);
    state().addNode(NodeType.OUTPUT, 400, 50);
    const n = state().nodes;
    state().addWire(n[0].id, 'out', n[2].id, 'a');
    state().addWire(n[1].id, 'out', n[2].id, 'b');
    state().addWire(n[2].id, 'out', n[3].id, 'in');

    // Both inputs false → output false
    state().step();
    expect(state().portValues[`${n[3].id}:in`]).toBe(false);

    // Toggle first input true → still false (AND)
    state().toggleInputValue(n[0].id);
    state().step();
    expect(state().portValues[`${n[3].id}:in`]).toBe(false);

    // Toggle second input true → now true
    state().toggleInputValue(n[1].id);
    state().step();
    expect(state().portValues[`${n[3].id}:in`]).toBe(true);
  });

  it('NOT gate inverts input', () => {
    state().addNode(NodeType.INPUT, 0, 0);
    state().addNode(NodeType.NOT, 200, 0);
    state().addNode(NodeType.OUTPUT, 400, 0);
    const n = state().nodes;
    state().addWire(n[0].id, 'out', n[1].id, 'in');
    state().addWire(n[1].id, 'out', n[2].id, 'in');

    state().toggleInputValue(n[0].id); // set input true
    state().step();
    expect(state().portValues[`${n[2].id}:in`]).toBe(false);

    state().toggleInputValue(n[0].id); // set input false
    state().step();
    expect(state().portValues[`${n[2].id}:in`]).toBe(true);
  });

  it('does not crash on empty circuit', () => {
    expect(() => state().step()).not.toThrow();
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
});

describe('toggleRun', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('starts and stops simulation interval', () => {
    state().toggleRun();
    expect(state().isRunning).toBe(true);
    expect(state().runIntervalId).not.toBeNull();
    state().toggleRun();
    expect(state().isRunning).toBe(false);
    expect(state().runIntervalId).toBeNull();
  });
});

describe('setViewport', () => {
  it('updates viewport state', () => {
    state().setViewport({ x: 100, y: 200, zoom: 2 });
    expect(state().viewport).toEqual({ x: 100, y: 200, zoom: 2 });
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
