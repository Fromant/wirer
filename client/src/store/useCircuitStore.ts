import { create } from 'zustand';
import { NodeConfig, WireConfig, SubCircuitDef, CircuitData, NodeType } from '@core/types';
import { SimulationEngine } from '@core/SimulationEngine';
import { getNodePorts, snapToGrid } from '../utils/geometry';

const SIMULATE_URL = import.meta.env.VITE_SIMULATE_URL ?? 'http://localhost:1235/simulate';

export interface WireInProgress {
  sourceNodeId: string;
  sourcePortId: string;
}

function generateId(): string {
  return crypto.randomUUID().slice(0, 8);
}

export interface CircuitStore {
  nodes: NodeConfig[];
  wires: WireConfig[];
  subCircuits: SubCircuitDef[];
  viewport: { x: number; y: number; zoom: number };
  selectedIds: string[];
  portValues: Record<string, boolean>;
  wireInProgress: WireInProgress | null;
  isRunning: boolean;
  runIntervalId: ReturnType<typeof setInterval> | null;

  addNode: (type: NodeType, x: number, y: number, subCircuitId?: string) => void;
  updateNodePosition: (id: string, x: number, y: number) => void;
  removeSelected: () => void;
  addWire: (sourceNodeId: string, sourcePortId: string, targetNodeId: string, targetPortId: string) => boolean;
  setSelectedIds: (ids: string[]) => void;
  setViewport: (vp: { x: number; y: number; zoom: number }) => void;
  setWireInProgress: (wip: WireInProgress | null) => void;
  step: () => Promise<void>;
  toggleRun: () => void;
  toggleInputValue: (nodeId: string) => void;
  groupToSubcircuit: (name: string) => void;

  // Bulk setters for Yjs sync
  _setNodes: (nodes: NodeConfig[]) => void;
  _setWires: (wires: WireConfig[]) => void;
  _setSubCircuits: (subs: SubCircuitDef[]) => void;
  _setPortValues: (pv: Record<string, boolean>) => void;
  _yjsNodesMap?: import('yjs').Map<NodeConfig>;
  _yjsWiresMap?: import('yjs').Map<WireConfig>;
  _yjsSubCircuitsMap?: import('yjs').Map<SubCircuitDef>;
  _yjsPortValuesMap?: import('yjs').Map<boolean>;
  _undoManager?: import('yjs').UndoManager;
  _setYjsMaps: (maps: {
    nodes: import('yjs').Map<NodeConfig>;
    wires: import('yjs').Map<WireConfig>;
    subCircuits: import('yjs').Map<SubCircuitDef>;
    portValues: import('yjs').Map<boolean>;
  }) => void;
  _setUndoManager: (um: import('yjs').UndoManager) => void;
  undo: () => void;
  redo: () => void;
  downloadSchema: () => void;
  loadSchema: () => void;
}

const labelForType: Record<NodeType, string> = {
  [NodeType.INPUT]: 'INPUT',
  [NodeType.OUTPUT]: 'OUTPUT',
  [NodeType.AND]: 'AND',
  [NodeType.OR]: 'OR',
  [NodeType.XOR]: 'XOR',
  [NodeType.NOT]: 'NOT',
  [NodeType.SUBCIRCUIT]: 'SUBCIRCUIT',
};

