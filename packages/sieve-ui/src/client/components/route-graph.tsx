import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { RouteGraphData } from "../../shared/route-graph.js";
import {
  clampGraphViewport,
  fitGraphViewport,
  GRAPH_MAX_ZOOM,
  GRAPH_MAX_ZOOM_OUT,
  type GraphNodeLayout,
  type GraphViewport,
  graphZoomPercent,
  initialGraphViewport,
  layoutRouteGraph,
  panGraphViewport,
  zoomGraphViewport,
} from "../lib.js";
import { useUi } from "../ui-context.js";

interface RouteGraphViewProps {
  readonly data: RouteGraphData;
  readonly visibleRecordIndexes: ReadonlySet<number>;
  readonly selectedRecordIndex: number | null;
  readonly onSelectRecord: (recordIndex: number) => void;
}

interface PointerPosition {
  readonly x: number;
  readonly y: number;
}

interface DragState {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly startView: GraphViewport;
  readonly scaleX: number;
  readonly scaleY: number;
  moved: boolean;
}

interface PinchState {
  readonly distance: number;
  readonly midX: number;
  readonly midY: number;
}

const DRAG_THRESHOLD = 4;
const ZOOM_STEP = 0.8;
const PAN_KEY_STEP = 64;

function truncateLabel(value: string, max: number): string {
  if (value.length <= max) {
    return value;
  }
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}

function nodeTitle(node: GraphNodeLayout): string {
  if (node.kind === "workspace") {
    return node.sublabel.length > 0 && node.sublabel !== "workspace"
      ? `${node.label} (${node.sublabel})`
      : node.label;
  }
  return node.sublabel.length > 0 ? `${node.label}@${node.sublabel}` : node.label;
}

function nodeLabel(node: GraphNodeLayout | undefined, fallback: string): string {
  return node === undefined ? fallback : nodeTitle(node);
}

function clientToSvg(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
): { readonly x: number; readonly y: number } | undefined {
  const matrix = svg.getScreenCTM();
  if (matrix === null) {
    return undefined;
  }
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  const transformed = point.matrixTransform(matrix.inverse());
  return { x: transformed.x, y: transformed.y };
}

function viewportScale(svg: SVGSVGElement): { readonly x: number; readonly y: number } {
  const matrix = svg.getScreenCTM();
  return {
    x: matrix !== null && Math.abs(matrix.a) > 0.0001 ? Math.abs(matrix.a) : 1,
    y: matrix !== null && Math.abs(matrix.d) > 0.0001 ? Math.abs(matrix.d) : 1,
  };
}

function capturePointer(svg: SVGSVGElement, pointerId: number): void {
  try {
    if (!svg.hasPointerCapture(pointerId)) {
      svg.setPointerCapture(pointerId);
    }
  } catch {
    /* pointer capture is best-effort */
  }
}

function releasePointer(svg: SVGSVGElement, pointerId: number): void {
  try {
    if (svg.hasPointerCapture(pointerId)) {
      svg.releasePointerCapture(pointerId);
    }
  } catch {
    /* pointer capture is best-effort */
  }
}

