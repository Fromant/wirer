import { Server } from '@hocuspocus/server';
import { PrismaClient } from '@prisma/client';
import * as Y from 'yjs';
import http from 'http';
import { SimulationEngine } from '../../src/SimulationEngine.js';
import { NodeType, CircuitData, NodeConfig, SubCircuitDef } from '../../src/types.js';

const prisma = new PrismaClient();

// --- Hocuspocus (multiplayer + persistence) ---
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
});

hsServer.listen().then(() => {
  console.log('Hocuspocus server listening on http://localhost:1234');
}).catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

// --- Simulation API (REST) ---
const SIM_API_PORT = parseInt(process.env.SIM_API_PORT || '1235', 10);

const simServer = http.createServer(async (req, res) => {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== 'POST' || !req.url?.startsWith('/simulate')) {
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  try {
    const buffers: Buffer[] = [];
    for await (const chunk of req) {
      buffers.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(buffers).toString());

    const nodes: NodeConfig[] = body.nodes ?? [];
    const wires = body.wires ?? [];
    const subCircuits: SubCircuitDef[] = body.subCircuits ?? [];
    const inputValues: Record<string, boolean> = body.inputValues ?? {};

    const circuitData: CircuitData = { nodes, wires };
    const engine = new SimulationEngine(circuitData, subCircuits);

    for (const node of nodes) {
      if (node.type === NodeType.INPUT) {
        const key = `input:${node.id}`;
        const value = inputValues[key] ?? false;
        try {
          engine.setInput(node.id, value);
        } catch { /* engine already has the node */ }
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      engine.tick();
    }

    const portValues: Record<string, boolean> = {};
    for (const node of nodes) {
      const ports = getPortsForNode(node, subCircuits);
      for (const port of ports) {
        try {
          portValues[`${node.id}:${port.id}`] = engine.getPortValue(node.id, port.id);
        } catch {
          portValues[`${node.id}:${port.id}`] = false;
        }
      }
      if (node.type === NodeType.INPUT) {
        portValues[`input:${node.id}`] = inputValues[`input:${node.id}`] ?? false;
      }
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ portValues }));
  } catch (err) {
    console.error('Simulation error:', err);
    res.writeHead(500);
    res.end(JSON.stringify({ error: 'Simulation failed' }));
  }
});

simServer.listen(SIM_API_PORT, () => {
  console.log(`Simulation API listening on http://localhost:${SIM_API_PORT}`);
});

// --- Shared helpers (duplicated from client's geometry to avoid deps) ---
interface PortInfo {
  id: string;
  direction: 'input' | 'output';
}

function getPortsForNode(node: NodeConfig, subCircuits: SubCircuitDef[]): PortInfo[] {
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
