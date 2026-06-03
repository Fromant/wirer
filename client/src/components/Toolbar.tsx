import { useCallback } from 'react';
import { NodeType } from '@core/types';
import { useCircuitStore } from '../store/useCircuitStore';

const NODE_TYPES = [
  { type: NodeType.INPUT, label: 'In', color: '#48bb78' },
  { type: NodeType.OUTPUT, label: 'Out', color: '#fc8181' },
  { type: NodeType.AND, label: 'AND', color: '#63b3ed' },
  { type: NodeType.OR, label: 'OR', color: '#63b3ed' },
  { type: NodeType.XOR, label: 'XOR', color: '#63b3ed' },
  { type: NodeType.NOT, label: 'NOT', color: '#b794f4' },
];

export function Toolbar() {
  const addNode = useCircuitStore(s => s.addNode);
  const step = useCircuitStore(s => s.step);
  const toggleRun = useCircuitStore(s => s.toggleRun);
  const isRunning = useCircuitStore(s => s.isRunning);
  const removeSelected = useCircuitStore(s => s.removeSelected);
  const selectedIds = useCircuitStore(s => s.selectedIds);

  const handleAddNode = useCallback((type: NodeType) => {
    const vp = useCircuitStore.getState().viewport;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const worldX = (cx - vp.x) / vp.zoom;
    const worldY = (cy - vp.y) / vp.zoom;
    addNode(type, worldX, worldY);
  }, [addNode]);

  return (
    <div className="toolbar">
      <span className="title">Wirer</span>

      <div className="separator" />

      <span className="label">Gates</span>
      {NODE_TYPES.map(nt => (
        <button
          key={nt.type}
          onClick={() => handleAddNode(nt.type)}
          title={`Add ${nt.type} gate`}
          style={{ borderLeft: `3px solid ${nt.color}` }}
        >
          {nt.label}
        </button>
      ))}

      <div className="separator" />

      <span className="label">Sim</span>
      <button onClick={step} disabled={isRunning} title="Step one tick">
        Step
      </button>
      <button
        onClick={toggleRun}
        className={isRunning ? 'active' : ''}
        title={isRunning ? 'Stop simulation' : 'Run simulation'}
      >
        {isRunning ? 'Stop' : 'Run'}
      </button>

      <div className="separator" />

      <button
        onClick={removeSelected}
        className="danger"
        disabled={selectedIds.length === 0}
        title="Delete selected"
      >
        Del
      </button>
    </div>
  );
}
