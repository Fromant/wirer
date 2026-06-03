import * as Y from 'yjs';
import { YjsManager } from './YjsManager';
import { useCircuitStore } from '../store/useCircuitStore';

export function createYjsSync(mgr: YjsManager) {
  const store = useCircuitStore;

  // --- Yjs → Store observers ---

  const onNodesChanged = () => {
    store.getState()._setNodes(mgr.getNodes());
  };

  const onWiresChanged = () => {
    store.getState()._setWires(mgr.getWires());
  };

  const onSubCircuitsChanged = () => {
    store.getState()._setSubCircuits(mgr.getSubCircuits());
  };

  const onPortValuesChanged = () => {
    store.getState()._setPortValues(mgr.getPortValues());
  };

  mgr.nodesMap.observe(onNodesChanged);
  mgr.wiresMap.observe(onWiresChanged);
  mgr.subCircuitsMap.observe(onSubCircuitsChanged);
  mgr.portValuesMap.observe(onPortValuesChanged);

  // Initial sync — if Yjs already has data, push to store
  if (mgr.nodesMap.size > 0) onNodesChanged();
  if (mgr.wiresMap.size > 0) onWiresChanged();
  if (mgr.subCircuitsMap.size > 0) onSubCircuitsChanged();
  if (mgr.portValuesMap.size > 0) onPortValuesChanged();

  return () => {
    mgr.nodesMap.unobserve(onNodesChanged);
    mgr.wiresMap.unobserve(onWiresChanged);
    mgr.subCircuitsMap.unobserve(onSubCircuitsChanged);
    mgr.portValuesMap.unobserve(onPortValuesChanged);
  };
}
