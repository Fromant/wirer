import { useEffect, useRef, useCallback } from 'react';
import { Application, Container, Graphics, Text } from 'pixi.js';
import { useCircuitStore } from '../store/useCircuitStore';
import {
  NODE_WIDTH,
  NODE_HEIGHT,
  PORT_RADIUS,
  getNodePorts,
  getPortPosition,
  getPortsByDirection,
  getWireControlPoints,
  PortInfo,
} from '../utils/geometry';
import { NodeConfig, NodeType } from '@core/types';

const GRID_SIZE = 40;
const COLORS = {
  grid: 0x1e2d50,
  nodeBg: 0x0f3460,
  nodeBorder: 0x533483,
  nodeSelected: 0xf6ad55,
  nodeText: '#e2e8f0',
  wireOff: 0x4a5568,
  wireOn: 0x48bb78,
  wireTemp: 0x63b3ed,
  port: 0x63b3ed,
  portInput: 0x63b3ed,
  portOutput: 0xf6ad55,
  portHover: '#ffffff',
};

interface DragState {
  nodeId: string;
  offsetX: number;
  offsetY: number;
  worldStartX: number;
  worldStartY: number;
}

interface PanState {
  startX: number;
  startY: number;
  viewportStartX: number;
  viewportStartY: number;
}

