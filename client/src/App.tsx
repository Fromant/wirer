import { useEffect, useRef } from 'react';
import * as Y from 'yjs';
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

    // UndoManager for local undo/redo — only track structural maps, NOT portValues
    const undoManager = new Y.UndoManager([
      mgr.nodesMap,
      mgr.wiresMap,
      mgr.subCircuitsMap,
    ], { captureTimeout: 300 });
    useCircuitStore.getState()._setUndoManager(undoManager);

    // Inject Yjs maps into the store so actions push to Yjs
    useCircuitStore.getState()._setYjsMaps({
      nodes: mgr.nodesMap,
      wires: mgr.wiresMap,
      subCircuits: mgr.subCircuitsMap,
      portValues: mgr.portValuesMap,
    });

    // Wire sendStateless for server-bound actions
    useCircuitStore.getState()._setSendStateless((msg) => {
      mgr.provider.sendStateless(JSON.stringify(msg));
    });

    // Keyboard shortcuts: Ctrl+Z / Ctrl+Shift+Z
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.ctrlKey && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoManager.undo();
      } else if (e.ctrlKey && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
        e.preventDefault();
        undoManager.redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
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
