import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { NodeConfig, WireConfig, SubCircuitDef } from '@core/types';
import { useCircuitStore } from '../store/useCircuitStore';

const DEFAULT_ROOM = 'default';
const WS_URL = import.meta.env.VITE_WS_URL ?? 'ws://localhost:1234';

export class YjsManager {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  nodesMap: Y.Map<NodeConfig>;
  wiresMap: Y.Map<WireConfig>;
  subCircuitsMap: Y.Map<SubCircuitDef>;
  portValuesMap: Y.Map<boolean>;

  constructor(roomName?: string) {
    const room = getRoomFromURL() || roomName || DEFAULT_ROOM;

    this.doc = new Y.Doc();
    this.nodesMap = this.doc.getMap('nodes');
    this.wiresMap = this.doc.getMap('wires');
    this.subCircuitsMap = this.doc.getMap('subCircuits');
    this.portValuesMap = this.doc.getMap('portValues');

    this.provider = new HocuspocusProvider({
      url: WS_URL,
      name: room,
      document: this.doc,
      onStateless: ({ payload }) => {
        try {
          const msg = JSON.parse(payload);
          if (msg.type === 'simResult') {
            useCircuitStore.getState()._setPortValues({ ...msg.portValues, _running: msg.isRunning });
          }
        } catch {}
      },
    });
  }

  destroy() {
    this.provider.disconnect();
    this.provider.destroy();
    this.doc.destroy();
  }

  getNodes(): NodeConfig[] {
    return Array.from(this.nodesMap.values());
  }

  getWires(): WireConfig[] {
    return Array.from(this.wiresMap.values());
  }

  getSubCircuits(): SubCircuitDef[] {
    return Array.from(this.subCircuitsMap.values());
  }

  getPortValues(): Record<string, boolean> {
    const result: Record<string, boolean> = {};
    this.portValuesMap.forEach((v, k) => { result[k] = v; });
    return result;
  }
}

function getRoomFromURL(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return params.get('room');
}
