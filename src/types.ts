export enum NodeType {
  INPUT = 'INPUT',
  OUTPUT = 'OUTPUT',
  AND = 'AND',
  OR = 'OR',
  XOR = 'XOR',
  NOT = 'NOT',
  SUBCIRCUIT = 'SUBCIRCUIT',
}

export interface PinMapping {
  externalPortId: string;
  internalNodeId: string;
  internalPortId: string;
}

export interface SubCircuitDef {
  id: string;
  name: string;
  circuit: CircuitData;
  inputPins: PinMapping[];
  outputPins: PinMapping[];
}

export interface NodeConfig {
  id: string;
  type: NodeType;
  label?: string;
  x?: number;
  y?: number;
  properties?: Record<string, unknown>;
  subCircuitId?: string;
}

export interface WireConfig {
  id: string;
  sourceNodeId: string;
  sourcePortId: string;
  targetNodeId: string;
  targetPortId: string;
}

export interface CircuitData {
  nodes: NodeConfig[];
  wires: WireConfig[];
}
