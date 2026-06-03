import { NodeType, SubCircuitDef, NodeConfig, WireConfig, CircuitData } from './types';

interface Port {
  id: string;
  label: string;
  direction: 'input' | 'output';
  value: boolean;
  nextValue: boolean;
}

interface InternalNode {
  config: NodeConfig;
  ports: Map<string, Port>;
}

export class SimulationEngine {
  private nodes = new Map<string, InternalNode>();
  private wires: WireConfig[];
  private subCircuits = new Map<string, SubCircuitDef>();
  private subEngines = new Map<string, SimulationEngine>();

  constructor(data: CircuitData, subCircuits?: SubCircuitDef[]) {
    this.wires = data.wires;

    for (const sub of subCircuits ?? []) {
      this.subCircuits.set(sub.id, sub);
    }

    for (const nodeConfig of data.nodes) {
      this.addNode(nodeConfig);
    }
  }

  private addNode(config: NodeConfig): void {
    const ports = this.createPorts(config);
    this.nodes.set(
      config.id,
      { config, ports: new Map(ports.map(p => [p.id, p])) },
    );
  }

  private createPorts(config: NodeConfig): Port[] {
    switch (config.type) {
      case NodeType.INPUT:
        return [{ id: 'out', label: 'Out', direction: 'output', value: false, nextValue: false }];
      case NodeType.OUTPUT:
        return [{ id: 'in', label: 'In', direction: 'input', value: false, nextValue: false }];
      case NodeType.AND:
      case NodeType.OR:
      case NodeType.XOR:
        return [
          { id: 'a', label: 'A', direction: 'input', value: false, nextValue: false },
          { id: 'b', label: 'B', direction: 'input', value: false, nextValue: false },
          { id: 'out', label: 'Out', direction: 'output', value: false, nextValue: false },
        ];
      case NodeType.NOT:
        return [
          { id: 'in', label: 'In', direction: 'input', value: false, nextValue: false },
          { id: 'out', label: 'Out', direction: 'output', value: false, nextValue: false },
        ];
      case NodeType.SUBCIRCUIT: {
        const subDef = this.subCircuits.get(config.subCircuitId ?? '');
        if (!subDef) return [];
        return [
          ...subDef.inputPins.map(p => ({
            id: p.externalPortId,
            label: p.externalPortId,
            direction: 'input' as const,
            value: false,
            nextValue: false,
          })),
          ...subDef.outputPins.map(p => ({
            id: p.externalPortId,
            label: p.externalPortId,
            direction: 'output' as const,
            value: false,
            nextValue: false,
          })),
        ];
      }
      default:
        return [];
    }
  }

  setInput(nodeId: string, value: boolean): void {
    const node = this.nodes.get(nodeId);
    if (!node || node.config.type !== NodeType.INPUT) {
      throw new Error(`Node "${nodeId}" is not an INPUT node`);
    }
    const outPort = node.ports.get('out');
    outPort!.value = value;
    outPort!.nextValue = value;
  }

  tick(): void {
    for (const node of this.nodes.values()) {
      switch (node.config.type) {
        case NodeType.INPUT:
        case NodeType.OUTPUT:
          continue;
        case NodeType.SUBCIRCUIT:
          this.computeSubcircuit(node);
          break;
        default:
          this.computeGate(node);
      }
    }

    for (const node of this.nodes.values()) {
      for (const port of node.ports.values()) {
        if (port.direction === 'output') {
          port.value = port.nextValue;
        }
      }
    }
  }

  private computeGate(node: InternalNode): void {
    const outPort = node.ports.get('out');
    if (!outPort) return;

    switch (node.config.type) {
      case NodeType.AND:
      case NodeType.OR:
      case NodeType.XOR:
        outPort.nextValue = this.evaluateGate(node.config.type, [
          this.getInputValue(node.config.id, 'a'),
          this.getInputValue(node.config.id, 'b'),
        ]);
        break;
      case NodeType.NOT:
        outPort.nextValue = this.evaluateGate(node.config.type, [
          this.getInputValue(node.config.id, 'in'),
        ]);
        break;
    }
  }

  private evaluateGate(type: NodeType, inputs: boolean[]): boolean {
    switch (type) {
      case NodeType.AND: return inputs.every(Boolean);
      case NodeType.OR: return inputs.some(Boolean);
      case NodeType.XOR: return inputs.filter(Boolean).length % 2 === 1;
      case NodeType.NOT: return !inputs[0];
      default: return false;
    }
  }

  private getInputValue(nodeId: string, portId: string): boolean {
    const wire = this.wires.find(
      w => w.targetNodeId === nodeId && w.targetPortId === portId,
    );
    if (!wire) return false;
    const sourceNode = this.nodes.get(wire.sourceNodeId);
    if (!sourceNode) return false;
    const sourcePort = sourceNode.ports.get(wire.sourcePortId);
    if (!sourcePort) return false;
    return sourcePort.value;
  }

  private computeSubcircuit(node: InternalNode): void {
    const subDef = this.subCircuits.get(node.config.subCircuitId ?? '');
    if (!subDef) return;

    let subEngine = this.subEngines.get(subDef.id);
    if (!subEngine) {
      subEngine = new SimulationEngine(subDef.circuit, Array.from(this.subCircuits.values()));
      this.subEngines.set(subDef.id, subEngine);
    }

    for (const pin of subDef.inputPins) {
      const value = this.getInputValue(node.config.id, pin.externalPortId);
      subEngine.setInput(pin.internalNodeId, value);
    }

    subEngine.tick();

    for (const pin of subDef.outputPins) {
      const value = subEngine.getPortValue(pin.internalNodeId, pin.internalPortId);
      const outPort = node.ports.get(pin.externalPortId);
      if (outPort) {
        outPort.nextValue = value;
      }
    }
  }

  getPortValue(nodeId: string, portId: string): boolean {
    const port = this.nodes.get(nodeId)?.ports.get(portId);
    if (!port) return false;
    if (port.direction === 'output') return port.value;
    return this.getInputValue(nodeId, portId);
  }
}
