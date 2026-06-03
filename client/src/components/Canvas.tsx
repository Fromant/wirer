import { useEffect, useRef, useCallback } from 'react';
import { Application, Container, Graphics, Text } from 'pixi.js';
import { useCircuitStore } from '../store/useCircuitStore';
import {
  NODE_WIDTH,
  NODE_HEIGHT,
  PORT_RADIUS,
  GRID_SIZE,
  snapToGrid,
  distanceToSegment,
  getNodePorts,
  getPortPosition,
  getWireControlPoints,
} from '../utils/geometry';
import { NodeConfig, NodeType } from '@core/types';

// --- Constants ---
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 5;
const ZOOM_STEP = 1.1;
const CHUNK_CELLS = 64;
const CHUNK_PX = CHUNK_CELLS * GRID_SIZE; // 2560px
const COLORS = {
  grid: 0x4a7db5,
  gridChunk: 0x6ba3e0,
  nodeBg: 0x0f3460,
  nodeBorder: 0x533483,
  nodeSelected: 0xf6ad55,
  wireOff: 0x4a5568,
  wireOn: 0x48bb78,
  wireSelected: 0xf6ad55,
  wireTemp: 0x63b3ed,
  portInput: 0x63b3ed,
  portOutput: 0xf6ad55,
  portHover: 0xffffff,
};

// --- Types ---
interface PortDisplay {
  gfx: Graphics;
  label?: Text;
}

interface NodeDisplay {
  container: Container;
  bg: Graphics;
  label: Text;
  ports: Map<string, PortDisplay>;
  nodeId: string;
  toggleBtn?: Graphics;
}

interface DragState {
  worldStartX: number;
  worldStartY: number;
  originals: Map<string, { x: number; y: number }>;
}

interface PanState {
  startX: number;
  startY: number;
  vpStartX: number;
  vpStartY: number;
}

// --- Helpers ---
function screenToWorld(sx: number, sy: number, vp: { x: number; y: number; zoom: number }) {
  return { x: (sx - vp.x) / vp.zoom, y: (sy - vp.y) / vp.zoom };
}

// --- Port geometry relative to node origin ---
function getLocalPortPos(port: { index: number; total: number; direction: 'input' | 'output' }) {
  const spacing = NODE_HEIGHT / (port.total + 1);
  return {
    x: port.direction === 'input' ? 0 : NODE_WIDTH,
    y: spacing * (port.index + 1),
  };
}