async function simulateCircuit(
  nodes: NodeConfig[],
  wires: WireConfig[],
  subCircuits: SubCircuitDef[],
  portValues: Record<string, boolean>,
): Promise<Record<string, boolean>> {
  const runLocal = () => {
    const circuitData: CircuitData = { nodes, wires };
    const engine = new SimulationEngine(circuitData, subCircuits);

    for (const node of nodes) {
      if (node.type === NodeType.INPUT) {
        const key = `input:${node.id}`;
        const value = portValues[key] ?? false;
        try { engine.setInput(node.id, value); } catch { /* ok */ }
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      engine.tick();
    }

    const result: Record<string, boolean> = {};
    for (const node of nodes) {
      const ports = getNodePorts(node.type, node.subCircuitId, subCircuits);
      for (const port of ports) {
        try {
          result[`${node.id}:${port.id}`] = engine.getPortValue(node.id, port.id);
        } catch {
          result[`${node.id}:${port.id}`] = false;
        }
      }
      if (node.type === NodeType.INPUT) {
        const key = `input:${node.id}`;
        result[key] = portValues[key] ?? false;
      }
    }
    return result;
  };

  // Try server first, fall back to local
  try {
    const resp = await fetch(SIMULATE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nodes,
        wires,
        subCircuits,
        inputValues: portValues,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      return data.portValues as Record<string, boolean>;
    }
  } catch { /* server unavailable */ }

  return runLocal();
}

export const useCircuitStore = create<CircuitStore>((set, get) => ({
  nodes: [],
  wires: [],
  subCircuits: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  selectedIds: [],
  portValues: {},
  wireInProgress: null,
  isRunning: false,
  runIntervalId: null,

  // --- Yjs map refs ---
  _yjsNodesMap: undefined,
  _yjsWiresMap: undefined,
  _yjsSubCircuitsMap: undefined,
  _yjsPortValuesMap: undefined,
  _undoManager: undefined,

  _setYjsMaps(maps) {
    set({
      _yjsNodesMap: maps.nodes,
      _yjsWiresMap: maps.wires,
      _yjsSubCircuitsMap: maps.subCircuits,
      _yjsPortValuesMap: maps.portValues,
    });
  },

  _setUndoManager(um) { set({ _undoManager: um }); },

  undo() {
    get()._undoManager?.undo();
  },

  redo() {
    get()._undoManager?.redo();
  },

  downloadSchema() {
    const { nodes, wires, subCircuits, portValues } = get();
    const data = { nodes, wires, subCircuits, portValues };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'circuit.json';
    a.click();
    URL.revokeObjectURL(url);
  },

  async loadSchema() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        const yjsNodes = get()._yjsNodesMap;
        const yjsWires = get()._yjsWiresMap;
        const yjsSubs = get()._yjsSubCircuitsMap;
        const yjsPV = get()._yjsPortValuesMap;
        if (yjsNodes && yjsWires && yjsSubs && yjsPV) {
          yjsNodes.clear();
          yjsWires.clear();
          yjsSubs.clear();
          yjsPV.clear();
          for (const n of (data.nodes ?? [])) yjsNodes.set(n.id, n);
          for (const w of (data.wires ?? [])) yjsWires.set(w.id, w);
          for (const s of (data.subCircuits ?? [])) yjsSubs.set(s.id, s);
          if (data.portValues) {
            for (const [k, v] of Object.entries(data.portValues)) yjsPV.set(k, v as boolean);
          }
        } else {
          set({
            nodes: data.nodes ?? [],
            wires: data.wires ?? [],
            subCircuits: data.subCircuits ?? [],
            portValues: data.portValues ?? {},
          });
        }
      } catch (err) {
        console.error('Failed to load schema:', err);
      }
    };
    input.click();
  },

  // --- Bulk setters (called by Yjs sync) ---
  _setNodes(nodes) { set({ nodes }); },
  _setWires(wires) { set({ wires }); },
  _setSubCircuits(subs) { set({ subCircuits: subs }); },
  _setPortValues(pv) { set({ portValues: pv }); },

  // --- User actions (push to Yjs when available) ---
  step: async () => {
    const state = get();
    const newValues = await simulateCircuit(state.nodes, state.wires, state.subCircuits, state.portValues);

    const yjsPV = get()._yjsPortValuesMap;
    if (yjsPV) {
      for (const [k, v] of Object.entries(newValues)) {
        yjsPV.set(k, v);
      }
    } else {
      set({ portValues: newValues });
    }
  },

  addNode: (type, x, y, subCircuitId) => {
    const id = `n_${generateId()}`;
    const cx = snapToGrid(x);
    const cy = snapToGrid(y);
    const node: NodeConfig = {
      id, type, label: labelForType[type],
      x: cx - 60, y: cy - 30, subCircuitId,
    };
    const yjsNodes = get()._yjsNodesMap;
    if (yjsNodes) {
      yjsNodes.set(node.id, node);
    } else {
      set(state => ({ nodes: [...state.nodes, node] }));
    }
  },

  updateNodePosition: (id, x, y) => {
    const cx = snapToGrid(x);
    const cy = snapToGrid(y);
    const yjsNodes = get()._yjsNodesMap;
    if (yjsNodes) {
      const existing = yjsNodes.get(id);
      if (existing) {
        yjsNodes.set(id, { ...existing, x: cx - 60, y: cy - 30 });
      }
    } else {
      set(state => ({
        nodes: state.nodes.map(n =>
          n.id === id ? { ...n, x: cx - 60, y: cy - 30 } : n,
        ),
      }));
    }
  },

  removeSelected: () => {
    const { nodes, wires, selectedIds, portValues } = get();
    const idSet = new Set(selectedIds);
    const remainingNodes = nodes.filter(n => !idSet.has(n.id));
    const remainingWires = wires.filter(
      w => !idSet.has(w.id) && !idSet.has(w.sourceNodeId) && !idSet.has(w.targetNodeId),
    );
    const nodeIds = new Set(remainingNodes.map(n => n.id));
    const newPortValues: Record<string, boolean> = {};
    for (const [key, val] of Object.entries(portValues)) {
      if (key.startsWith('input:')) {
        const nodeId = key.slice(6);
        if (nodeIds.has(nodeId)) newPortValues[key] = val;
      }
    }

    const yjsNodes = get()._yjsNodesMap;
    const yjsWires = get()._yjsWiresMap;
    const yjsPV = get()._yjsPortValuesMap;

    if (yjsNodes && yjsWires) {
      for (const id of selectedIds) {
        yjsNodes.delete(id);
        yjsWires.delete(id);
      }
      // Also delete wires attached to deleted nodes
      for (const w of wires) {
        if (idSet.has(w.sourceNodeId) || idSet.has(w.targetNodeId)) {
          yjsWires.delete(w.id);
        }
      }
      // Update portValues in Yjs
      if (yjsPV) {
        yjsPV.forEach((_, key) => { if (key.startsWith('input:')) { const nid = key.slice(6); if (!nodeIds.has(nid)) yjsPV.delete(key); } });
      }
      set({ selectedIds: [] });
    } else {
      set({ nodes: remainingNodes, wires: remainingWires, selectedIds: [], portValues: newPortValues });
    }
  },

  addWire: (sourceNodeId, sourcePortId, targetNodeId, targetPortId) => {
    const { nodes, wires } = get();
    const sourceNode = nodes.find(n => n.id === sourceNodeId);
    const targetNode = nodes.find(n => n.id === targetNodeId);
    if (!sourceNode || !targetNode) return false;
    if (sourceNodeId === targetNodeId) return false;
    const exists = wires.some(
      w => w.sourceNodeId === sourceNodeId && w.sourcePortId === sourcePortId
        && w.targetNodeId === targetNodeId && w.targetPortId === targetPortId,
    );
    if (exists) return false;

    const id = `w_${generateId()}`;
    const wire: WireConfig = { id, sourceNodeId, sourcePortId, targetNodeId, targetPortId };
    const yjsWires = get()._yjsWiresMap;
    if (yjsWires) {
      yjsWires.set(id, wire);
    } else {
      set(state => ({ wires: [...state.wires, wire] }));
    }
    return true;
  },

  setSelectedIds: (ids) => { set({ selectedIds: ids }); },
  setViewport: (vp) => { set({ viewport: vp }); },
  setWireInProgress: (wip) => { set({ wireInProgress: wip }); },

  toggleRun: () => {
    const state = get();
    if (state.isRunning) {
      if (state.runIntervalId !== null) clearInterval(state.runIntervalId);
      set({ isRunning: false, runIntervalId: null });
    } else {
      const id = setInterval(() => { get().step(); }, 200);
      set({ isRunning: true, runIntervalId: id });
    }
  },

  toggleInputValue: (nodeId) => {
    const key = `input:${nodeId}`;
    const current = get().portValues[key] ?? false;
    const yjsPV = get()._yjsPortValuesMap;
    if (yjsPV) {
      yjsPV.set(key, !current);
    } else {
      set(state => ({ portValues: { ...state.portValues, [key]: !current } }));
    }
  },

  groupToSubcircuit: (name) => {
    const { nodes, wires, selectedIds } = get();
    const selectedNodeIds = new Set(selectedIds);
    const selectedNodes = nodes.filter(n => selectedNodeIds.has(n.id));

    if (selectedNodes.length < 2) return;

    // Find wires between selected nodes (internal)
    const internalWires = wires.filter(w =>
      selectedNodeIds.has(w.sourceNodeId) && selectedNodeIds.has(w.targetNodeId),
    );

    // Find wires connecting selected → non-selected (external outputs)
    const externalOutputWires = wires.filter(w =>
      selectedNodeIds.has(w.sourceNodeId) && !selectedNodeIds.has(w.targetNodeId),
    );

    // Find wires connecting non-selected → selected (external inputs)
    const externalInputWires = wires.filter(w =>
      !selectedNodeIds.has(w.sourceNodeId) && selectedNodeIds.has(w.targetNodeId),
    );

    // Build input pins
    const inputPins: Array<{ externalPortId: string; internalNodeId: string; internalPortId: string }> = [];
    const inputPinSet = new Set<string>();
    for (const w of externalInputWires) {
      const key = `${w.targetNodeId}:${w.targetPortId}`;
      if (!inputPinSet.has(key)) {
        inputPinSet.add(key);
        inputPins.push({
          externalPortId: `in_${w.targetNodeId.slice(0, 4)}_${w.targetPortId}`,
          internalNodeId: w.targetNodeId,
          internalPortId: w.targetPortId,
        });
      }
    }

    // Build output pins
    const outputPins: Array<{ externalPortId: string; internalNodeId: string; internalPortId: string }> = [];
    const outputPinSet = new Set<string>();
    for (const w of externalOutputWires) {
      const key = `${w.sourceNodeId}:${w.sourcePortId}`;
      if (!outputPinSet.has(key)) {
        outputPinSet.add(key);
        outputPins.push({
          externalPortId: `out_${w.sourceNodeId.slice(0, 4)}_${w.sourcePortId}`,
          internalNodeId: w.sourceNodeId,
          internalPortId: w.sourcePortId,
        });
      }
    }

    // Also add ports for any selected node ports that aren't connected externally
    // (These become unconnected subcircuit ports — user can wire them inside)
    for (const node of selectedNodes) {
      const ports = getNodePorts(node.type, node.subCircuitId, get().subCircuits);
      for (const port of ports) {
        const hasInternal = internalWires.some(w =>
          (w.sourceNodeId === node.id && w.sourcePortId === port.id) ||
          (w.targetNodeId === node.id && w.targetPortId === port.id),
        );
        if (hasInternal) continue;
        const hasExternal = [...externalInputWires, ...externalOutputWires].some(w =>
          (w.sourceNodeId === node.id && w.sourcePortId === port.id) ||
          (w.targetNodeId === node.id && w.targetPortId === port.id),
        );
        if (hasExternal) continue;
        if (port.direction === 'input') {
          const key = `${node.id}:${port.id}`;
          if (!inputPinSet.has(key)) {
            inputPinSet.add(key);
            inputPins.push({
              externalPortId: `in_${node.id.slice(0, 4)}_${port.id}`,
              internalNodeId: node.id,
              internalPortId: port.id,
            });
          }
        } else {
          const key = `${node.id}:${port.id}`;
          if (!outputPinSet.has(key)) {
            outputPinSet.add(key);
            outputPins.push({
              externalPortId: `out_${node.id.slice(0, 4)}_${port.id}`,
              internalNodeId: node.id,
              internalPortId: port.id,
            });
          }
        }
      }
    }

    const subId = `sub_${generateId()}`;
    const subDef: SubCircuitDef = {
      id: subId,
      name,
      circuit: { nodes: selectedNodes, wires: internalWires },
      inputPins,
      outputPins,
    };

    // Compute center of selected nodes
    const avgX = selectedNodes.reduce((s, n) => s + (n.x ?? 0) + 60, 0) / selectedNodes.length;
    const avgY = selectedNodes.reduce((s, n) => s + (n.y ?? 0) + 30, 0) / selectedNodes.length;
    const cx = snapToGrid(avgX);
    const cy = snapToGrid(avgY);

    const yjsNodes = get()._yjsNodesMap;
    const yjsWires = get()._yjsWiresMap;
    const yjsSubs = get()._yjsSubCircuitsMap;

    const subNode: NodeConfig = {
      id: `n_${generateId()}`,
      type: NodeType.SUBCIRCUIT,
      label: name,
      x: cx - 60,
      y: cy - 30,
      subCircuitId: subId,
    };

    if (yjsNodes && yjsWires && yjsSubs) {
      yjsSubs.set(subId, subDef);
      for (const nid of selectedNodeIds) yjsNodes.delete(nid);
      yjsNodes.set(subNode.id, subNode);
      for (const w of internalWires) yjsWires.delete(w.id);
      for (const w of externalInputWires) yjsWires.delete(w.id);
      for (const w of externalOutputWires) yjsWires.delete(w.id);
      for (let i = 0; i < inputPins.length; i++) {
        const w = externalInputWires[i];
        if (w) {
          const wid = `w_${generateId()}`;
          yjsWires.set(wid, {
            id: wid,
            sourceNodeId: w.sourceNodeId,
            sourcePortId: w.sourcePortId,
            targetNodeId: subNode.id,
            targetPortId: inputPins[i].externalPortId,
          });
        }
      }
      for (let i = 0; i < outputPins.length; i++) {
        const w = externalOutputWires[i];
        if (w) {
          const wid = `w_${generateId()}`;
          yjsWires.set(wid, {
            id: wid,
            sourceNodeId: subNode.id,
            sourcePortId: outputPins[i].externalPortId,
            targetNodeId: w.targetNodeId,
            targetPortId: w.targetPortId,
          });
        }
      }
    } else {
      // Local mode (no Yjs) — update Zustand directly
      const remainingNodes = nodes.filter(n => !selectedNodeIds.has(n.id));
      const remainingWires = wires.filter(w =>
        !selectedNodeIds.has(w.sourceNodeId) && !selectedNodeIds.has(w.targetNodeId),
      );
      // Build new wires for external connections
      const newWires: WireConfig[] = [];
      for (let i = 0; i < inputPins.length; i++) {
        const w = externalInputWires[i];
        if (w) {
          newWires.push({
            id: `w_${generateId()}`,
            sourceNodeId: w.sourceNodeId,
            sourcePortId: w.sourcePortId,
            targetNodeId: subNode.id,
            targetPortId: inputPins[i].externalPortId,
          });
        }
      }
      for (let i = 0; i < outputPins.length; i++) {
        const w = externalOutputWires[i];
        if (w) {
          newWires.push({
            id: `w_${generateId()}`,
            sourceNodeId: subNode.id,
            sourcePortId: outputPins[i].externalPortId,
            targetNodeId: w.targetNodeId,
            targetPortId: w.targetPortId,
          });
        }
      }
      set({
        nodes: [...remainingNodes, subNode],
        wires: newWires,
        subCircuits: [...get().subCircuits, subDef],
        selectedIds: [subNode.id],
      });
    }
  },
}));
