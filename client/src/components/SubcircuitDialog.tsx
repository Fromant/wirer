import { useState } from 'react';

interface SubcircuitDialogProps {
  onConfirm: (name: string) => void;
  onCancel: () => void;
}

export function SubcircuitDialog({ onConfirm, onCancel }: SubcircuitDialogProps) {
  const [name, setName] = useState('Subcircuit');

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 1000,
      }}
      onClick={onCancel}
    >
      <div
        style={{
          background: '#16213e', border: '1px solid #0f3460', borderRadius: 8,
          padding: 24, minWidth: 320,
        }}
        onClick={e => e.stopPropagation()}
      >
        <h2 style={{ margin: '0 0 16px', fontSize: 16, color: '#f6ad55' }}>
          Group into Subcircuit
        </h2>
        <label style={{ display: 'block', marginBottom: 8, fontSize: 12, color: '#a0aec0' }}>
          Name
        </label>
        <input
          autoFocus
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') onConfirm(name); }}
          style={{
            width: '100%', padding: '8px 12px', fontSize: 14,
            background: '#0f3460', color: '#e2e8f0', border: '1px solid #533483',
            borderRadius: 4, outline: 'none', boxSizing: 'border-box',
          }}
        />
        <div style={{ marginTop: 16, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button
            onClick={onCancel}
            style={{
              padding: '6px 16px', background: '#0f3460', color: '#e2e8f0',
              border: '1px solid #0f3460', borderRadius: 4, cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            onClick={() => onConfirm(name)}
            style={{
              padding: '6px 16px', background: '#533483', color: '#e2e8f0',
              border: '1px solid #f6ad55', borderRadius: 4, cursor: 'pointer',
            }}
          >
            Group
          </button>
        </div>
      </div>
    </div>
  );
}
