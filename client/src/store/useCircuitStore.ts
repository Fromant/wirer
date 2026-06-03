import { create } from 'zustand';
import { NodeConfig, WireConfig, SubCircuitDef, CircuitData, NodeType } from '@core/types';
import { SimulationEngine } from '@core/SimulationEngine';
import { getNodePorts, PORT_RADIUS, snapToGrid } from '../utils/geometry';

export interface WireInProgress {
  sourceNodeId: string;
  sourcePortId: string;
}

function generateId(): string {
  return crypto.randomUUID().slice(0, 8);
}

const DEFAULT_NODE_OFFSET = 50;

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
  step: () => void;
  toggleRun: () => void;
  toggleInputValue: (nodeId: string) => void;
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

  addNode: (type, x, y, subCircuitId) => {
    const id = `n_${generateId()}`;
    const cx = snapToGrid(x);
    const cy = snapToGrid(y);
    const node: NodeConfig = {
      id,
      type,
      label: labelForType[type],
      x: cx - 60,
      y: cy - 30,
      subCircuitId,
    };
    set(state => ({ nodes: [...state.nodes, node] }));
  },

  updateNodePosition: (id, x, y) => {
    const cx = snapToGrid(x);
    const cy = snapToGrid(y);
    set(state => ({
      nodes: state.nodes.map(n =>
        n.id === id ? { ...n, x: cx - 60, y: cy - 30 } : n,
      ),
    }));
  },

  removeSelected: () => {
    const { nodes, wires, selectedIds, portValues } = get();
    const idSet = new Set(selectedIds);
    const remainingNodes = nodes.filter(n => !idSet.has(n.id));
    const remainingWires = wires.filter(w => !idSet.has(w.id) && !idSet.has(w.sourceNodeId) && !idSet.has(w.targetNodeId));
    const nodeIds = new Set(remainingNodes.map(n => n.id));
    // Preserve input values for remaining INPUT nodes
    const newPortValues: Record<string, boolean> = {};
    for (const [key, val] of Object.entries(portValues)) {
      if (key.startsWith('input:')) {
        const nodeId = key.slice(6);
        if (nodeIds.has(nodeId)) newPortValues[key] = val;
      }
    }
    set({
      nodes: remainingNodes,
      wires: remainingWires,
      selectedIds: [],
      portValues: newPortValues,
    });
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
    set(state => ({ wires: [...state.wires, wire] }));
    return true;
  },

  setSelectedIds: (ids) => {
    set({ selectedIds: ids });
  },

  setViewport: (vp) => {
    set({ viewport: vp });
  },

  setWireInProgress: (wip) => {
    set({ wireInProgress: wip });
  },

  step: () => {
    const state = get();
    const circuitData: CircuitData = { nodes: state.nodes, wires: state.wires };
    const engine = new SimulationEngine(circuitData, state.subCircuits);

    for (const node of state.nodes) {
      if (node.type === NodeType.INPUT) {
        const key = `input:${node.id}`;
        const value = state.portValues[key] ?? false;
        try {
          engine.setInput(node.id, value);
        } catch {
          // node might not exist in engine
        }
      }
    }

    engine.tick();

    const newValues: Record<string, boolean> = {};
    for (const node of state.nodes) {
      const ports = getNodePorts(node.type, node.subCircuitId, state.subCircuits);
      for (const port of ports) {
        try {
          const value = engine.getPortValue(node.id, port.id);
          newValues[`${node.id}:${port.id}`] = value;
        } catch {
          newValues[`${node.id}:${port.id}`] = false;
        }
      }
      if (node.type === NodeType.INPUT) {
        const key = `input:${node.id}`;
        newValues[key] = state.portValues[key] ?? false;
      }
    }

    set({ portValues: newValues });
  },

  toggleRun: () => {
    const state = get();
    if (state.isRunning) {
      if (state.runIntervalId !== null) {
        clearInterval(state.runIntervalId);
      }
      set({ isRunning: false, runIntervalId: null });
    } else {
      const id = setInterval(() => {
        get().step();
      }, 200);
      set({ isRunning: true, runIntervalId: id });
    }
  },

  toggleInputValue: (nodeId) => {
    const key = `input:${nodeId}`;
    const current = get().portValues[key] ?? false;
    set(state => ({
      portValues: { ...state.portValues, [key]: !current },
    }));
  },
}));