export function RouteGraphView({
  data,
  visibleRecordIndexes,
  selectedRecordIndex,
  onSelectRecord,
}: RouteGraphViewProps) {
  const { t } = useUi();
  const layout = useMemo(
    () => layoutRouteGraph(data, visibleRecordIndexes),
    [data, visibleRecordIndexes],
  );
  const [viewBox, setViewBox] = useState<GraphViewport>(() =>
    fitGraphViewport(layout.width, layout.height),
  );
  const [dragging, setDragging] = useState(false);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const viewBoxRef = useRef<GraphViewport>(viewBox);
  const pointersRef = useRef<Map<number, PointerPosition>>(new Map());
  const dragRef = useRef<DragState | null>(null);
  const pinchRef = useRef<PinchState | null>(null);
  const suppressClickRef = useRef(false);

  const applyViewBox = (next: GraphViewport): void => {
    viewBoxRef.current = next;
    setViewBox(next);
  };

  useEffect(() => {
    const svg = svgRef.current;
    const rect = svg?.getBoundingClientRect();
    const next = initialGraphViewport(
      layout.width,
      layout.height,
      rect?.width ?? 0,
      rect?.height ?? 0,
    );
    viewBoxRef.current = next;
    setViewBox(next);
    setSelectedEdgeId(null);
    pointersRef.current.clear();
    dragRef.current = null;
    pinchRef.current = null;
    setDragging(false);
  }, [layout]);

  useEffect(() => {
    setSelectedEdgeId(null);
  }, [selectedRecordIndex]);

  useEffect(() => {
    const svg = svgRef.current;
    if (svg === null) {
      return;
    }
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const current = viewBoxRef.current;
      const anchor = clientToSvg(svg, event.clientX, event.clientY);
      const intensity = event.deltaMode === 1 ? 0.03 : 0.0015;
      const factor = Math.min(2, Math.max(0.5, Math.exp(event.deltaY * intensity)));
      applyViewBox(
        zoomGraphViewport(
          current,
          layout.width,
          layout.height,
          anchor?.x ?? current.x + current.width / 2,
          anchor?.y ?? current.y + current.height / 2,
          factor,
        ),
      );
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [layout.height, layout.width]);

  const selectedEdge = useMemo(
    () =>
      selectedEdgeId === null ? undefined : layout.edges.find((edge) => edge.id === selectedEdgeId),
    [layout.edges, selectedEdgeId],
  );
  const selectedNodeIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedRecordIndex === null) {
      return ids;
    }
    for (const node of layout.nodes) {
      if (node.recordIndex !== undefined && node.recordIndex === selectedRecordIndex) {
        ids.add(node.id);
      }
    }
    return ids;
  }, [layout.nodes, selectedRecordIndex]);

  const highlightedEdgeIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedEdge !== undefined) {
      ids.add(selectedEdge.id);
      return ids;
    }
    if (selectedNodeIds.size === 0) {
      return ids;
    }
    for (const edge of layout.edges) {
      if (selectedNodeIds.has(edge.from) || selectedNodeIds.has(edge.to)) {
        ids.add(edge.id);
      }
    }
    return ids;
  }, [layout.edges, selectedEdge, selectedNodeIds]);

  const relatedNodeIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedEdge !== undefined) {
      ids.add(selectedEdge.from);
      ids.add(selectedEdge.to);
      return ids;
    }
    if (selectedNodeIds.size === 0) {
      return ids;
    }
    for (const edge of layout.edges) {
      if (selectedNodeIds.has(edge.from)) {
        ids.add(edge.to);
      } else if (selectedNodeIds.has(edge.to)) {
        ids.add(edge.from);
      }
    }
    return ids;
  }, [layout.edges, selectedEdge, selectedNodeIds]);

  const nodeById = useMemo(
    () => new Map(layout.nodes.map((node) => [node.id, node] as const)),
    [layout.nodes],
  );
  const hasSelection = selectedEdge !== undefined || selectedNodeIds.size > 0;

  const zoomPercent = graphZoomPercent(viewBox, layout.width);
  const canZoomIn = viewBox.width > layout.width / GRAPH_MAX_ZOOM + 0.01;
  const canZoomOut = viewBox.width < layout.width * GRAPH_MAX_ZOOM_OUT - 0.01;

  const zoomAtCenter = (factor: number): void => {
    const svg = svgRef.current;
    const current = viewBoxRef.current;
    let anchor: { readonly x: number; readonly y: number } | undefined;
    if (svg !== null) {
      const rect = svg.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        anchor = clientToSvg(svg, rect.left + rect.width / 2, rect.top + rect.height / 2);
      }
    }
    applyViewBox(
      zoomGraphViewport(
        current,
        layout.width,
        layout.height,
        anchor?.x ?? current.x + current.width / 2,
        anchor?.y ?? current.y + current.height / 2,
        factor,
      ),
    );
  };

  const resetView = (): void => {
    applyViewBox(fitGraphViewport(layout.width, layout.height));
  };

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    switch (event.key) {
      case "+":
      case "=":
        event.preventDefault();
        zoomAtCenter(ZOOM_STEP);
        break;
      case "-":
      case "_":
        event.preventDefault();
        zoomAtCenter(1 / ZOOM_STEP);
        break;
      case "0":
        event.preventDefault();
        resetView();
        break;
      case "ArrowLeft":
        event.preventDefault();
        applyViewBox(
          panGraphViewport(viewBoxRef.current, layout.width, layout.height, -PAN_KEY_STEP, 0),
        );
        break;
      case "ArrowRight":
        event.preventDefault();
        applyViewBox(
          panGraphViewport(viewBoxRef.current, layout.width, layout.height, PAN_KEY_STEP, 0),
        );
        break;
      case "ArrowUp":
        event.preventDefault();
        applyViewBox(
          panGraphViewport(viewBoxRef.current, layout.width, layout.height, 0, -PAN_KEY_STEP),
        );
        break;
      case "ArrowDown":
        event.preventDefault();
        applyViewBox(
          panGraphViewport(viewBoxRef.current, layout.width, layout.height, 0, PAN_KEY_STEP),
        );
        break;
      default:
        break;
    }
  };

  const handlePointerDown = (event: PointerEvent): void => {
    const svg = svgRef.current;
    if (svg === null) {
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    const pointers = pointersRef.current;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    suppressClickRef.current = false;

    if (pointers.size === 1) {
      const scale = viewportScale(svg);
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startView: viewBoxRef.current,
        scaleX: scale.x,
        scaleY: scale.y,
        moved: false,
      };
      pinchRef.current = null;
      return;
    }

    if (pointers.size === 2) {
      for (const pointerId of pointers.keys()) {
        capturePointer(svg, pointerId);
      }
      dragRef.current = null;
      const values = [...pointers.values()];
      const first = values[0];
      const second = values[1];
      if (first !== undefined && second !== undefined) {
        pinchRef.current = {
          distance: Math.hypot(second.x - first.x, second.y - first.y),
          midX: (first.x + second.x) / 2,
          midY: (first.y + second.y) / 2,
        };
        setDragging(true);
      }
    }
  };

  const handlePointerMove = (event: PointerEvent): void => {
    const pointers = pointersRef.current;
    if (!pointers.has(event.pointerId)) {
      return;
    }
    const svg = svgRef.current;
    if (svg === null) {
      return;
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.size >= 2) {
      const values = [...pointers.values()];
      const first = values[0];
      const second = values[1];
      if (first === undefined || second === undefined) {
        return;
      }
      const distance = Math.hypot(second.x - first.x, second.y - first.y);
      const midX = (first.x + second.x) / 2;
      const midY = (first.y + second.y) / 2;
      const previous = pinchRef.current;
      if (previous === null || previous.distance <= 0 || distance <= 0) {
        pinchRef.current = { distance, midX, midY };
        return;
      }
      const scale = viewportScale(svg);
      let next = panGraphViewport(
        viewBoxRef.current,
        layout.width,
        layout.height,
        -(midX - previous.midX) / scale.x,
        -(midY - previous.midY) / scale.y,
      );
      const anchor = clientToSvg(svg, midX, midY);
      next = zoomGraphViewport(
        next,
        layout.width,
        layout.height,
        anchor?.x ?? next.x + next.width / 2,
        anchor?.y ?? next.y + next.height / 2,
        previous.distance / distance,
      );
      pinchRef.current = { distance, midX, midY };
      applyViewBox(next);
      return;
    }

    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) {
      return;
    }
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD) {
      return;
    }
    if (!drag.moved) {
      drag.moved = true;
      capturePointer(svg, event.pointerId);
      setDragging(true);
    }
    applyViewBox(
      clampGraphViewport(
        {
          ...drag.startView,
          x: drag.startView.x - deltaX / drag.scaleX,
          y: drag.startView.y - deltaY / drag.scaleY,
        },
        layout.width,
        layout.height,
      ),
    );
  };

  const handlePointerFinish = (event: PointerEvent): void => {
    const pointers = pointersRef.current;
    if (!pointers.has(event.pointerId)) {
      return;
    }
    const drag = dragRef.current;
    const dragged = drag !== null && drag.pointerId === event.pointerId && drag.moved;
    const hadMultiple = pointers.size > 1;
    const svg = svgRef.current;
    pointers.delete(event.pointerId);
    if (svg !== null) {
      releasePointer(svg, event.pointerId);
    }
    if (dragged || hadMultiple) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }

    if (pointers.size === 0) {
      dragRef.current = null;
      pinchRef.current = null;
      setDragging(false);
      return;
    }

    const remaining = [...pointers.entries()][0];
    if (remaining === undefined) {
      return;
    }
    const [pointerId, position] = remaining;
    const scale = svg === null ? { x: 1, y: 1 } : viewportScale(svg);
    dragRef.current = {
      pointerId,
      startX: position.x,
      startY: position.y,
      startView: viewBoxRef.current,
      scaleX: scale.x,
      scaleY: scale.y,
      moved: dragged || hadMultiple,
    };
    pinchRef.current = null;
  };

  const handleClickCapture = (event: MouseEvent): void => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const interactive = (node: GraphNodeLayout): boolean => node.recordIndex !== undefined;
  const viewBoxValue = `${viewBox.x.toFixed(2)} ${viewBox.y.toFixed(2)} ${viewBox.width.toFixed(2)} ${viewBox.height.toFixed(2)}`;

  return (
    <div class="graph-view">
      <fieldset class="graph-controls" aria-label={t("graph.controls")}>
        <button
          type="button"
          class="graph-control"
          aria-label={t("graph.zoomOut")}
          title={t("graph.zoomOut")}
          disabled={!canZoomOut}
          onClick={() => zoomAtCenter(1 / ZOOM_STEP)}
        >
          −
        </button>
        <span class="graph-zoom-level" aria-live="polite">
          <span class="sr-only">{t("graph.zoomLevel")}: </span>
          {zoomPercent}%
        </span>
        <button
          type="button"
          class="graph-control"
          aria-label={t("graph.zoomIn")}
          title={t("graph.zoomIn")}
          disabled={!canZoomIn}
          onClick={() => zoomAtCenter(ZOOM_STEP)}
        >
          +
        </button>
        <button
          type="button"
          class="graph-control graph-control-fit"
          aria-label={t("graph.fit")}
          title={t("graph.fit")}
          onClick={resetView}
        >
          {t("graph.fitShort")}
        </button>
      </fieldset>
      <div class={`graph-stage${dragging ? " is-dragging" : ""}`}>
        <section class="graph-canvas" aria-label={t("graph.aria")}>
          {/* biome-ignore lint/a11y/useSemanticElements: SVG canvas cannot be replaced by a fieldset; the surrounding section is labelled and nodes expose button roles. */}
          <svg
            ref={svgRef}
            class="graph-svg"
            viewBox={viewBoxValue}
            preserveAspectRatio="xMidYMid meet"
            role="group"
            aria-label={t("graph.canvasA11y")}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerFinish}
            onPointerCancel={handlePointerFinish}
            onLostPointerCapture={handlePointerFinish}
            onClickCapture={handleClickCapture}
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                setSelectedEdgeId(null);
              }
            }}
          >
            {layout.columns.map((column) => {
              const label =
                column.index === 0
                  ? t("graph.column.workspace")
                  : column.index === 1
                    ? t("graph.column.direct")
                    : column.index === 2
                      ? t("graph.column.transitive")
                      : t("graph.column.transitiveLevel", { level: column.index - 1 });
              return (
                <text class="graph-column-label" x={column.x} y={26} key={column.index}>
                  {label}
                </text>
              );
            })}
            <g class={`graph-edges${hasSelection ? " has-selection" : ""}`}>
              {layout.edges.map((edge) => {
                const fromLabel = nodeLabel(nodeById.get(edge.from), edge.from);
                const toLabel = nodeLabel(nodeById.get(edge.to), edge.to);
                const highlighted = highlightedEdgeIds.has(edge.id);
                const selected = selectedEdge !== undefined && selectedEdge.id === edge.id;
                const handleSelectEdge = (): void => {
                  setSelectedEdgeId((current) => (current === edge.id ? null : edge.id));
                };
                return (
                  // biome-ignore lint/a11y/useSemanticElements: SVG routes cannot be HTML buttons; role="button" with keyboard handling is the accessible SVG pattern.
                  <g
                    class={`graph-edge-group${highlighted ? " is-highlighted" : ""}${
                      selected ? " is-selected" : ""
                    }`}
                    key={edge.id}
                    role="button"
                    tabIndex={0}
                    aria-label={t("graph.edgeA11y", { from: fromLabel, to: toLabel })}
                    aria-pressed={selected}
                    onClick={(event) => {
                      event.stopPropagation();
                      handleSelectEdge();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        handleSelectEdge();
                      }
                    }}
                  >
                    <title>{`${fromLabel} → ${toLabel}`}</title>
                    <path class="graph-edge" d={edge.path} />
                    <path class="graph-edge-hit" d={edge.path} />
                  </g>
                );
              })}
            </g>
            <g class="graph-nodes">
              {layout.nodes.map((node) => {
                const canInspect = interactive(node);
                const selected = selectedEdge === undefined && selectedNodeIds.has(node.id);
                const related = relatedNodeIds.has(node.id);
                const statusClass =
                  node.status !== undefined ? ` status-${node.status.toLowerCase()}` : "";
                const classes = `graph-node graph-node-${node.kind}${statusClass}${
                  selected ? " is-selected" : ""
                }${canInspect ? " is-interactive" : ""}${related ? " is-related" : ""}`;
                const handleSelect = (): void => {
                  if (node.recordIndex !== undefined) {
                    setSelectedEdgeId(null);
                    onSelectRecord(node.recordIndex);
                  }
                };
                const content = (
                  <>
                    <title>{nodeTitle(node)}</title>
                    <rect
                      class="graph-node-box"
                      width={node.width}
                      height={node.height}
                      rx={9}
                      ry={9}
                    />
                    {node.status !== undefined ? (
                      <rect class="graph-node-accent" width={4} height={node.height} rx={2} />
                    ) : null}
                    <text class="graph-node-label" x={14} y={17}>
                      {truncateLabel(node.label, node.kind === "workspace" ? 24 : 30)}
                    </text>
                    <text class="graph-node-sublabel" x={14} y={32}>
                      {truncateLabel(node.sublabel, node.kind === "workspace" ? 26 : 34)}
                    </text>
                  </>
                );
                const transform = `translate(${node.x} ${node.y})`;
                if (!canInspect) {
                  return (
                    <g class={classes} key={node.id} transform={transform}>
                      {content}
                    </g>
                  );
                }
                return (
                  // biome-ignore lint/a11y/useSemanticElements: SVG graph nodes cannot be HTML buttons; role="button" with keyboard handling is the accessible SVG pattern.
                  <g
                    class={classes}
                    key={node.id}
                    transform={transform}
                    role="button"
                    tabIndex={0}
                    aria-label={nodeTitle(node)}
                    onClick={handleSelect}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        handleSelect();
                      }
                    }}
                  >
                    {content}
                  </g>
                );
              })}
            </g>
          </svg>
        </section>
      </div>
      {selectedEdge !== undefined ? (
        <p class="graph-route-status" aria-live="polite">
          <span class="graph-route-tag">{t("graph.routeSelected")}</span>
          <code class="graph-route-path">
            {nodeLabel(nodeById.get(selectedEdge.from), selectedEdge.from)} →{" "}
            {nodeLabel(nodeById.get(selectedEdge.to), selectedEdge.to)}
          </code>
          <button type="button" class="graph-route-clear" onClick={() => setSelectedEdgeId(null)}>
            {t("graph.routeClear")}
          </button>
        </p>
      ) : null}
      <p class="graph-legend">{t("graph.legend")}</p>
    </div>
  );
}