export function Canvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const mainContainerRef = useRef<Container | null>(null);
  const gridGfxRef = useRef<Graphics | null>(null);
  const wireGfxRef = useRef<Graphics | null>(null);
  const nodeGfxRef = useRef<Graphics | null>(null);
  const tempGfxRef = useRef<Graphics | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<PanState | null>(null);
  const tempWireTargetRef = useRef<{ x: number; y: number } | null>(null);
  const hoveredPortRef = useRef<{ nodeId: string; portId: string } | null>(null);
  const selectionRectRef = useRef<{ x: number; y: number } | null>(null);

  const getNodeWorldPosition = useCallback((node: NodeConfig) => {
    return { x: node.x ?? 0, y: node.y ?? 0 };
  }, []);

  const screenToWorld = useCallback((sx: number, sy: number, vp: { x: number; y: number; zoom: number }) => {
    return {
      x: (sx - vp.x) / vp.zoom,
      y: (sy - vp.y) / vp.zoom,
    };
  }, []);

  const draw = useCallback(() => {
    const app = appRef.current;
    const mainContainer = mainContainerRef.current;
    const gridGfx = gridGfxRef.current;
    const wireGfx = wireGfxRef.current;
    const nodeGfx = nodeGfxRef.current;
    const tempGfx = tempGfxRef.current;
    if (!app || !mainContainer || !gridGfx || !wireGfx || !nodeGfx || !tempGfx) return;

    const state = useCircuitStore.getState();
    const { nodes, wires, viewport, portValues, selectedIds, wireInProgress } = state;
    const selectedSet = new Set(selectedIds);

    mainContainer.position.set(viewport.x, viewport.y);
    mainContainer.scale.set(viewport.zoom);

    // --- Grid ---
    gridGfx.clear();
    const w = app.screen.width / viewport.zoom;
    const h = app.screen.height / viewport.zoom;
    const ox = -viewport.x / viewport.zoom;
    const oy = -viewport.y / viewport.zoom;

    gridGfx.stroke({ width: 1, color: COLORS.grid, alpha: 0.3 });
    const startX = Math.floor(ox / GRID_SIZE) * GRID_SIZE;
    const startY = Math.floor(oy / GRID_SIZE) * GRID_SIZE;
    for (let x = startX; x < ox + w; x += GRID_SIZE) {
      gridGfx.moveTo(x, oy).lineTo(x, oy + h);
    }
    for (let y = startY; y < oy + h; y += GRID_SIZE) {
      gridGfx.moveTo(ox, y).lineTo(ox + w, y);
    }

    // --- Wires ---
    wireGfx.clear();
    for (const wire of wires) {
      const srcNode = nodes.find(n => n.id === wire.sourceNodeId);
      const tgtNode = nodes.find(n => n.id === wire.targetNodeId);
      if (!srcNode || !tgtNode) continue;

      const ports = getNodePorts(srcNode.type, srcNode.subCircuitId, state.subCircuits);
      const srcPort = ports.find(p => p.id === wire.sourcePortId);
      const tgtPorts = getNodePorts(tgtNode.type, tgtNode.subCircuitId, state.subCircuits);
      const tgtPort = tgtPorts.find(p => p.id === wire.targetPortId);
      if (!srcPort || !tgtPort) continue;

      const p1 = getPortPosition(srcNode, srcPort);
      const p2 = getPortPosition(tgtNode, tgtPort);
      const [cp1, cp2] = getWireControlPoints(p1.x, p1.y, p2.x, p2.y);

      const valKey = `${wire.sourceNodeId}:${wire.sourcePortId}`;
      const val = portValues[valKey];
      const color = val ? COLORS.wireOn : COLORS.wireOff;

      wireGfx.moveTo(p1.x, p1.y);
      wireGfx.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, p2.x, p2.y);
      wireGfx.stroke({ width: val ? 3 : 2, color, alpha: val ? 1 : 0.6 });
    }

    // --- Temp wire ---
    tempGfx.clear();
    if (wireInProgress && tempWireTargetRef.current) {
      const srcNode = nodes.find(n => n.id === wireInProgress.sourceNodeId);
      if (srcNode) {
        const ports = getNodePorts(srcNode.type, srcNode.subCircuitId, state.subCircuits);
        const srcPort = ports.find(p => p.id === wireInProgress.sourcePortId);
        if (srcPort) {
          const p1 = getPortPosition(srcNode, srcPort);
          const target = tempWireTargetRef.current;
          const [cp1, cp2] = getWireControlPoints(p1.x, p1.y, target.x, target.y);
          tempGfx.moveTo(p1.x, p1.y);
          tempGfx.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, target.x, target.y);
          tempGfx.stroke({ width: 2, color: COLORS.wireTemp, alpha: 0.7 });
          tempGfx.circle(target.x, target.y, 4);
          tempGfx.fill({ color: COLORS.wireTemp, alpha: 0.7 });
        }
      }
    }

    // --- Nodes ---
    nodeGfx.clear();
    for (const node of nodes) {
      const nx = node.x ?? 0;
      const ny = node.y ?? 0;
      const isSelected = selectedSet.has(node.id);

      // Node background
      nodeGfx.roundRect(nx, ny, NODE_WIDTH, NODE_HEIGHT, 6);
      nodeGfx.fill({ color: COLORS.nodeBg, alpha: 0.9 });
      nodeGfx.stroke({
        width: isSelected ? 2 : 1,
        color: isSelected ? COLORS.nodeSelected : COLORS.nodeBorder,
      });

      // Label
      const label = node.label ?? node.type;
      const labelText = new Text({
        text: label,
        style: { fontSize: 11, fill: COLORS.nodeText, fontFamily: 'monospace' },
      });
      labelText.anchor.set(0.5, 0.5);
      labelText.position.set(nx + NODE_WIDTH / 2, ny + NODE_HEIGHT / 2 - 4);
      nodeGfx.addChild(labelText);

      // Ports
      const ports = getNodePorts(node.type, node.subCircuitId, state.subCircuits);
      for (const port of ports) {
        const pp = getPortPosition(node, port);
        const valKey = `${node.id}:${port.id}`;
        const val = portValues[valKey];
        const isHovered = hoveredPortRef.current?.nodeId === node.id && hoveredPortRef.current?.portId === port.id;

        nodeGfx.circle(pp.x, pp.y, PORT_RADIUS);
        if (port.direction === 'input') {
          nodeGfx.fill({ color: isHovered ? COLORS.portHover : COLORS.portInput, alpha: isHovered ? 1 : 0.8 });
        } else {
          nodeGfx.fill({ color: isHovered ? COLORS.portHover : COLORS.portOutput, alpha: isHovered ? 1 : 0.8 });
        }
        nodeGfx.stroke({ width: 1, color: 0xffffff, alpha: 0.3 });

        // Port label
        if (ports.length > 2) {
          const portLabel = new Text({
            text: port.label,
            style: { fontSize: 8, fill: '#a0aec0', fontFamily: 'monospace' },
          });
          if (port.direction === 'input') {
            portLabel.anchor.set(0, 0.5);
            portLabel.position.set(pp.x + PORT_RADIUS + 3, pp.y);
          } else {
            portLabel.anchor.set(1, 0.5);
            portLabel.position.set(pp.x - PORT_RADIUS - 3, pp.y);
          }
          nodeGfx.addChild(portLabel);
        }
      }
    }
  }, []);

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

      if (destroyed) {
        app.destroy(true);
        return;
      }

      app.canvas.style.width = '100%';
      app.canvas.style.height = '100%';
      container.appendChild(app.canvas);
      appRef.current = app;

      // Container hierarchy
      const mainContainer = new Container();
      app.stage.addChild(mainContainer);
      mainContainerRef.current = mainContainer;

      const gridGfx = new Graphics();
      mainContainer.addChild(gridGfx);
      gridGfxRef.current = gridGfx;

      const wireGfx = new Graphics();
      mainContainer.addChild(wireGfx);
      wireGfxRef.current = wireGfx;

      const tempGfx = new Graphics();
      mainContainer.addChild(tempGfx);
      tempGfxRef.current = tempGfx;

      const nodeGfx = new Graphics();
      mainContainer.addChild(nodeGfx);
      nodeGfxRef.current = nodeGfx;

      // Resize observer
      const resizeObserver = new ResizeObserver(() => {
        app.renderer.resize(container.clientWidth, container.clientHeight);
        draw();
      });
      resizeObserver.observe(container);

      // === EVENTS ===

      // Wheel zoom
      container.addEventListener('wheel', (e) => {
        e.preventDefault();
        const state = useCircuitStore.getState();
        const { viewport } = state;
        const rect = container.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        const zoomFactor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
        const newZoom = Math.min(Math.max(viewport.zoom * zoomFactor, 0.1), 5);

        const worldX = (mx - viewport.x) / viewport.zoom;
        const worldY = (my - viewport.y) / viewport.zoom;

        const newX = mx - worldX * newZoom;
        const newY = my - worldY * newZoom;

        useCircuitStore.getState().setViewport({ x: newX, y: newY, zoom: newZoom });
      }, { passive: false });

      // Pan (middle mouse)
      container.addEventListener('mousedown', (e) => {
        if (e.button === 1) {
          e.preventDefault();
          panRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            viewportStartX: useCircuitStore.getState().viewport.x,
            viewportStartY: useCircuitStore.getState().viewport.y,
          };
        }
      });

      window.addEventListener('mousemove', (e) => {
        if (panRef.current) {
          const dx = e.clientX - panRef.current.startX;
          const dy = e.clientY - panRef.current.startY;
          const state = useCircuitStore.getState();
          state.setViewport({
            x: panRef.current.viewportStartX + dx,
            y: panRef.current.viewportStartY + dy,
            zoom: state.viewport.zoom,
          });
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (e.button === 1) {
          panRef.current = null;
        }
      });

      // Node / port interaction
      const hitTest = (worldX: number, worldY: number) => {
        const state = useCircuitStore.getState();
        // Check ports first (higher priority)
        for (const node of state.nodes) {
          const nx = node.x ?? 0;
          const ny = node.y ?? 0;
          const ports = getNodePorts(node.type, node.subCircuitId, state.subCircuits);
          for (const port of ports) {
            const pp = getPortPosition(node, port);
            const dx = worldX - pp.x;
            const dy = worldY - pp.y;
            if (dx * dx + dy * dy <= (PORT_RADIUS + 4) * (PORT_RADIUS + 4)) {
              return { type: 'port' as const, nodeId: node.id, portId: port.id };
            }
          }
        }
        // Check nodes
        for (const node of state.nodes) {
          const nx = node.x ?? 0;
          const ny = node.y ?? 0;
          if (worldX >= nx && worldX <= nx + NODE_WIDTH && worldY >= ny && worldY <= ny + NODE_HEIGHT) {
            return { type: 'node' as const, nodeId: node.id };
          }
        }
        return null;
      };

      let pointerDownWorld = { x: 0, y: 0 };
      let didDrag = false;

      app.stage.eventMode = 'static';
      app.stage.on('pointerdown', (e) => {
        const state = useCircuitStore.getState();
        const { viewport } = state;
        const world = screenToWorld(e.global.x, e.global.y, viewport);
        pointerDownWorld = { x: world.x, y: world.y };
        didDrag = false;

        const hit = hitTest(world.x, world.y);

        if (hit?.type === 'port') {
          const portHit = hit;
          const node = state.nodes.find(n => n.id === portHit.nodeId);
          if (!node) return;

          const ports = getNodePorts(node.type, node.subCircuitId, state.subCircuits);
          const port = ports.find(p => p.id === portHit.portId);

          if (node.type === NodeType.INPUT && port?.direction === 'output') {
            state.toggleInputValue(portHit.nodeId);
            state.step();
            return;
          }

          if (port?.direction === 'output') {
            state.setWireInProgress({ sourceNodeId: portHit.nodeId, sourcePortId: portHit.portId });
            tempWireTargetRef.current = { x: world.x, y: world.y };
          } else if (port?.direction === 'input' && state.wireInProgress) {
            const wireCreated = state.addWire(
              state.wireInProgress.sourceNodeId,
              state.wireInProgress.sourcePortId,
              portHit.nodeId,
              portHit.portId,
            );
            state.setWireInProgress(null);
            tempWireTargetRef.current = null;
            if (wireCreated) state.step();
          }
          return;
        }

        if (hit?.type === 'node') {
          // Start drag
          const node = state.nodes.find(n => n.id === hit.nodeId);
          if (!node) return;

          if (!e.shiftKey) {
            if (!state.selectedIds.includes(hit.nodeId)) {
              state.setSelectedIds([hit.nodeId]);
            }
          } else {
            const newSet = new Set(state.selectedIds);
            if (newSet.has(hit.nodeId)) {
              newSet.delete(hit.nodeId);
            } else {
              newSet.add(hit.nodeId);
            }
            state.setSelectedIds(Array.from(newSet));
          }

          dragRef.current = {
            nodeId: hit.nodeId,
            offsetX: world.x - (node.x ?? 0),
            offsetY: world.y - (node.y ?? 0),
            worldStartX: world.x,
            worldStartY: world.y,
          };
          return;
        }

        // Click on empty space -> start selection rect or deselect
        if (!e.shiftKey) {
          state.setSelectedIds([]);
        }
        selectionRectRef.current = { x: world.x, y: world.y };
      });

      app.stage.on('pointermove', (e) => {
        const state = useCircuitStore.getState();
        const { viewport, nodes } = state;
        const world = screenToWorld(e.global.x, e.global.y, viewport);

        // Update hovered port
        const hit = hitTest(world.x, world.y);
        if (hit?.type === 'port') {
          hoveredPortRef.current = { nodeId: hit.nodeId, portId: hit.portId };
          app.canvas.style.cursor = 'crosshair';
        } else if (hit?.type === 'node') {
          hoveredPortRef.current = null;
          app.canvas.style.cursor = 'grab';
        } else {
          hoveredPortRef.current = null;
          app.canvas.style.cursor = 'default';
        }

        // Temp wire tracking
        if (state.wireInProgress) {
          tempWireTargetRef.current = { x: world.x, y: world.y };
          draw();
          return;
        }

        // Node drag
        if (dragRef.current) {
          didDrag = true;
          const dx = world.x - dragRef.current.worldStartX;
          const dy = world.y - dragRef.current.worldStartY;

          for (const id of state.selectedIds) {
            const n = nodes.find(nn => nn.id === id);
            if (n) {
              state.updateNodePosition(id, (n.x ?? 0) + dx + NODE_WIDTH / 2, (n.y ?? 0) + dy + NODE_HEIGHT / 2);
            }
          }
          dragRef.current.worldStartX = world.x;
          dragRef.current.worldStartY = world.y;
          draw();
          return;
        }

        // Selection rect
        if (selectionRectRef.current && !dragRef.current) {
          didDrag = true;
        }

        draw();
      });

      app.stage.on('pointerup', (e) => {
        const state = useCircuitStore.getState();
        const { viewport } = state;
        const world = screenToWorld(e.global.x, e.global.y, viewport);

        if (dragRef.current && !didDrag) {
          // Click on node (no drag) - already selected in pointerdown
        }

        dragRef.current = null;

        // Complete selection rect
        if (selectionRectRef.current && didDrag) {
          const sx = Math.min(selectionRectRef.current.x, world.x);
          const sy = Math.min(selectionRectRef.current.y, world.y);
          const ex = Math.max(selectionRectRef.current.x, world.x);
          const ey = Math.max(selectionRectRef.current.y, world.y);

          const selected = state.nodes.filter(n => {
            const nx = n.x ?? 0;
            const ny = n.y ?? 0;
            return nx + NODE_WIDTH > sx && nx < ex && ny + NODE_HEIGHT > sy && ny < ey;
          });
          state.setSelectedIds(selected.map(n => n.id));
        }

        selectionRectRef.current = null;

        // Complete wire creation on empty drop
        if (state.wireInProgress) {
          state.setWireInProgress(null);
          tempWireTargetRef.current = null;
          draw();
        }
      });

      app.stage.on('pointerupoutside', () => {
        dragRef.current = null;
        selectionRectRef.current = null;
        const state = useCircuitStore.getState();
        if (state.wireInProgress) {
          state.setWireInProgress(null);
          tempWireTargetRef.current = null;
        }
        draw();
      });

      // Keyboard
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (document.activeElement?.tagName === 'INPUT') return;
          const state = useCircuitStore.getState();
          if (state.selectedIds.length > 0) {
            state.removeSelected();
            draw();
          }
        }
      };
      window.addEventListener('keydown', onKeyDown);

      draw();

      return () => {
        resizeObserver.disconnect();
        window.removeEventListener('keydown', onKeyDown);
        app.destroy(true);
        appRef.current = null;
        mainContainerRef.current = null;
      };
    };

    const cleanupPromise = initApp();

    return () => {
      destroyed = true;
      cleanupPromise.then(cleanup => cleanup?.());
    };
  }, [draw, screenToWorld]);

  return <div ref={containerRef} className="canvas-container" />;
}
