import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useCircuitStore } from '../store/useCircuitStore';
import { NodeType } from '@core/types';

beforeEach(() => {
  useCircuitStore.setState({
    nodes: [],
    wires: [],
    subCircuits: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    selectedIds: [],
    portValues: {},
    wireInProgress: null,
    isRunning: false,
    _sendStateless: undefined,
    _yjsNodesMap: undefined,
    _yjsWiresMap: undefined,
    _yjsSubCircuitsMap: undefined,
    _yjsPortValuesMap: undefined,
  });
});

describe('Toolbar', () => {
  it('renders all gate buttons', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    render(<Toolbar />);
    expect(screen.getByText('In')).toBeTruthy();
    expect(screen.getByText('Out')).toBeTruthy();
    expect(screen.getByText('AND')).toBeTruthy();
    expect(screen.getByText('OR')).toBeTruthy();
    expect(screen.getByText('XOR')).toBeTruthy();
    expect(screen.getByText('NOT')).toBeTruthy();
  });

  it('renders simulation buttons', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    render(<Toolbar />);
    expect(screen.getByText('Step')).toBeTruthy();
    expect(screen.getByText('Run')).toBeTruthy();
    expect(screen.getByText('Del')).toBeTruthy();
  });

  it('calls addNode with correct type when gate button clicked', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    const addNodeSpy = vi.spyOn(useCircuitStore.getState(), 'addNode');
    render(<Toolbar />);
    fireEvent.click(screen.getByText('AND'));
    expect(addNodeSpy).toHaveBeenCalledWith(NodeType.AND, expect.any(Number), expect.any(Number));
    addNodeSpy.mockRestore();
  });

  it('calls step when Step button clicked', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    const stepSpy = vi.spyOn(useCircuitStore.getState(), 'step');
    render(<Toolbar />);
    fireEvent.click(screen.getByText('Step'));
    expect(stepSpy).toHaveBeenCalledOnce();
    stepSpy.mockRestore();
  });

  it('calls toggleRun when Run/Stop button clicked', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    const toggleRunSpy = vi.spyOn(useCircuitStore.getState(), 'toggleRun');
    render(<Toolbar />);
    fireEvent.click(screen.getByText('Run'));
    expect(toggleRunSpy).toHaveBeenCalledOnce();
    toggleRunSpy.mockRestore();
  });

  it('shows Stop when simulation is running', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    useCircuitStore.setState({ isRunning: true });
    render(<Toolbar />);
    expect(screen.getByText('Stop')).toBeTruthy();
  });

  it('Del button is disabled when nothing selected', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    render(<Toolbar />);
    const delBtn = screen.getByText('Del') as HTMLButtonElement;
    expect(delBtn.disabled).toBe(true);
  });

  it('Del button is enabled when items selected', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    useCircuitStore.setState({ selectedIds: ['n1'] });
    render(<Toolbar />);
    const delBtn = screen.getByText('Del') as HTMLButtonElement;
    expect(delBtn.disabled).toBe(false);
  });

  it('calls removeSelected when Del button clicked', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    useCircuitStore.setState({ selectedIds: ['n1'] });
    const removeSpy = vi.spyOn(useCircuitStore.getState(), 'removeSelected');
    render(<Toolbar />);
    fireEvent.click(screen.getByText('Del'));
    expect(removeSpy).toHaveBeenCalledOnce();
    removeSpy.mockRestore();
  });

  it('renders Group button', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    render(<Toolbar />);
    expect(screen.getByText('Group')).toBeTruthy();
  });

  it('Group button disabled with fewer than 2 selected', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    useCircuitStore.setState({ selectedIds: ['n1'] });
    render(<Toolbar />);
    const btn = screen.getByText('Group') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });

  it('Group button enabled with 2+ selected', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    useCircuitStore.setState({ selectedIds: ['n1', 'n2'] });
    render(<Toolbar />);
    const btn = screen.getByText('Group') as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
  });

  it('Group button opens SubcircuitDialog, confirm calls groupToSubcircuit', async () => {
    const { Toolbar } = await import('../components/Toolbar');
    useCircuitStore.setState({ selectedIds: ['n1', 'n2'] });
    const groupSpy = vi.spyOn(useCircuitStore.getState(), 'groupToSubcircuit');
    render(<Toolbar />);

    // Click the toolbar Group button
    fireEvent.click(screen.getByTitle('Group selected nodes into a subcircuit'));

    // Dialog should appear with input
    expect(screen.getByDisplayValue('Subcircuit')).toBeTruthy();

    // Click the dialog's Group button
    const dialogOverlay = screen.getByDisplayValue('Subcircuit').closest('div[style*="position: fixed"]');
    const allGroup = dialogOverlay!.querySelectorAll('button');
    const dialogGroupBtn = Array.from(allGroup).find(b => b.textContent === 'Group');
    expect(dialogGroupBtn).toBeTruthy();
    fireEvent.click(dialogGroupBtn!);
    expect(groupSpy).toHaveBeenCalledWith('Subcircuit');
    groupSpy.mockRestore();
  });
});
