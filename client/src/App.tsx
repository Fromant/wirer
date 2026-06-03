import { useEffect, useRef } from 'react';
import { Toolbar } from './components/Toolbar';
import { Canvas } from './components/Canvas';
import { YjsManager } from './yjs/YjsManager';
import { createYjsSync } from './yjs/yjsSync';
import { useCircuitStore } from './store/useCircuitStore';

export function App() {
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const mgr = new YjsManager();
    const unsubSync = createYjsSync(mgr);

    // Inject Yjs maps into the store so actions push to Yjs
    useCircuitStore.getState()._setYjsMaps({
      nodes: mgr.nodesMap,
      wires: mgr.wiresMap,
      subCircuits: mgr.subCircuitsMap,
      portValues: mgr.portValuesMap,
    });

    return () => {
      unsubSync();
      mgr.destroy();
    };
  }, []);

  return (
    <div className="app">
      <Toolbar />
      <Canvas />
    </div>
  );
}
