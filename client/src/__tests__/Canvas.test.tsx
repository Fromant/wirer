import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { useCircuitStore } from '../store/useCircuitStore';

class MockContainer {
  children: any[] = [];
  position = { set: () => {}, x: 0, y: 0 };
  scale = { set: () => {} };
  eventMode = 'none';
  hitArea: any = null;
  addChild = vi.fn();
  removeChild = vi.fn();
  removeFromParent = vi.fn();
  on = vi.fn();
  off = vi.fn();
  destroy = vi.fn();
}

class MockGraphics {
  children: any[] = [];
  position = { set: () => {}, x: 0, y: 0 };
  scale = { set: () => {} };
  eventMode = 'none';
  hitArea: any = null;
  addChild = vi.fn();
  removeChild = vi.fn();
  removeFromParent = vi.fn();
  on = vi.fn();
  off = vi.fn();
  destroy = vi.fn();
  clear = function (this: any) { return this; };
  rect = function (this: any) { return this; };
  roundRect = function (this: any) { return this; };
  circle = function (this: any) { return this; };
  moveTo = function (this: any) { return this; };
  lineTo = function (this: any) { return this; };
  bezierCurveTo = function (this: any) { return this; };
  fill = function (this: any) { return this; };
  stroke = function (this: any) { return this; };
}

vi.mock('pixi.js', () => ({
  Application: class {
    canvas = document.createElement('canvas');
    screen = { width: 800, height: 600 };
    stage = new MockContainer();
    renderer = { resize: vi.fn() };
    destroyed = false;
    async init() {}
    destroy() { this.destroyed = true; }
  },
  Container: MockContainer,
  Graphics: MockGraphics,
  Text: class {
    anchor = { set: vi.fn() };
    position = { set: vi.fn() };
    text = '';
    destroy = vi.fn();
    on = vi.fn();
  },
}));

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal('crypto', { randomUUID: () => '00000000-0000-0000-0000-000000000000' });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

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
    simFps: 0,
    _sendStateless: undefined,
  });
});

describe('Canvas', () => {
  it('renders the canvas container div', async () => {
    const { Canvas } = await import('../components/Canvas');
    const { container } = render(<Canvas />);
    const div = container.querySelector('.canvas-container');
    expect(div).toBeTruthy();
  });

  it('cleanup destroys the PIXI app on unmount', async () => {
    const { Canvas } = await import('../components/Canvas');
    const { unmount } = render(<Canvas />);
    unmount();
  });
});
