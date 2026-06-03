import { Server } from '@hocuspocus/server';
import { PrismaClient } from '@prisma/client';
import * as Y from 'yjs';
import { SimulationEngine } from '../../src/SimulationEngine.js';
import { NodeType, CircuitData, NodeConfig, WireConfig, SubCircuitDef } from '../../src/types.js';

const prisma = new PrismaClient();

const roomConnections = new Map<string, Set<any>>();
const lastPortValues = new Map<string, Record<string, boolean>>();
const runStates = new Map<string, { doc: Y.Doc; timeout: NodeJS.Immediate | null }>();

function broadcastToRoom(documentName: string, data: object) {
  const connections = roomConnections.get(documentName);
  if (!connections) return;
  const msg = JSON.stringify(data);
  for (const conn of connections) {
    try { conn.sendStateless(msg); } catch {}
  }
}

export function runSimulation(document: Y.Doc): Record<string, boolean> {
  const nodesMap = document.getMap<NodeConfig>('nodes');
  const wiresMap = document.getMap('wires');
  const subCircuitsMap = document.getMap<SubCircuitDef>('subCircuits');

  const nodes = Array.from(nodesMap.values()) as NodeConfig[];
  const wires = Array.from(wiresMap.values()) as WireConfig[];
  const subCircuits = Array.from(subCircuitsMap.values()) as SubCircuitDef[];

  const inputValues: Record<string, boolean> = {};
  const pvMap = document.getMap<boolean>('portValues');
  pvMap.forEach((v, k) => {
    if (k.startsWith('input:')) inputValues[k] = v;
  });

  const circuitData: CircuitData = { nodes, wires };
  const engine = new SimulationEngine(circuitData, subCircuits);

  for (const node of nodes) {
    if (node.type === NodeType.INPUT) {
      try { engine.setInput(node.id, inputValues[`input:${node.id}`] ?? false); } catch {}
    }
  }

  for (let i = 0; i < Math.max(nodes.length, 1); i++) {
    engine.tick();
  }

  const result: Record<string, boolean> = {};
  for (const node of nodes) {
    const ports = getPortsForNode(node, subCircuits);
    for (const port of ports) {
      try {
        const key = `${node.id}:${port.id}`;
        result[key] = engine.getPortValue(node.id, port.id);
      } catch {}
    }
  }

  return result;
}

function scheduleRunLoop(documentName: string) {
  const state = runStates.get(documentName);
  if (!state) return;

  const portValues = runSimulation(state.doc);
  lastPortValues.set(documentName, portValues);
  broadcastToRoom(documentName, { type: 'simResult', portValues, isRunning: true });

  state.timeout = setImmediate(() => scheduleRunLoop(documentName));
}

const hsServer = Server.configure({
  port: 1234,

  async onLoadDocument({ document, documentName }) {
    const doc = await prisma.document.findUnique({
      where: { roomName: documentName },
    });

    if (doc) {
      const update = new Uint8Array(doc.data);
      Y.applyUpdate(document, update);
    }

    return document;
  },

  async onStoreDocument({ document, documentName }) {
    const data = Buffer.from(Y.encodeStateAsUpdate(document));

    await prisma.document.upsert({
      where: { roomName: documentName },
      update: { data },
      create: { roomName: documentName, data },
    });
  },

  async onConnect({ documentName, connection }) {
    if (!roomConnections.has(documentName)) {
      roomConnections.set(documentName, new Set());
    }
    roomConnections.get(documentName)!.add(connection);

    const last = lastPortValues.get(documentName);
    if (last) {
      connection.sendStateless(JSON.stringify({
        type: 'simResult',
        portValues: last,
        isRunning: runStates.has(documentName),
      }));
    }
  },

  async onDisconnect({ documentName, connection }) {
    const connections = roomConnections.get(documentName);
    if (connections) {
      connections.delete(connection);
      if (connections.size === 0) {
        roomConnections.delete(documentName);
        const state = runStates.get(documentName);
        if (state && state.timeout) {
          clearImmediate(state.timeout);
          runStates.delete(documentName);
        }
      }
    }
  },

  async onStateless({ payload, document, documentName }) {
    try {
      const msg = JSON.parse(payload) as { type: string; running?: boolean };

      if (msg.type === 'step') {
        const portValues = runSimulation(document);
        lastPortValues.set(documentName, portValues);
        broadcastToRoom(documentName, {
          type: 'simResult',
          portValues,
          isRunning: false,
        });
      } else if (msg.type === 'run') {
        if (msg.running) {
          if (!runStates.has(documentName)) {
            runStates.set(documentName, { doc: document, timeout: null });
            scheduleRunLoop(documentName);
          }
        } else {
          const state = runStates.get(documentName);
          if (state) {
            if (state.timeout) clearImmediate(state.timeout);
            runStates.delete(documentName);
          }
          const portValues = runSimulation(document);
          lastPortValues.set(documentName, portValues);
          broadcastToRoom(documentName, {
            type: 'simResult',
            portValues,
            isRunning: false,
          });
        }
      }
    } catch (err) {
      console.error('[server] onStateless error:', err);
    }
  },
});

const isMain = process.argv[1]?.endsWith('index.ts') ?? false;
if (isMain) {
  hsServer.listen().then(() => {
    console.log('Hocuspocus server listening on http://localhost:1234');
  }).catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

// --- Shared helpers ---
interface PortInfo {
  id: string;
  direction: 'input' | 'output';
}

export function getPortsForNode(node: NodeConfig, subCircuits: SubCircuitDef[]): PortInfo[] {
  switch (node.type) {
    case NodeType.INPUT:
      return [{ id: 'out', direction: 'output' }];
    case NodeType.OUTPUT:
      return [{ id: 'in', direction: 'input' }];
    case NodeType.AND:
    case NodeType.OR:
    case NodeType.XOR:
      return [
        { id: 'a', direction: 'input' },
        { id: 'b', direction: 'input' },
        { id: 'out', direction: 'output' },
      ];
    case NodeType.NOT:
      return [
        { id: 'in', direction: 'input' },
        { id: 'out', direction: 'output' },
      ];
    case NodeType.SUBCIRCUIT: {
      const sub = subCircuits?.find(s => s.id === node.subCircuitId);
      if (!sub) return [];
      return [
        ...sub.inputPins.map(p => ({ id: p.externalPortId, direction: 'input' as const })),
        ...sub.outputPins.map(p => ({ id: p.externalPortId, direction: 'output' as const })),
      ];
    }
    default:
      return [];
  }
}
