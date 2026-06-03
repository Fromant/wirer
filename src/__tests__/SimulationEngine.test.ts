import { describe, it, expect } from 'vitest';
import { SimulationEngine } from '../SimulationEngine';
import { NodeType, SubCircuitDef } from '../types';

describe('SimulationEngine', () => {
  it('AND gate outputs 1 only when both inputs are 1', () => {
    const engine = new SimulationEngine({
      nodes: [
        { id: 'in1', type: NodeType.INPUT },
        { id: 'in2', type: NodeType.INPUT },
        { id: 'and1', type: NodeType.AND },
        { id: 'out1', type: NodeType.OUTPUT },
      ],
      wires: [
        { id: 'w1', sourceNodeId: 'in1', sourcePortId: 'out', targetNodeId: 'and1', targetPortId: 'a' },
        { id: 'w2', sourceNodeId: 'in2', sourcePortId: 'out', targetNodeId: 'and1', targetPortId: 'b' },
        { id: 'w3', sourceNodeId: 'and1', sourcePortId: 'out', targetNodeId: 'out1', targetPortId: 'in' },
      ],
    });

    expect(engine.getPortValue('out1', 'in')).toBe(false);

    engine.setInput('in1', true);
    engine.tick();
    expect(engine.getPortValue('out1', 'in')).toBe(false);

    engine.setInput('in2', true);
    engine.tick();
    expect(engine.getPortValue('out1', 'in')).toBe(true);
  });

  it('OR gate outputs 1 when at least one input is 1', () => {
    const engine = new SimulationEngine({
      nodes: [
        { id: 'in1', type: NodeType.INPUT },
        { id: 'in2', type: NodeType.INPUT },
        { id: 'or1', type: NodeType.OR },
        { id: 'out1', type: NodeType.OUTPUT },
      ],
      wires: [
        { id: 'w1', sourceNodeId: 'in1', sourcePortId: 'out', targetNodeId: 'or1', targetPortId: 'a' },
        { id: 'w2', sourceNodeId: 'in2', sourcePortId: 'out', targetNodeId: 'or1', targetPortId: 'b' },
        { id: 'w3', sourceNodeId: 'or1', sourcePortId: 'out', targetNodeId: 'out1', targetPortId: 'in' },
      ],
    });

    engine.setInput('in1', true);
    engine.tick();
    expect(engine.getPortValue('out1', 'in')).toBe(true);
  });

  it('XOR gate outputs 1 when inputs differ', () => {
    const engine = new SimulationEngine({
      nodes: [
        { id: 'in1', type: NodeType.INPUT },
        { id: 'in2', type: NodeType.INPUT },
        { id: 'xor1', type: NodeType.XOR },
        { id: 'out1', type: NodeType.OUTPUT },
      ],
      wires: [
        { id: 'w1', sourceNodeId: 'in1', sourcePortId: 'out', targetNodeId: 'xor1', targetPortId: 'a' },
        { id: 'w2', sourceNodeId: 'in2', sourcePortId: 'out', targetNodeId: 'xor1', targetPortId: 'b' },
        { id: 'w3', sourceNodeId: 'xor1', sourcePortId: 'out', targetNodeId: 'out1', targetPortId: 'in' },
      ],
    });

    engine.setInput('in1', true);
    engine.tick();
    expect(engine.getPortValue('out1', 'in')).toBe(true);

    engine.setInput('in2', true);
    engine.tick();
    expect(engine.getPortValue('out1', 'in')).toBe(false);
  });

  it('NOT gate inverts the input', () => {
    const engine = new SimulationEngine({
      nodes: [
        { id: 'in1', type: NodeType.INPUT },
        { id: 'not1', type: NodeType.NOT },
        { id: 'out1', type: NodeType.OUTPUT },
      ],
      wires: [
        { id: 'w1', sourceNodeId: 'in1', sourcePortId: 'out', targetNodeId: 'not1', targetPortId: 'in' },
        { id: 'w2', sourceNodeId: 'not1', sourcePortId: 'out', targetNodeId: 'out1', targetPortId: 'in' },
      ],
    });

    engine.setInput('in1', true);
    engine.tick();
    expect(engine.getPortValue('out1', 'in')).toBe(false);

    engine.setInput('in1', false);
    engine.tick();
    expect(engine.getPortValue('out1', 'in')).toBe(true);
  });

  it('NOT–NOT loop oscillates without infinite recursion', () => {
    const engine = new SimulationEngine({
      nodes: [
        { id: 'n1', type: NodeType.NOT },
        { id: 'n2', type: NodeType.NOT },
      ],
      wires: [
        { id: 'w1', sourceNodeId: 'n1', sourcePortId: 'out', targetNodeId: 'n2', targetPortId: 'in' },
        { id: 'w2', sourceNodeId: 'n2', sourcePortId: 'out', targetNodeId: 'n1', targetPortId: 'in' },
      ],
    });

    engine.tick();
    expect(engine.getPortValue('n1', 'out')).toBe(true);
    expect(engine.getPortValue('n2', 'out')).toBe(true);

    engine.tick();
    expect(engine.getPortValue('n1', 'out')).toBe(false);
    expect(engine.getPortValue('n2', 'out')).toBe(false);

    engine.tick();
    expect(engine.getPortValue('n1', 'out')).toBe(true);
    expect(engine.getPortValue('n2', 'out')).toBe(true);
  });

  it('subcircuit is computed correctly in one parent tick', () => {
    const andSub: SubCircuitDef = {
      id: 'andSub',
      name: 'AND Gate',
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

    const engine = new SimulationEngine(
      {
        nodes: [
          { id: 'ext_in1', type: NodeType.INPUT },
          { id: 'ext_in2', type: NodeType.INPUT },
          { id: 'sub1', type: NodeType.SUBCIRCUIT, subCircuitId: 'andSub' },
          { id: 'ext_out', type: NodeType.OUTPUT },
        ],
        wires: [
          { id: 'w1', sourceNodeId: 'ext_in1', sourcePortId: 'out', targetNodeId: 'sub1', targetPortId: 'pin_a' },
          { id: 'w2', sourceNodeId: 'ext_in2', sourcePortId: 'out', targetNodeId: 'sub1', targetPortId: 'pin_b' },
          { id: 'w3', sourceNodeId: 'sub1', sourcePortId: 'pin_y', targetNodeId: 'ext_out', targetPortId: 'in' },
        ],
      },
      [andSub],
    );

    engine.setInput('ext_in1', true);
    engine.setInput('ext_in2', true);
    engine.tick();

    expect(engine.getPortValue('ext_out', 'in')).toBe(true);
  });

  it('nested subcircuit (subcircuit inside subcircuit) works', () => {
    const innerNot: SubCircuitDef = {
      id: 'innerNot',
      name: 'Inverter',
      circuit: {
        nodes: [
          { id: 'ii', type: NodeType.INPUT },
          { id: 'ng', type: NodeType.NOT },
          { id: 'oo', type: NodeType.OUTPUT },
        ],
        wires: [
          { id: 'w1', sourceNodeId: 'ii', sourcePortId: 'out', targetNodeId: 'ng', targetPortId: 'in' },
          { id: 'w2', sourceNodeId: 'ng', sourcePortId: 'out', targetNodeId: 'oo', targetPortId: 'in' },
        ],
      },
      inputPins: [{ externalPortId: 'in', internalNodeId: 'ii', internalPortId: 'out' }],
      outputPins: [{ externalPortId: 'out', internalNodeId: 'oo', internalPortId: 'in' }],
    };

    const outerBuf: SubCircuitDef = {
      id: 'outerBuf',
      name: 'Buffer (two NOTs)',
      circuit: {
        nodes: [
          { id: 'bi', type: NodeType.INPUT },
          { id: 'n1', type: NodeType.SUBCIRCUIT, subCircuitId: 'innerNot' },
          { id: 'n2', type: NodeType.SUBCIRCUIT, subCircuitId: 'innerNot' },
          { id: 'bo', type: NodeType.OUTPUT },
        ],
        wires: [
          { id: 'w1', sourceNodeId: 'bi', sourcePortId: 'out', targetNodeId: 'n1', targetPortId: 'in' },
          { id: 'w2', sourceNodeId: 'n1', sourcePortId: 'out', targetNodeId: 'n2', targetPortId: 'in' },
          { id: 'w3', sourceNodeId: 'n2', sourcePortId: 'out', targetNodeId: 'bo', targetPortId: 'in' },
        ],
      },
      inputPins: [{ externalPortId: 'x', internalNodeId: 'bi', internalPortId: 'out' }],
      outputPins: [{ externalPortId: 'z', internalNodeId: 'bo', internalPortId: 'in' }],
    };

    const engine = new SimulationEngine(
      {
        nodes: [
          { id: 'src', type: NodeType.INPUT },
          { id: 'buf', type: NodeType.SUBCIRCUIT, subCircuitId: 'outerBuf' },
          { id: 'sink', type: NodeType.OUTPUT },
        ],
        wires: [
          { id: 'w1', sourceNodeId: 'src', sourcePortId: 'out', targetNodeId: 'buf', targetPortId: 'x' },
          { id: 'w2', sourceNodeId: 'buf', sourcePortId: 'z', targetNodeId: 'sink', targetPortId: 'in' },
        ],
      },
      [innerNot, outerBuf],
    );

    engine.setInput('src', true);
    engine.tick();
    engine.tick();
    expect(engine.getPortValue('sink', 'in')).toBe(true);

    engine.setInput('src', false);
    engine.tick();
    engine.tick();
    expect(engine.getPortValue('sink', 'in')).toBe(false);
  });

  it('returns false for nonexistent node port', () => {
    const engine = new SimulationEngine({ nodes: [], wires: [] });
    expect(engine.getPortValue('nonexistent', 'out')).toBe(false);
  });

  it('throws when setInput called on non-INPUT node', () => {
    const engine = new SimulationEngine({
      nodes: [{ id: 'and1', type: NodeType.AND }],
      wires: [],
    });
    expect(() => engine.setInput('and1', true)).toThrow('not an INPUT node');
  });

  it('handles empty circuit gracefully', () => {
    const engine = new SimulationEngine({ nodes: [], wires: [] });
    expect(() => engine.tick()).not.toThrow();
  });

  it('evaluates disconnected gates (no input wires) as false', () => {
    const engine = new SimulationEngine({
      nodes: [
        { id: 'and1', type: NodeType.AND },
        { id: 'not1', type: NodeType.NOT },
        { id: 'or1', type: NodeType.OR },
        { id: 'xor1', type: NodeType.XOR },
      ],
      wires: [],
    });
    engine.tick();
    expect(engine.getPortValue('and1', 'out')).toBe(false);
    expect(engine.getPortValue('not1', 'out')).toBe(true); // NOT with no input => in=false => out=true
    expect(engine.getPortValue('or1', 'out')).toBe(false);
    expect(engine.getPortValue('xor1', 'out')).toBe(false);
  });

  it('getPortValue on input port traces wire to source', () => {
    const engine = new SimulationEngine({
      nodes: [
        { id: 'in1', type: NodeType.INPUT },
        { id: 'and1', type: NodeType.AND },
      ],
      wires: [
        { id: 'w1', sourceNodeId: 'in1', sourcePortId: 'out', targetNodeId: 'and1', targetPortId: 'a' },
      ],
    });
    // Before tick, all values are false
    expect(engine.getPortValue('and1', 'a')).toBe(false);

    engine.setInput('in1', true);
    engine.tick();
    // After tick, AND's input port 'a' should trace wire to in1's output port which is true
    expect(engine.getPortValue('and1', 'a')).toBe(true);
  });
});
