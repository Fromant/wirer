import { useCallback, useState } from 'react';
import { NodeType } from '@core/types';
import { useCircuitStore } from '../store/useCircuitStore';
import { SubcircuitDialog } from './SubcircuitDialog';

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
  const groupToSubcircuit = useCircuitStore(s => s.groupToSubcircuit);
  const simFps = useCircuitStore(s => s.simFps);
  const undo = useCircuitStore(s => s.undo);
  const redo = useCircuitStore(s => s.redo);
  const downloadSchema = useCircuitStore(s => s.downloadSchema);
  const loadSchema = useCircuitStore(s => s.loadSchema);
  const [showGroupDialog, setShowGroupDialog] = useState(false);

  const handleAddNode = useCallback((type: NodeType) => {
    const vp = useCircuitStore.getState().viewport;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const worldX = (cx - vp.x) / vp.zoom;
    const worldY = (cy - vp.y) / vp.zoom;
    addNode(type, worldX, worldY);
  }, [addNode]);

  const handleGroup = useCallback((name: string) => {
    groupToSubcircuit(name);
    setShowGroupDialog(false);
  }, [groupToSubcircuit]);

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

      <span className="label">File</span>
      <button onClick={downloadSchema} title="Download circuit as JSON">
        Save
      </button>
      <button onClick={loadSchema} title="Load circuit from JSON file">
        Load
      </button>

      <div className="separator" />

      <span className="label">Edit</span>
      <button onClick={undo} title="Undo (Ctrl+Z)">Undo</button>
      <button onClick={redo} title="Redo (Ctrl+Y)">Redo</button>
      <button
        onClick={() => setShowGroupDialog(true)}
        disabled={selectedIds.length < 2}
        title="Group selected nodes into a subcircuit"
      >
        Group
      </button>
      <button
        onClick={removeSelected}
        className="danger"
        disabled={selectedIds.length === 0}
        title="Delete selected"
      >
        Del
      </button>

      <div className="separator" />

      <span className="label">Sim</span>
      <button onClick={step} title="Step one tick">
        Step
      </button>
      <button
        onClick={toggleRun}
        className={isRunning ? 'active' : ''}
        title={isRunning ? 'Stop simulation' : 'Run simulation'}
      >
        {isRunning ? 'Stop' : 'Run'}
      </button>
      <span className="fps" title="Simulation steps per second">
        {simFps > 0 ? `${simFps} st/s` : ''}
      </span>

      {showGroupDialog && (
        <SubcircuitDialog
          onConfirm={handleGroup}
          onCancel={() => setShowGroupDialog(false)}
        />
      )}
    </div>
  );
}