// --- Canvas component ---
export function Canvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);

  // PIXI layer refs
  const mainRef = useRef<Container>(new Container());
  const gridGfx = useRef<Graphics>(new Graphics());
  const wireGfx = useRef<Graphics>(new Graphics());
  const selRectGfx = useRef<Graphics>(new Graphics());
  const tempGfx = useRef<Graphics>(new Graphics());
  const nodeLayer = useRef<Container>(new Container());

  // Persistent node displays
  const nodeDisplays = useRef<Map<string, NodeDisplay>>(new Map());

  // Interaction state
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<PanState | null>(null);
  const tempWireEnd = useRef<{ x: number; y: number } | null>(null);
  const hoveredPort = useRef<{ nodeId: string; portId: string } | null>(null);
  const selRectStart = useRef<{ x: number; y: number } | null>(null);
  const selRectEndRef = useRef<{ x: number; y: number } | null>(null);
  const didDrag = useRef(false);
  const needsFullRedraw = useRef(true);

  // -------------------------------------------------------
  //  Helper: hit test (world coords)
  // -------------------------------------------------------
  const hitTest = useCallback((wx: number, wy: number) => {
    const state = useCircuitStore.getState();
    // Check toggle button on INPUT nodes first (overlaps port area otherwise)
    for (const node of state.nodes) {
      if (node.type === NodeType.INPUT) {
        const nx = node.x ?? 0;
        const ny = node.y ?? 0;
        const tx = nx - 14;
        const ty = ny + NODE_HEIGHT / 2;
        const dx = wx - tx;
        const dy = wy - ty;
        if (dx * dx + dy * dy <= 10 * 10) {
          return { type: 'toggle' as const, nodeId: node.id };
        }
      }
    }
    for (const node of state.nodes) {
      const ports = getNodePorts(node.type, node.subCircuitId, state.subCircuits);
      for (const port of ports) {
        const pp = getPortPosition(node, port);
        const dx = wx - pp.x;
        const dy = wy - pp.y;
        if (dx * dx + dy * dy <= (PORT_RADIUS + 4) * (PORT_RADIUS + 4)) {
          return { type: 'port' as const, nodeId: node.id, portId: port.id };
        }
      }
    }
    for (const node of state.nodes) {
      const nx = node.x ?? 0;
      const ny = node.y ?? 0;
      if (wx >= nx && wx <= nx + NODE_WIDTH && wy >= ny && wy <= ny + NODE_HEIGHT) {
        return { type: 'node' as const, nodeId: node.id };
      }
    }
    // Check wire hit (last — node/port hit takes priority)
    const WIRE_HIT_THRESHOLD = 6;
    for (const wire of state.wires) {
      const srcNode = state.nodes.find(n => n.id === wire.sourceNodeId);
      const tgtNode = state.nodes.find(n => n.id === wire.targetNodeId);
      if (!srcNode || !tgtNode) continue;

      const srcDisp = nodeDisplays.current.get(srcNode.id);
      const tgtDisp = nodeDisplays.current.get(tgtNode.id);
      const srcPos = srcDisp
        ? { x: srcDisp.container.position.x, y: srcDisp.container.position.y }
        : { x: srcNode.x ?? 0, y: srcNode.y ?? 0 };
      const tgtPos = tgtDisp
        ? { x: tgtDisp.container.position.x, y: tgtDisp.container.position.y }
        : { x: tgtNode.x ?? 0, y: tgtNode.y ?? 0 };

      const srcPorts = getNodePorts(srcNode.type, srcNode.subCircuitId, state.subCircuits);
      const tgtPorts = getNodePorts(tgtNode.type, tgtNode.subCircuitId, state.subCircuits);
      const srcPortDef = srcPorts.find(p => p.id === wire.sourcePortId);
      const tgtPortDef = tgtPorts.find(p => p.id === wire.targetPortId);
      if (!srcPortDef || !tgtPortDef) continue;

      const p1 = getPortPosition({ ...srcNode, x: srcPos.x, y: srcPos.y }, srcPortDef);
      const p2 = getPortPosition({ ...tgtNode, x: tgtPos.x, y: tgtPos.y }, tgtPortDef);

      if (distanceToSegment(wx, wy, p1.x, p1.y, p2.x, p2.y) < WIRE_HIT_THRESHOLD) {
        return { type: 'wire' as const, wireId: wire.id };
      }
    }
    return null;
  }, []);

  // -------------------------------------------------------
  //  Persist node displays — only diff from store
  // -------------------------------------------------------
  const syncNodeDisplays = useCallback(() => {
    const state = useCircuitStore.getState();
    const { nodes, portValues, selectedIds } = state;
    const displays = nodeDisplays.current;
    const layer = nodeLayer.current;
    const selectedSet = new Set(selectedIds);

    // Remove displays for deleted nodes
    for (const [id, disp] of displays) {
      if (!nodes.find(n => n.id === id)) {
        layer.removeChild(disp.container);
        disp.container.destroy({ children: true });
        displays.delete(id);
      }
    }

    for (const node of nodes) {
      let disp = displays.get(node.id);
      const ports = getNodePorts(node.type, node.subCircuitId, state.subCircuits);

      if (!disp) {
        // --- Create persistent display ---
        disp = { container: new Container(), bg: new Graphics(), label: new Text({ text: '' }), ports: new Map(), nodeId: node.id };
        displays.set(node.id, disp);
        layer.addChild(disp.container);

        // Background
        disp.container.addChild(disp.bg);

        // Label
        disp.label.anchor.set(0.5, 0.5);
        disp.container.addChild(disp.label);

        // Ports
        for (const port of ports) {
          const pd: PortDisplay = { gfx: new Graphics() };
          const lp = getLocalPortPos(port);
          pd.gfx.position.set(lp.x, lp.y);
          disp.container.addChild(pd.gfx);

          if (ports.length > 2) {
            const pt = new Text({
              text: port.label,
              style: { fontSize: 8, fill: '#a0aec0', fontFamily: 'monospace' },
            });
            if (port.direction === 'input') {
              pt.anchor.set(0, 0.5);
              pt.position.set(PORT_RADIUS + 3, 0);
            } else {
              pt.anchor.set(1, 0.5);
              pt.position.set(-PORT_RADIUS - 3, 0);
            }
            pd.gfx.addChild(pt);
            pd.label = pt;
          }
          disp.ports.set(port.id, pd);
        }
      }

      // --- Update position ---
      disp.container.position.set(node.x ?? 0, node.y ?? 0);

      // --- Update background ---
      const isSelected = selectedSet.has(node.id);
      const bg = disp.bg;
      bg.clear();
      bg.roundRect(0, 0, NODE_WIDTH, NODE_HEIGHT, 6);
      bg.fill({ color: COLORS.nodeBg, alpha: 0.9 });
      bg.stroke({ width: isSelected ? 2 : 1, color: isSelected ? COLORS.nodeSelected : COLORS.nodeBorder });

      // --- Update label ---
      disp.label.text = node.label ?? node.type;
      disp.label.position.set(NODE_WIDTH / 2, NODE_HEIGHT / 2 - 4);

      // --- Update ports ---
      for (const port of ports) {
        const pd = disp.ports.get(port.id);
        if (!pd) continue;
        const valKey = `${node.id}:${port.id}`;
        const val = portValues[valKey];
        const isHov = hoveredPort.current?.nodeId === node.id && hoveredPort.current?.portId === port.id;

        const g = pd.gfx;
        g.clear();
        const color = isHov ? COLORS.portHover : (port.direction === 'input' ? COLORS.portInput : COLORS.portOutput);
        g.circle(0, 0, PORT_RADIUS);
        g.fill({ color, alpha: isHov ? 1 : 0.8 });
        g.stroke({ width: 1, color: 0xffffff, alpha: 0.3 });
      }

      // --- Toggle button for INPUT nodes ---
      if (node.type === NodeType.INPUT) {
        if (!disp.toggleBtn) {
          disp.toggleBtn = new Graphics();
          disp.container.addChild(disp.toggleBtn);
        }
        const toggleValue = portValues[`input:${node.id}`] ?? false;
        const tg = disp.toggleBtn;
        tg.clear();
        tg.circle(-14, NODE_HEIGHT / 2, 8);
        tg.fill({ color: toggleValue ? 0x48bb78 : 0x4a5568 });
        tg.stroke({ width: 1, color: 0xffffff, alpha: 0.3 });
      } else if (disp.toggleBtn) {
        disp.container.removeChild(disp.toggleBtn);
        disp.toggleBtn.destroy();
        disp.toggleBtn = undefined;
      }
    }
  }, []);

  // -------------------------------------------------------
  //  Draw wires (redraw every time — cheap relative to nodes)
  // -------------------------------------------------------
  const drawWires = useCallback(() => {
    const state = useCircuitStore.getState();
    const { nodes, wires, portValues, selectedIds } = state;
    const g = wireGfx.current;
    g.clear();
    const selectedSet = new Set(selectedIds);

    for (const wire of wires) {
      const srcNode = nodes.find(n => n.id === wire.sourceNodeId);
      const tgtNode = nodes.find(n => n.id === wire.targetNodeId);
      if (!srcNode || !tgtNode) continue;

      const srcPorts = getNodePorts(srcNode.type, srcNode.subCircuitId, state.subCircuits);
      const tgtPorts = getNodePorts(tgtNode.type, tgtNode.subCircuitId, state.subCircuits);
      const srcPort = srcPorts.find(p => p.id === wire.sourcePortId);
      const tgtPort = tgtPorts.find(p => p.id === wire.targetPortId);
      if (!srcPort || !tgtPort) continue;

      // Use display positions (up-to-date during drag) instead of store positions
      const srcDisp = nodeDisplays.current.get(srcNode.id);
      const tgtDisp = nodeDisplays.current.get(tgtNode.id);
      const srcPos = srcDisp
        ? { x: srcDisp.container.position.x, y: srcDisp.container.position.y }
        : { x: srcNode.x ?? 0, y: srcNode.y ?? 0 };
      const tgtPos = tgtDisp
        ? { x: tgtDisp.container.position.x, y: tgtDisp.container.position.y }
        : { x: tgtNode.x ?? 0, y: tgtNode.y ?? 0 };

      const p1 = getPortPosition({ ...srcNode, x: srcPos.x, y: srcPos.y }, srcPort);
      const p2 = getPortPosition({ ...tgtNode, x: tgtPos.x, y: tgtPos.y }, tgtPort);
      const [cp1, cp2] = getWireControlPoints(p1.x, p1.y, p2.x, p2.y);

      const valKey = `${wire.sourceNodeId}:${wire.sourcePortId}`;
      const val = portValues[valKey];
      const isSelected = selectedSet.has(wire.id);
      const color = isSelected ? COLORS.wireSelected : (val ? COLORS.wireOn : COLORS.wireOff);

      g.moveTo(p1.x, p1.y);
      g.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, p2.x, p2.y);
      g.stroke({ width: isSelected ? 4 : (val ? 3 : 2), color, alpha: isSelected ? 1 : (val ? 1 : 0.6) });
    }
  }, []);

  // -------------------------------------------------------
  //  Temp wire
  // -------------------------------------------------------
  const drawTempWire = useCallback(() => {
    const state = useCircuitStore.getState();
    const { nodes, wireInProgress } = state;
    const g = tempGfx.current;
    g.clear();

    if (!wireInProgress || !tempWireEnd.current) return;

    const srcNode = nodes.find(n => n.id === wireInProgress.sourceNodeId);
    if (!srcNode) return;

    const ports = getNodePorts(srcNode.type, srcNode.subCircuitId, state.subCircuits);
    const srcPort = ports.find(p => p.id === wireInProgress.sourcePortId);
    if (!srcPort) return;

    const p1 = getPortPosition(srcNode, srcPort);
    const target = tempWireEnd.current;
    const [cp1, cp2] = getWireControlPoints(p1.x, p1.y, target.x, target.y);
    g.moveTo(p1.x, p1.y);
    g.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, target.x, target.y);
    g.stroke({ width: 2, color: COLORS.wireTemp, alpha: 0.7 });
    g.circle(target.x, target.y, 4);
    g.fill({ color: COLORS.wireTemp, alpha: 0.7 });
  }, []);

  // -------------------------------------------------------
  //  Grid
  // -------------------------------------------------------
  const drawGrid = useCallback(() => {
    const state = useCircuitStore.getState();
    const { viewport } = state;
    const app = appRef.current;
    if (!app) return;

    const g = gridGfx.current;
    g.clear();

    const sw = app.screen.width;
    const sh = app.screen.height;
    const { x: vx, y: vy, zoom } = viewport;

    const left = -vx / zoom;
    const top = -vy / zoom;
    const right = (sw - vx) / zoom;
    const bottom = (sh - vy) / zoom;

    // Regular grid lines
    const sx = Math.floor(left / GRID_SIZE) * GRID_SIZE;
    const sy = Math.floor(top / GRID_SIZE) * GRID_SIZE;
    for (let x = sx; x <= right; x += GRID_SIZE) {
      g.moveTo(x, top).lineTo(x, bottom);
    }
    for (let y = sy; y <= bottom; y += GRID_SIZE) {
      g.moveTo(left, y).lineTo(right, y);
    }
    g.stroke({ width: Math.max(0.5, 1 / zoom), color: COLORS.grid, alpha: 0.4 });

    // Chunk borders (every CHUNK_CELLS grid cells)
    const csx = Math.floor(left / CHUNK_PX) * CHUNK_PX;
    const csy = Math.floor(top / CHUNK_PX) * CHUNK_PX;
    for (let x = csx; x <= right; x += CHUNK_PX) {
      g.moveTo(x, top).lineTo(x, bottom);
    }
    for (let y = csy; y <= bottom; y += CHUNK_PX) {
      g.moveTo(left, y).lineTo(right, y);
    }
    g.stroke({ width: Math.max(1.5, 3 / zoom), color: COLORS.gridChunk, alpha: 0.6 });
  }, []);

  // -------------------------------------------------------
  //  Selection rectangle visual
  // -------------------------------------------------------
  const drawSelRect = useCallback(() => {
    const g = selRectGfx.current;
    g.clear();
    if (!selRectStart.current || !didDrag.current) return;
    const state = useCircuitStore.getState();
    const { viewport } = state;
    const app = appRef.current;
    if (!app) return;

    // Get current world pos from pointer — compute from viewport center + offset
    // Instead, we store endWorld in a ref set during pointermove
    const start = selRectStart.current;
    const end = selRectEndRef.current;
    if (!end) return;

    const sx = Math.min(start.x, end.x);
    const sy = Math.min(start.y, end.y);
    const ex = Math.max(start.x, end.x);
    const ey = Math.max(start.y, end.y);

    const zoom = viewport.zoom;
    g.clear();
    g.rect(sx, sy, ex - sx, ey - sy);
    g.fill({ color: 0x63b3ed, alpha: 0.1 });
    g.stroke({ width: Math.max(0.5, 1 / zoom), color: 0x63b3ed, alpha: 0.5 });
  }, []);

  // -------------------------------------------------------
  //  Full sync (called when store changes meaningfully)
  // -------------------------------------------------------
  const sync = useCallback(() => {
    const state = useCircuitStore.getState();
    const { viewport } = state;

    mainRef.current.position.set(viewport.x, viewport.y);
    mainRef.current.scale.set(viewport.zoom);

    drawGrid();
    syncNodeDisplays();
    drawWires();
    drawTempWire();
  }, [drawGrid, syncNodeDisplays, drawWires, drawTempWire]);

  // -------------------------------------------------------
  //  Efficient viewport-only update
  // -------------------------------------------------------
  const updateViewport = useCallback(() => {
    const state = useCircuitStore.getState();
    const { viewport } = state;
    mainRef.current.position.set(viewport.x, viewport.y);
    mainRef.current.scale.set(viewport.zoom);
    drawGrid();
    drawTempWire();
  }, [drawGrid, drawTempWire]);

  // -------------------------------------------------------
  //  Init PIXI
  // -------------------------------------------------------
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let destroyed = false;

    const initApp = async () => {
      const app = new Application();
      await app.init({
        width: container.clientWidth,
        height: container.clientHeight,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      });

      if (destroyed) { app.destroy(true); return; }

      app.canvas.style.width = '100%';
      app.canvas.style.height = '100%';
      container.appendChild(app.canvas);
      appRef.current = app;

      // Build scene graph
      mainRef.current.removeFromParent();
      app.stage.addChild(mainRef.current);

      mainRef.current.addChild(gridGfx.current);
      mainRef.current.addChild(wireGfx.current);
      mainRef.current.addChild(selRectGfx.current);
      mainRef.current.addChild(nodeLayer.current);
      mainRef.current.addChild(tempGfx.current);

      // Init viewport from store
      const vp = useCircuitStore.getState().viewport;
      mainRef.current.position.set(vp.x, vp.y);
      mainRef.current.scale.set(vp.zoom);

      // ----- Events -----

      // Wheel zoom
      container.addEventListener('wheel', (e) => {
        e.preventDefault();
        const state = useCircuitStore.getState();
        const vp = state.viewport;
        const rect = container.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
        const newZoom = Math.min(Math.max(vp.zoom * factor, MIN_ZOOM), MAX_ZOOM);

        const wx = (mx - vp.x) / vp.zoom;
        const wy = (my - vp.y) / vp.zoom;

        state.setViewport({ x: mx - wx * newZoom, y: my - wy * newZoom, zoom: newZoom });
        updateViewport();
      }, { passive: false });

      // Pan (middle mouse)
      container.addEventListener('mousedown', (e) => {
        if (e.button === 1) {
          e.preventDefault();
          const vp = useCircuitStore.getState().viewport;
          panRef.current = { startX: e.clientX, startY: e.clientY, vpStartX: vp.x, vpStartY: vp.y };
        }
      });

      window.addEventListener('mousemove', (e) => {
        if (panRef.current) {
          const dx = e.clientX - panRef.current.startX;
          const dy = e.clientY - panRef.current.startY;
          const state = useCircuitStore.getState();
          state.setViewport({
            x: panRef.current.vpStartX + dx,
            y: panRef.current.vpStartY + dy,
            zoom: state.viewport.zoom,
          });
          updateViewport();
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (e.button === 1) panRef.current = null;
      });

      // --- Pointer events (PIXI) ---
      app.stage.eventMode = 'static';
      app.stage.hitArea = app.screen;

      app.stage.on('pointerdown', (e) => {
        const state = useCircuitStore.getState();
        const world = screenToWorld(e.global.x, e.global.y, state.viewport);
        didDrag.current = false;
        const hit = hitTest(world.x, world.y);

        // Toggle on INPUT nodes
        if (hit?.type === 'toggle') {
          state.toggleInputValue(hit.nodeId);
          state.step();
          return;
        }

        if (hit?.type === 'port') {
          const node = state.nodes.find(n => n.id === hit.nodeId);
          if (!node) return;
          const ports = getNodePorts(node.type, node.subCircuitId, state.subCircuits);
          const port = ports.find(p => p.id === hit.portId);
          if (!port) return;

          // Any output port → start wire
          if (port.direction === 'output') {
            state.setWireInProgress({ sourceNodeId: hit.nodeId, sourcePortId: hit.portId });
            tempWireEnd.current = { x: world.x, y: world.y };
            drawTempWire();
            return;
          }
          // Input port + wire in progress → completed on pointerup
          return;
        }

        if (hit?.type === 'node') {
          if (!e.shiftKey) {
            state.setSelectedIds([hit.nodeId]);
          } else {
            const s = new Set(state.selectedIds);
            s.has(hit.nodeId) ? s.delete(hit.nodeId) : s.add(hit.nodeId);
            state.setSelectedIds(Array.from(s));
          }
          const originals = new Map<string, { x: number; y: number }>();
          for (const id of useCircuitStore.getState().selectedIds) {
            const n = state.nodes.find(nd => nd.id === id);
            if (n) originals.set(id, { x: n.x ?? 0, y: n.y ?? 0 });
          }
          dragRef.current = { worldStartX: world.x, worldStartY: world.y, originals };
          return;
        }

        if (hit?.type === 'wire') {
          if (!e.shiftKey) {
            state.setSelectedIds([hit.wireId]);
          } else {
            const s = new Set(state.selectedIds);
            s.has(hit.wireId) ? s.delete(hit.wireId) : s.add(hit.wireId);
            state.setSelectedIds(Array.from(s));
          }
          return;
        }

        if (!e.shiftKey) state.setSelectedIds([]);
        selRectStart.current = { x: world.x, y: world.y };
      });

      app.stage.on('pointermove', (e) => {
        const state = useCircuitStore.getState();
        const world = screenToWorld(e.global.x, e.global.y, state.viewport);

        // Cursor / hover
        const hit = hitTest(world.x, world.y);
        if (hit?.type === 'port') {
          const prev = hoveredPort.current;
          hoveredPort.current = { nodeId: hit.nodeId, portId: hit.portId };
          if (!prev || prev.nodeId !== hit.nodeId || prev.portId !== hit.portId) {
            syncNodeDisplays();
          }
          app.canvas.style.cursor = 'crosshair';
        } else if (hit?.type === 'node') {
          if (hoveredPort.current) { hoveredPort.current = null; syncNodeDisplays(); }
          app.canvas.style.cursor = 'grab';
        } else {
          if (hoveredPort.current) { hoveredPort.current = null; syncNodeDisplays(); }
          app.canvas.style.cursor = 'default';
        }

        // Temp wire
        if (state.wireInProgress) {
          didDrag.current = true;
          tempWireEnd.current = { x: world.x, y: world.y };
          drawTempWire();
          return;
        }

        // Drag — move containers directly with snap, batch store update on mouseup
        if (dragRef.current) {
          didDrag.current = true;
          const dx = world.x - dragRef.current.worldStartX;
          const dy = world.y - dragRef.current.worldStartY;
          for (const [id, orig] of dragRef.current.originals) {
            const disp = nodeDisplays.current.get(id);
            if (disp) {
              const cx = snapToGrid(orig.x + 60 + dx);
              const cy = snapToGrid(orig.y + 30 + dy);
              disp.container.position.set(cx - 60, cy - 30);
            }
          }
          drawWires();
          drawTempWire();
          return;
        }

        if (selRectStart.current) {
          didDrag.current = true;
          selRectEndRef.current = { x: world.x, y: world.y };
          drawSelRect();
        }
      });

      app.stage.on('pointerup', (e) => {
        const state = useCircuitStore.getState();

        // --- Wire completion ---
        const wip = state.wireInProgress;
        if (wip) {
          const didDrag_ = didDrag.current;
          const world = screenToWorld(e.global.x, e.global.y, state.viewport);
          const hit = hitTest(world.x, world.y);

          if (didDrag_ && hit?.type === 'port') {
            const targetNode = state.nodes.find(n => n.id === hit.nodeId);
            if (targetNode) {
              const tgtPorts = getNodePorts(targetNode.type, targetNode.subCircuitId, state.subCircuits);
              const tgtPort = tgtPorts.find(p => p.id === hit.portId);
              if (tgtPort?.direction === 'input' && hit.nodeId !== wip.sourceNodeId) {
                state.addWire(wip.sourceNodeId, wip.sourcePortId, hit.nodeId, hit.portId);
                sync();
              }
            }
          } else if (!didDrag_) {
            const srcNode = state.nodes.find(n => n.id === wip.sourceNodeId);
            if (srcNode?.type === NodeType.INPUT) {
              state.toggleInputValue(srcNode.id);
              state.step();
            }
          }

          state.setWireInProgress(null);
          tempWireEnd.current = null;
          drawTempWire();
          return;
        }

        // Drag end — flush positions to store
        if (dragRef.current) {
          for (const [id, orig] of dragRef.current.originals) {
            const disp = nodeDisplays.current.get(id);
            if (disp) {
              const cx = disp.container.position.x + NODE_WIDTH / 2;
              const cy = disp.container.position.y + NODE_HEIGHT / 2;
              state.updateNodePosition(id, cx, cy);
            }
          }
          dragRef.current = null;
          return;
        }

        const world = screenToWorld(e.global.x, e.global.y, state.viewport);

        // Selection rect (snapped to grid + includes wires)
        if (selRectStart.current && didDrag.current) {
          const sx = Math.min(selRectStart.current.x, world.x);
          const sy = Math.min(selRectStart.current.y, world.y);
          const ex = Math.max(selRectStart.current.x, world.x);
          const ey = Math.max(selRectStart.current.y, world.y);
          const snapped = {
            sx: Math.floor(sx / GRID_SIZE) * GRID_SIZE,
            sy: Math.floor(sy / GRID_SIZE) * GRID_SIZE,
            ex: Math.ceil(ex / GRID_SIZE) * GRID_SIZE,
            ey: Math.ceil(ey / GRID_SIZE) * GRID_SIZE,
          };
          const selNodes = state.nodes.filter(n => {
            const nx = n.x ?? 0, ny = n.y ?? 0;
            return nx + NODE_WIDTH > snapped.sx && nx < snapped.ex
                && ny + NODE_HEIGHT > snapped.sy && ny < snapped.ey;
          });
          const selWires = state.wires.filter(w => {
            const srcNode = state.nodes.find(n => n.id === w.sourceNodeId);
            const tgtNode = state.nodes.find(n => n.id === w.targetNodeId);
            if (!srcNode || !tgtNode) return false;
            const srcDisp = nodeDisplays.current.get(srcNode.id);
            const tgtDisp = nodeDisplays.current.get(tgtNode.id);
            const srcPos = srcDisp ? { x: srcDisp.container.position.x, y: srcDisp.container.position.y } : { x: srcNode.x ?? 0, y: srcNode.y ?? 0 };
            const tgtPos = tgtDisp ? { x: tgtDisp.container.position.x, y: tgtDisp.container.position.y } : { x: tgtNode.x ?? 0, y: tgtNode.y ?? 0 };
            const srcPorts = getNodePorts(srcNode.type, srcNode.subCircuitId, state.subCircuits);
            const tgtPorts = getNodePorts(tgtNode.type, tgtNode.subCircuitId, state.subCircuits);
            const sp = srcPorts.find(p => p.id === w.sourcePortId);
            const tp = tgtPorts.find(p => p.id === w.targetPortId);
            if (!sp || !tp) return false;
            const p1 = getPortPosition({ ...srcNode, x: srcPos.x, y: srcPos.y }, sp);
            const p2 = getPortPosition({ ...tgtNode, x: tgtPos.x, y: tgtPos.y }, tp);
            const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
            return mx > snapped.sx && mx < snapped.ex && my > snapped.sy && my < snapped.ey;
          });
          state.setSelectedIds([...selNodes.map(n => n.id), ...selWires.map(w => w.id)]);
          syncNodeDisplays();
        }
        selRectStart.current = null;
        selRectEndRef.current = null;
        selRectGfx.current.clear();
      });

      app.stage.on('pointerupoutside', () => {
        if (dragRef.current) {
          for (const [id, orig] of dragRef.current.originals) {
            const disp = nodeDisplays.current.get(id);
            if (disp) disp.container.position.set(orig.x, orig.y);
          }
          dragRef.current = null;
        }
        selRectStart.current = null;
        selRectEndRef.current = null;
        selRectGfx.current.clear();
        const state = useCircuitStore.getState();
        if (state.wireInProgress) {
          state.setWireInProgress(null);
          tempWireEnd.current = null;
          drawTempWire();
        }
      });

      // Keyboard
      const onKeyDown = (e: KeyboardEvent) => {
        if ((e.key === 'Delete' || e.key === 'Backspace') && document.activeElement?.tagName !== 'INPUT') {
          const state = useCircuitStore.getState();
          if (state.selectedIds.length > 0) {
            state.removeSelected();
            sync();
          }
        }
      };
      window.addEventListener('keydown', onKeyDown);

      // Resize
      const ro = new ResizeObserver(() => {
        app.renderer.resize(container.clientWidth, container.clientHeight);
        app.stage.hitArea = app.screen;
        sync();
      });
      ro.observe(container);

      // Store subscribe — keep displays in sync with data
      const unsub = useCircuitStore.subscribe((state, prev) => {
        const nodesChanged = state.nodes !== prev.nodes;
        const wiresChanged = state.wires !== prev.wires;
        const pvChanged = state.portValues !== prev.portValues;
        const selChanged = state.selectedIds !== prev.selectedIds;

        if (nodesChanged || pvChanged || selChanged) syncNodeDisplays();
        if (nodesChanged || wiresChanged || pvChanged || selChanged) drawWires();
      });

      // Initial draw
      sync();

      return () => {
        ro.disconnect();
        window.removeEventListener('keydown', onKeyDown);
        unsub();
        app.destroy(true);
        appRef.current = null;
      };
    };

    const cleanupP = initApp();
    return () => { destroyed = true; cleanupP.then(cl => cl?.()); };
  }, [hitTest, sync, syncNodeDisplays, drawWires, drawTempWire, drawGrid, updateViewport]);

  return <div ref={containerRef} className="canvas-container" />;
}
