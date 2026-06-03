import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { render } from '@testing-library/react';

class MockContainer {
  children: any[] = [];
  position = { set: () => {}, x: 0, y: 0 };
  scale = { set: () => {} };
  eventMode = 'none';
  addChild = () => {};
  removeChild = () => {};
  removeFromParent = () => {};
  on = () => {};
  destroy = () => {};
}

class MockGraphics {
  children: any[] = [];
  position = { set: () => {}, x: 0, y: 0 };
  scale = { set: () => {} };
  eventMode = 'none';
  addChild = () => {};
  removeChild = () => {};
  removeFromParent = () => {};
  on = () => {};
  destroy = () => {};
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

class MockApplication {
  canvas = document.createElement('canvas');
  screen = { width: 800, height: 600 };
  stage = new MockContainer();
  renderer = { resize: () => {} };
  destroyed = false;
  async init() {}
  destroy() { this.destroyed = true; }
}

vi.mock('pixi.js', () => ({
  Application: MockApplication,
  Container: MockContainer,
  Graphics: MockGraphics,
  Text: class {
    anchor = { set: () => {} };
    position = { set: () => {} };
    text = '';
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

describe('Canvas', () => {
  it('renders the canvas container div', async () => {
    const { Canvas } = await import('../components/Canvas');
    const { container } = render(<Canvas />);
    const div = container.querySelector('.canvas-container');
    expect(div).toBeTruthy();
  });
});
