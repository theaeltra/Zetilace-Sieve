import type { ReportLocale } from "./i18n.js";
import type { RouteGraphData } from "./route-graph.js";

export interface ReportScriptMeta {
  locale: ReportLocale;
  /** `null` means the default localized report title is used. */
  title: string | null;
  rootName: string;
  pageSize: number;
}

/**
 * Serializes a value for safe embedding inside an inline `<script>` block.
 * Escaping `<`, `>`, `&`, and line separators prevents `</script>` breakout and
 * hostile package names from becoming executable markup.
 */
export function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * Builds the single inline client script for the offline editorial report.
 * The script is plain ES5-compatible JavaScript with no external references.
 */
export function buildReportScript(
  graph: RouteGraphData,
  meta: ReportScriptMeta,
  dictionary: Record<string, Record<string, string>>,
  storageKey: string,
): string {
  return `
(function () {
  "use strict";
  var root = document.documentElement;
  var I18N = ${safeJsonForScript(dictionary)};
  var GRAPH = ${safeJsonForScript(graph)};
  var META = ${safeJsonForScript(meta)};
  var STORAGE_KEY = ${safeJsonForScript(storageKey)};
  var SVG_NS = "http:" + "//www.w3.org/2000/svg";
  var GRAPH_ROUTE_HEIGHT = 88;
  var locale = META.locale === "id" ? "id" : "en";

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function dictFor(code) {
    return I18N[code] || I18N.en;
  }

  function resolveTemplate(dict, key, params) {
    if (params && typeof params.count === "number") {
      var pluralKey = key + (params.count === 1 ? ".one" : ".other");
      if (hasOwn(dict, pluralKey)) return dict[pluralKey];
    }
    return hasOwn(dict, key) ? dict[key] : undefined;
  }

  function t(key, params) {
    var template = resolveTemplate(dictFor(locale), key, params);
    if (template === undefined) template = resolveTemplate(dictFor("en"), key, params);
    if (template === undefined) template = key;
    if (!params) return template;
    return template.replace(/\\{([A-Za-z0-9_]+)\\}/g, function (match, name) {
      return hasOwn(params, name) ? String(params[name]) : match;
    });
  }

  function parseParams(el, attrName) {
    if (!el || !el.getAttribute) return undefined;
    var raw = el.getAttribute(attrName || "data-i18n-params");
    if (!raw) return undefined;
    try {
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : undefined;
    } catch (error) {
      return undefined;
    }
  }

  function eachNode(selector, callback) {
    Array.prototype.forEach.call(document.querySelectorAll(selector), callback);
  }

  var themeToggle = document.getElementById("theme-toggle");
  function syncThemeLabel() {
    if (!themeToggle) return;
    var dark = root.getAttribute("data-theme") === "dark";
    themeToggle.textContent = dark ? t("action.theme.light") : t("action.theme.dark");
    themeToggle.setAttribute(
      "aria-label",
      dark ? t("action.theme.toLight") : t("action.theme.toDark"),
    );
  }

  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      syncThemeLabel();
    });
  }

  var rows = Array.prototype.slice.call(document.querySelectorAll("tr[data-finding-id]"));
  var proofDetails = Array.prototype.slice.call(document.querySelectorAll("details.proof-details"));
  var search = document.getElementById("ledger-search");
  var statusFilter = document.getElementById("status-filter");
  var count = document.getElementById("finding-count");
  var empty = document.getElementById("no-findings");
  var expandAll = document.getElementById("expand-all");
  var totalFindings = document.querySelectorAll('tr[data-row-kind="finding"]').length;
  var viewTabs = document.querySelectorAll("[data-view]");
  var tablePanel = document.getElementById("findings-table-panel");
  var graphPanel = document.getElementById("findings-graph-panel");
  var activeView = "table";

  function updateExpandLabel() {
    if (!expandAll) return;
    var allOpen =
      proofDetails.length > 0 &&
      proofDetails.every(function (detail) {
        return Boolean(detail.open);
      });
    expandAll.textContent = allOpen ? t("findings.collapseAll") : t("findings.expandAll");
  }

  function applyFilters() {
    var query = search ? String(search.value || "").trim().toLowerCase() : "";
    var statusValue = statusFilter ? String(statusFilter.value || "all") : "all";
    var shown = 0;
    rows.forEach(function (row) {
      var matchesStatus =
        statusValue === "all" || row.getAttribute("data-status") === statusValue;
      var matchesQuery =
        query.length === 0 ||
        String(row.getAttribute("data-search") || "").indexOf(query) !== -1;
      var visible = matchesStatus && matchesQuery;
      row.hidden = !visible;
      if (visible && row.getAttribute("data-row-kind") === "finding") {
        shown += 1;
      }
    });
    if (count) {
      count.textContent = t("findings.count", { shown: shown, total: totalFindings });
    }
    if (empty) {
      empty.hidden = shown !== 0;
      var emptyCell = empty.querySelector("td");
      if (emptyCell) {
        emptyCell.textContent =
          totalFindings === 0 ? t("findings.empty.noRecords") : t("findings.empty.noMatch");
      }
    }
  }

  if (search) search.addEventListener("input", applyFilters);
  if (statusFilter) statusFilter.addEventListener("change", applyFilters);
  if (expandAll) {
    expandAll.addEventListener("click", function () {
      var shouldOpen = proofDetails.some(function (detail) {
        return !detail.open;
      });
      proofDetails.forEach(function (detail) {
        detail.open = shouldOpen;
      });
      updateExpandLabel();
    });
  }

  var printOpenState = null;
  function beforePrint() {
    printOpenState = proofDetails.map(function (detail) {
      return detail.open;
    });
    proofDetails.forEach(function (detail) {
      detail.open = true;
    });
    rows.forEach(function (row) {
      row.hidden = false;
    });
  }
  function afterPrint() {
    if (printOpenState !== null) {
      proofDetails.forEach(function (detail, index) {
        detail.open = Boolean(printOpenState[index]);
      });
      printOpenState = null;
    }
    applyFilters();
  }
  if (typeof window.addEventListener === "function") {
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
  }

  function setView(view) {
    activeView = view === "graph" ? "graph" : "table";
    if (tablePanel) tablePanel.hidden = activeView !== "table";
    if (graphPanel) graphPanel.hidden = activeView !== "graph";
    Array.prototype.forEach.call(viewTabs, function (tab) {
      var active = tab.getAttribute("data-view") === activeView;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.setAttribute("tabindex", active ? "0" : "-1");
    });
    if (activeView === "graph") renderGraph();
  }

  Array.prototype.forEach.call(viewTabs, function (tab) {
    tab.addEventListener("click", function () {
      setView(tab.getAttribute("data-view"));
    });
    tab.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      var nextView = tab.getAttribute("data-view") === "table" ? "graph" : "table";
      setView(nextView);
      var nextTab = document.querySelector('[data-view="' + nextView + '"]');
      if (nextTab && typeof nextTab.focus === "function") nextTab.focus();
    });
  });

  var graphSvg = document.getElementById("route-graph-svg");
  var graphViewport = document.getElementById("graph-viewport");
  var graphEdges = document.getElementById("graph-edges");
  var graphNodes = document.getElementById("graph-nodes");
  var graphSearch = document.getElementById("graph-search");
  var graphEmpty = document.getElementById("graph-empty");
  var graphPageInfo = document.getElementById("graph-page-info");
  var graphPrev = document.getElementById("graph-prev");
  var graphNext = document.getElementById("graph-next");
  var graphInspectorBody = document.getElementById("graph-inspector-body");
  var graphInspectorHint = document.getElementById("graph-inspector-hint");
  var graphFilterButtons = document.querySelectorAll("[data-graph-filter]");
  var graphState = {
    filter: "all",
    query: "",
    page: 1,
    selected: null,
  };
  var graphPan = { tx: 0, ty: 0, scale: 1 };
  var suppressGraphClick = false;
  var dragState = null;

  var SECTION_ORDER = {
    dependencies: 0,
    devDependencies: 1,
    peerDependencies: 2,
    optionalDependencies: 3,
    transitive: 4,
  };

  var STATUS_CLASS = {
    USED: "status--used",
    CONFIG_OR_PLUGIN: "status--config",
    INTERNAL_WORKSPACE: "status--internal",
    UNUSED: "status--unused",
    PHANTOM: "status--phantom",
    INDETERMINATE: "status--indeterminate",
  };

  var STATUS_SLUG = {
    USED: "used",
    CONFIG_OR_PLUGIN: "config",
    INTERNAL_WORKSPACE: "internal",
    UNUSED: "unused",
    PHANTOM: "phantom",
    INDETERMINATE: "indeterminate",
  };

  function statusSlug(status) {
    return STATUS_SLUG[status] || "internal";
  }

  function statusClass(status) {
    return STATUS_CLASS[status] || "status--internal";
  }

  function yesNo(value) {
    return value ? t("value.yes") : t("value.no");
  }

  function sectionsText(sections) {
    if (!sections || sections.length === 0) return t("value.none");
    return sections
      .slice()
      .sort(function (a, b) {
        var byOrder = (SECTION_ORDER[a] || 0) - (SECTION_ORDER[b] || 0);
        if (byOrder !== 0) return byOrder;
        return a < b ? -1 : a > b ? 1 : 0;
      })
      .join(", ");
  }

  function depthText(record) {
    var kindKey;
    if (record.direct) {
      kindKey = "table.depth.direct";
    } else if (record.status === "PHANTOM" || !record.declaredSections || record.declaredSections.length === 0) {
      kindKey = "table.depth.undeclared";
    } else {
      kindKey = "table.depth.transitive";
    }
    var kind = t(kindKey);
    if (record.depth === null || record.depth === undefined) return kind;
    return kind + " · " + t("table.depth.label") + " " + String(record.depth);
  }

  function nodeKindLabel(nodeKey) {
    if (nodeKey === "workspace") return t("graph.nodeKind.workspace");
    if (nodeKey === "dependency") return t("graph.nodeKind.dependency");
    if (nodeKey === "evidence") return t("graph.nodeKind.evidence");
    if (nodeKey === "no-proof") return t("graph.nodeKind.noProof");
    if (nodeKey === "cycle") return t("graph.nodeKind.cycle");
    return t("graph.nodeKind.relation");
  }

  function findRecord(index) {
    var records = GRAPH.records || [];
    for (var i = 0; i < records.length; i += 1) {
      if (records[i].index === index) return records[i];
    }
    return null;
  }

  function findWorkspace(name) {
    var workspaces = GRAPH.workspaces || [];
    for (var i = 0; i < workspaces.length; i += 1) {
      if (workspaces[i].name === name) return workspaces[i];
    }
    return null;
  }

  function searchableText(record) {
    var parts = [
      record.workspace,
      record.packageName,
      record.status,
      record.proof,
      record.depth === null || record.depth === undefined ? "" : String(record.depth),
    ];
    parts = parts.concat(record.declaredSections || []);
    parts = parts.concat(record.resolvedVersions || []);
    parts = parts.concat(record.transitive || []);
    parts = parts.concat(record.duplicateVersions || []);
    if (record.evidence) {
      record.evidence.forEach(function (entry) {
        parts.push(
          entry.file,
          entry.line,
          entry.column,
          entry.specifier,
          entry.importKind,
          entry.boundary,
          entry.proof,
          entry.adapter,
          entry.resolvedPath || "",
          entry.note || "",
        );
      });
    }
    if (record.shortestPaths) {
      record.shortestPaths.forEach(function (route) {
        parts.push(route.join(" "));
      });
    }
    if (record.cycleChains) {
      record.cycleChains.forEach(function (chain) {
        parts.push(chain.join(" "));
      });
    }
    return parts.join(" ").toLowerCase();
  }

  function filteredGraphRecords() {
    var records = GRAPH.records || [];
    var filter = graphState.filter;
    var query = graphState.query;
    return records.filter(function (record) {
      if (filter === "cycles") {
        if (!record.cycle) return false;
      } else if (filter === "duplicates") {
        if (!record.duplicate) return false;
      } else if (filter !== "all" && record.status !== filter) {
        return false;
      }
      if (query && searchableText(record).indexOf(query) === -1) return false;
      return true;
    });
  }

  function svgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var value = attrs[key];
        if (value !== undefined && value !== null) el.setAttribute(key, String(value));
      });
    }
    return el;
  }

  function clearElement(el) {
    if (!el) return;
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function truncateText(value, max) {
    var text = String(value);
    if (text.length <= max) return text;
    return text.slice(0, Math.max(1, max - 1)) + "…";
  }

  function applyGraphTransform() {
    if (!graphViewport) return;
    graphViewport.setAttribute(
      "transform",
      "translate(" + graphPan.tx + " " + graphPan.ty + ") scale(" + graphPan.scale + ")",
    );
  }

  function graphCenter() {
    var height = 360;
    if (graphSvg) {
      var box = String(graphSvg.getAttribute("viewBox") || "").split(/\\s+/);
      if (box.length === 4 && Number(box[3]) > 0) height = Number(box[3]);
    }
    return { x: 500, y: height / 2 };
  }

  function zoomGraph(factor) {
    var nextScale = Math.max(0.5, Math.min(4, graphPan.scale * factor));
    var ratio = nextScale / graphPan.scale;
    var center = graphCenter();
    graphPan.tx = center.x - (center.x - graphPan.tx) * ratio;
    graphPan.ty = center.y - (center.y - graphPan.ty) * ratio;
    graphPan.scale = nextScale;
    applyGraphTransform();
  }

  function resetGraphView(resetSelection) {
    graphPan.tx = 0;
    graphPan.ty = 0;
    graphPan.scale = 1;
    if (resetSelection) graphState.selected = null;
    applyGraphTransform();
    updateSelectionClasses();
    updateInspector();
  }

  function edgePath(x1, y1, x2, y2) {
    var mid = (x1 + x2) / 2;
    return "M " + x1 + " " + y1 + " C " + mid + " " + y1 + ", " + mid + " " + y2 + ", " + x2 + " " + y2;
  }

  function addEdge(routeIndex, status, fromKey, toKey, x1, y1, x2, y2, extraClass) {
    if (!graphEdges) return;
    var classes = "graph-edge graph-edge--" + status;
    if (extraClass) classes += " " + extraClass;
    var path = svgEl("path", {
      class: classes,
      d: edgePath(x1, y1, x2, y2),
      "data-route-index": routeIndex,
      "data-edge-from": fromKey,
      "data-edge-to": toKey,
    });
    graphEdges.appendChild(path);
  }

  function addCycleEdge(routeIndex, status, startX, startY, endX, endY) {
    if (!graphEdges) return;
    var control = Math.max(48, Math.abs(startY - endY) + 52);
    var path = svgEl("path", {
      class: "graph-edge graph-edge--" + status + " graph-edge--cycle",
      d:
        "M " + startX + " " + startY +
        " C " + Math.min(985, startX + 46) + " " + (startY - control) +
        ", " + endX + " " + (endY - control) +
        ", " + endX + " " + endY,
      "data-route-index": routeIndex,
      "data-edge-from": "cycle",
      "data-edge-to": "dependency",
    });
    graphEdges.appendChild(path);
  }

  function addNode(options) {
    if (!graphNodes) return null;
    var status = statusSlug(options.record.status);
    var classes = "graph-node graph-node--" + status;
    if (options.kind === "workspace") classes += " graph-node--workspace";
    if (options.kind === "dependency") classes += " graph-node--dependency";
    if (options.kind === "evidence") classes += " graph-node--evidence";
    if (options.kind === "relation") classes += " graph-node--relation";
    if (options.kind === "no-proof") classes += " graph-node--no-proof";
    if (options.kind === "cycle" || (options.record.cycle && options.kind === "relation")) {
      classes += " graph-node--cycle";
    }
    if (options.record.duplicate && options.key === "dependency") {
      classes += " graph-node--duplicate";
    }
    var group = svgEl("g", {
      class: classes,
      tabindex: "0",
      role: "button",
      "aria-label": options.ariaLabel,
      "aria-pressed": "false",
      "data-route-index": options.record.index,
      "data-node-key": options.key,
      "data-node-kind": options.kind,
    });
    var rect = svgEl("rect", {
      class: "graph-node-rect",
      x: options.cx - options.width / 2,
      y: options.cy - options.height / 2,
      width: options.width,
      height: options.height,
      rx: "0",
    });
    group.appendChild(rect);
    var title = svgEl("title");
    title.textContent = options.fullLabel || options.ariaLabel;
    group.appendChild(title);
    if (options.lines && options.lines.length > 1) {
      var first = svgEl("text", {
        class: "graph-node-label",
        x: options.cx,
        y: options.cy - 2,
        "text-anchor": "middle",
      });
      first.textContent = options.lines[0];
      group.appendChild(first);
      var second = svgEl("text", {
        class: "graph-node-sub",
        x: options.cx,
        y: options.cy + 13,
        "text-anchor": "middle",
      });
      second.textContent = options.lines[1];
      group.appendChild(second);
    } else {
      var label = svgEl("text", {
        class: "graph-node-label",
        x: options.cx,
        y: options.cy + 4,
        "text-anchor": "middle",
      });
      label.textContent = options.lines && options.lines.length > 0 ? options.lines[0] : options.label;
      group.appendChild(label);
    }
    graphNodes.appendChild(group);
    return group;
  }

  function addTag(cx, y, text) {
    if (!graphNodes || !text) return;
    var tag = svgEl("text", {
      class: "graph-tag",
      x: cx,
      y: y,
      "text-anchor": "middle",
    });
    tag.textContent = text;
    graphNodes.appendChild(tag);
  }

  function renderRoute(record, y) {
    var status = statusSlug(record.status);
    var workspaceNode = findWorkspace(record.workspace);
    var workspacePath = workspaceNode && workspaceNode.path ? workspaceNode.path : t("value.none");
    var wsAria = t("graph.node.workspaceAria", { name: record.workspace });
    addNode({
      record: record,
      key: "workspace",
      kind: "workspace",
      cx: 110,
      cy: y,
      width: 150,
      height: 38,
      lines: [truncateText(record.workspace, 20)],
      label: record.workspace,
      fullLabel: record.workspace + " · " + workspacePath,
      ariaLabel: wsAria,
    });

    var tags = [];
    if (record.duplicate) tags.push(t("graph.duplicateTag"));
    if (record.cycle) tags.push(t("graph.cycleTag"));
    addTag(340, y - 30, tags.join(" · "));

    var depAria = t("graph.node.dependencyAria", {
      packageName: record.packageName,
      status: record.status,
    });
    addNode({
      record: record,
      key: "dependency",
      kind: "dependency",
      cx: 340,
      cy: y,
      width: 190,
      height: 44,
      lines: [truncateText(record.packageName, 24), record.status],
      label: record.packageName,
      fullLabel: record.packageName + " · " + record.status + " · " + record.proof,
      ariaLabel: depAria,
    });

    var evidence = record.evidence && record.evidence.length > 0 ? record.evidence[0] : null;
    if (evidence) {
      var evidenceAria = t("graph.node.evidenceAria", {
        file: evidence.file + ":" + evidence.line + ":" + evidence.column,
        packageName: record.packageName,
      });
      addNode({
        record: record,
        key: "evidence",
        kind: "evidence",
        cx: 600,
        cy: y,
        width: 220,
        height: 44,
        lines: [
          truncateText(evidence.file + ":" + evidence.line, 29),
          truncateText(evidence.adapter + " · " + evidence.proof + " · " + evidence.importKind, 34),
        ],
        label: evidence.file,
        fullLabel:
          evidence.file + ":" + evidence.line + ":" + evidence.column + " · " +
          evidence.specifier + " · " + evidence.adapter + " · " + evidence.proof,
        ariaLabel: evidenceAria + (record.evidence.length > 1 ? " +" + String(record.evidence.length - 1) : ""),
      });
      if (record.evidence.length > 1) {
        addTag(600, y - 30, "+" + String(record.evidence.length - 1) + " " + t("details.evidence").toLowerCase());
      }
    } else {
      addNode({
        record: record,
        key: "no-proof",
        kind: "no-proof",
        cx: 600,
        cy: y,
        width: 220,
        height: 44,
        lines: [t("graph.noProof"), record.proof],
        label: t("graph.noProof"),
        fullLabel: record.packageName + " · " + t("graph.noProof"),
        ariaLabel: t("graph.node.noProofAria", { packageName: record.packageName }),
      });
    }

    addEdge(record.index, status, "workspace", "dependency", 185, y, 245, y);
    addEdge(record.index, status, "dependency", evidence ? "evidence" : "no-proof", 435, y, 490, y);

    var transitive = (record.transitive || []).slice(0, 2);
    var relationTargets = [];
    var lastRelationRight = 710;
    var lastRelationY = y;
    if (transitive.length > 0) {
      transitive.forEach(function (nodeId, index) {
        var offset = transitive.length === 1 ? 0 : index === 0 ? -16 : 16;
        var relY = y + offset;
        var key = "transitive-" + String(index);
        relationTargets.push({ key: key, y: relY, left: 765, right: 975 });
        lastRelationRight = 975;
        lastRelationY = relY;
        addNode({
          record: record,
          key: key,
          kind: "relation",
          cx: 870,
          cy: relY,
          width: 210,
          height: 26,
          lines: [truncateText(nodeId, 29)],
          label: nodeId,
          fullLabel: nodeId,
          ariaLabel: t("graph.node.relationAria", { label: nodeId, packageName: record.packageName }),
        });
      });
      if ((record.transitive || []).length > transitive.length) {
        addTag(870, y + 38, t("graph.more", { count: (record.transitive || []).length - transitive.length }));
      }
    } else if (record.cycle) {
      var cycleLabel =
        record.cycleChains && record.cycleChains.length > 0
          ? record.cycleChains[0].join(" ⇄ ")
          : t("graph.cycleTag");
      relationTargets.push({ key: "cycle", y: y, left: 765, right: 975 });
      lastRelationRight = 975;
      lastRelationY = y;
      addNode({
        record: record,
        key: "cycle",
        kind: "cycle",
        cx: 870,
        cy: y,
        width: 210,
        height: 30,
        lines: [truncateText(cycleLabel, 29)],
        label: cycleLabel,
        fullLabel: cycleLabel,
        ariaLabel: t("graph.node.relationAria", { label: cycleLabel, packageName: record.packageName }),
      });
    }

    var evidenceRight = 710;
    relationTargets.forEach(function (target) {
      addEdge(
        record.index,
        status,
        "evidence",
        target.key,
        evidenceRight,
        y,
        target.left,
        target.y,
      );
    });

    if (record.cycle) {
      addCycleEdge(record.index, status, lastRelationRight, lastRelationY, 245, y);
    }
  }

  function updateSelectionClasses() {
    if (!graphSvg) return;
    var selected = graphState.selected;
    graphSvg.classList.toggle("has-selection", Boolean(selected));
    Array.prototype.forEach.call(graphSvg.querySelectorAll(".graph-node"), function (node) {
      var routeIndex = Number(node.getAttribute("data-route-index"));
      var isRoute = Boolean(selected) && routeIndex === selected.recordIndex;
      var isSelected = isRoute && node.getAttribute("data-node-key") === selected.nodeKey;
      node.classList.toggle("graph-node--active", isRoute);
      node.classList.toggle("graph-node--selected", isSelected);
      node.classList.toggle("graph-node--muted", Boolean(selected) && !isRoute);
      node.setAttribute("aria-pressed", isSelected ? "true" : "false");
    });
    Array.prototype.forEach.call(graphSvg.querySelectorAll(".graph-edge"), function (edge) {
      var routeIndex = Number(edge.getAttribute("data-route-index"));
      var isRoute = Boolean(selected) && routeIndex === selected.recordIndex;
      edge.classList.toggle("graph-edge--active", isRoute);
      edge.classList.toggle("graph-edge--muted", Boolean(selected) && !isRoute);
    });
  }

  function appendInspectorRow(dl, label, value, mono) {
    var row = document.createElement("div");
    row.className = "inspector-row";
    var dt = document.createElement("dt");
    dt.textContent = label;
    var dd = document.createElement("dd");
    if (mono) dd.className = "mono";
    dd.textContent = value;
    row.appendChild(dt);
    row.appendChild(dd);
    dl.appendChild(row);
    return dd;
  }

  function appendInspectorList(dl, label, items, emptyText) {
    var row = document.createElement("div");
    row.className = "inspector-row";
    var dt = document.createElement("dt");
    dt.textContent = label;
    var dd = document.createElement("dd");
    if (!items || items.length === 0) {
      dd.className = "inspector-empty";
      dd.textContent = emptyText;
    } else {
      var list = document.createElement("ul");
      list.className = "inspector-list";
      items.forEach(function (item) {
        var li = document.createElement("li");
        li.textContent = item;
        list.appendChild(li);
      });
      dd.appendChild(list);
    }
    row.appendChild(dt);
    row.appendChild(dd);
    dl.appendChild(row);
  }

  function updateInspector() {
    if (!graphInspectorBody || !graphInspectorHint) return;
    clearElement(graphInspectorBody);
    var selected = graphState.selected;
    if (!selected) {
      graphInspectorHint.hidden = false;
      graphInspectorHint.textContent = t("graph.inspector.hint");
      graphInspectorBody.hidden = true;
      graphInspectorBody.removeAttribute("data-active-index");
      graphInspectorBody.removeAttribute("data-node-key");
      return;
    }
    var record = findRecord(selected.recordIndex);
    if (!record) {
      graphInspectorHint.hidden = false;
      graphInspectorHint.textContent = t("graph.inspector.hint");
      graphInspectorBody.hidden = true;
      return;
    }
    graphInspectorHint.hidden = true;
    graphInspectorBody.hidden = false;
    graphInspectorBody.setAttribute("data-active-index", String(record.index));
    graphInspectorBody.setAttribute("data-node-key", selected.nodeKey);

    var dl = document.createElement("dl");
    dl.className = "inspector-grid";
    appendInspectorRow(dl, t("graph.inspector.node"), nodeKindLabel(selected.nodeKey), false);
    appendInspectorRow(dl, t("graph.inspector.package"), record.packageName, true);
    appendInspectorRow(dl, t("graph.inspector.workspace"), record.workspace, true);
    var workspaceNode = findWorkspace(record.workspace);
    appendInspectorRow(
      dl,
      t("graph.inspector.workspacePath"),
      workspaceNode && workspaceNode.path ? workspaceNode.path : t("value.none"),
      true,
    );
    var statusDd = appendInspectorRow(dl, t("graph.inspector.status"), record.status, true);
    statusDd.className = "status " + statusClass(record.status);
    appendInspectorRow(dl, t("graph.inspector.declared"), sectionsText(record.declaredSections), true);
    appendInspectorRow(
      dl,
      t("graph.inspector.resolved"),
      record.resolvedVersions && record.resolvedVersions.length > 0
        ? record.resolvedVersions.join(", ")
        : t("value.none"),
      true,
    );
    appendInspectorRow(dl, t("graph.inspector.depth"), depthText(record), false);
    appendInspectorRow(
      dl,
      t("graph.inspector.runtime"),
      yesNo(record.runtimeUsed) + " / " + yesNo(record.typeOnlyUsed),
      false,
    );
    appendInspectorRow(dl, t("graph.inspector.proof"), record.proof, true);
    var tags = [];
    if (record.duplicate) tags.push(t("graph.duplicateTag"));
    if (record.cycle) tags.push(t("graph.cycleTag"));
    if (tags.length > 0) {
      appendInspectorRow(dl, t("graph.inspector.tags"), tags.join(" · "), false);
    }
    appendInspectorList(
      dl,
      t("graph.inspector.shortestRoute"),
      (record.shortestPaths || []).map(function (route) {
        return route.join(" → ");
      }),
      t("graph.inspector.noRoute"),
    );
    appendInspectorList(
      dl,
      t("graph.inspector.evidence") + " (" + String((record.evidence || []).length) + ")",
      (record.evidence || []).map(function (entry) {
        var parts = [
          entry.file + ":" + entry.line + ":" + entry.column,
          entry.specifier,
          entry.importKind,
          entry.proof,
          entry.adapter,
        ];
        if (entry.resolvedPath) parts.push(entry.resolvedPath);
        if (entry.note) parts.push(entry.note);
        return parts.join(" · ");
      }),
      t("graph.inspector.noEvidence"),
    );
    graphInspectorBody.appendChild(dl);
    var jump = document.createElement("button");
    jump.type = "button";
    jump.className = "control-button inspector-jump";
    jump.textContent = t("graph.inspector.jump");
    jump.addEventListener("click", function () {
      jumpToFinding(record.index);
    });
    graphInspectorBody.appendChild(jump);
  }

  function selectGraphNode(recordIndex, nodeKey) {
    graphState.selected = { recordIndex: recordIndex, nodeKey: nodeKey };
    updateSelectionClasses();
    updateInspector();
  }

  function findGraphNode(target) {
    var node = target;
    while (node && node !== graphSvg) {
      if (
        node.getAttribute &&
        node.getAttribute("data-node-key") !== null &&
        node.getAttribute("data-route-index") !== null
      ) {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function setGraphFilter(filter) {
    graphState.filter = filter || "all";
    graphState.page = 1;
    Array.prototype.forEach.call(graphFilterButtons, function (button) {
      var active = button.getAttribute("data-graph-filter") === graphState.filter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    renderGraph();
  }

  function renderGraph() {
    if (!graphSvg || !graphEdges || !graphNodes) return;
    var filtered = filteredGraphRecords();
    var pageSize = Math.max(1, Number(META.pageSize) || 8);
    var pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (graphState.page > pages) graphState.page = pages;
    if (graphState.page < 1) graphState.page = 1;
    var start = (graphState.page - 1) * pageSize;
    var pageRecords = filtered.slice(start, start + pageSize);
    if (graphState.selected) {
      var selectedVisible = pageRecords.some(function (record) {
        return record.index === graphState.selected.recordIndex;
      });
      if (!selectedVisible) graphState.selected = null;
    }
    clearElement(graphEdges);
    clearElement(graphNodes);
    var rowsCount = pageRecords.length;
    var height = Math.max(340, 76 + rowsCount * GRAPH_ROUTE_HEIGHT + 92);
    graphSvg.setAttribute("viewBox", "0 0 1000 " + String(height));
    graphSvg.style.aspectRatio = "1000 / " + String(height);
    pageRecords.forEach(function (record, index) {
      renderRoute(record, 86 + index * GRAPH_ROUTE_HEIGHT);
    });
    if (graphEmpty) graphEmpty.hidden = rowsCount !== 0;
    if (graphPageInfo) {
      graphPageInfo.textContent = t("graph.page.info", {
        page: graphState.page,
        pages: pages,
        total: filtered.length,
      });
    }
    if (graphPrev) graphPrev.disabled = graphState.page <= 1;
    if (graphNext) graphNext.disabled = graphState.page >= pages;
    applyGraphTransform();
    updateSelectionClasses();
    updateInspector();
  }

  function jumpToFinding(index) {
    setView("table");
    if (search) search.value = "";
    if (statusFilter) statusFilter.value = "all";
    applyFilters();
    var row = document.querySelector(
      'tr[data-finding-id="' + String(index) + '"][data-row-kind="finding"]',
    );
    if (!row) return;
    var detailRow = document.querySelector(
      'tr[data-finding-id="' + String(index) + '"][data-row-kind="detail"]',
    );
    if (detailRow) {
      var detail = detailRow.querySelector("details");
      if (detail) detail.open = true;
      updateExpandLabel();
    }
    var previous = document.querySelector(".finding-row--highlight");
    if (previous) previous.classList.remove("finding-row--highlight");
    row.classList.add("finding-row--highlight");
    if (typeof row.scrollIntoView === "function") {
      row.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  Array.prototype.forEach.call(graphFilterButtons, function (button) {
    button.addEventListener("click", function () {
      setGraphFilter(button.getAttribute("data-graph-filter") || "all");
    });
  });

  if (graphSearch) {
    graphSearch.addEventListener("input", function () {
      graphState.query = String(graphSearch.value || "").trim().toLowerCase();
      graphState.page = 1;
      renderGraph();
    });
  }

  if (graphPrev) {
    graphPrev.addEventListener("click", function () {
      graphState.page -= 1;
      renderGraph();
    });
  }
  if (graphNext) {
    graphNext.addEventListener("click", function () {
      graphState.page += 1;
      renderGraph();
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-graph-action]"), function (button) {
    button.addEventListener("click", function () {
      var action = button.getAttribute("data-graph-action");
      if (action === "fit") resetGraphView(false);
      else if (action === "zoom-in") zoomGraph(1.25);
      else if (action === "zoom-out") zoomGraph(0.8);
      else if (action === "reset") resetGraphView(true);
    });
  });

  if (graphSvg) {
    graphSvg.addEventListener(
      "wheel",
      function (event) {
        event.preventDefault();
        zoomGraph(event.deltaY < 0 ? 1.12 : 0.89);
      },
      { passive: false },
    );
    graphSvg.addEventListener("pointerdown", function (event) {
      if (typeof event.button === "number" && event.button !== 0) return;
      dragState = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        tx: graphPan.tx,
        ty: graphPan.ty,
        moved: false,
      };
      suppressGraphClick = false;
      if (graphSvg.setPointerCapture && event.pointerId !== undefined) {
        try {
          graphSvg.setPointerCapture(event.pointerId);
        } catch (error) {
          /* pointer capture is optional */
        }
      }
    });
    graphSvg.addEventListener("pointermove", function (event) {
      if (!dragState || event.pointerId !== dragState.id) return;
      var dx = event.clientX - dragState.startX;
      var dy = event.clientY - dragState.startY;
      if (!dragState.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      dragState.moved = true;
      suppressGraphClick = true;
      graphSvg.classList.add("is-panning");
      var rect = graphSvg.getBoundingClientRect();
      var box = String(graphSvg.getAttribute("viewBox") || "").split(/\\s+/);
      var viewHeight = box.length === 4 && Number(box[3]) > 0 ? Number(box[3]) : 360;
      var factorX = rect.width > 0 ? 1000 / rect.width : 1;
      var factorY = rect.height > 0 ? viewHeight / rect.height : 1;
      graphPan.tx = dragState.tx + dx * factorX;
      graphPan.ty = dragState.ty + dy * factorY;
      applyGraphTransform();
    });
    function endDrag(event) {
      if (!dragState) return;
      var moved = dragState.moved;
      dragState = null;
      graphSvg.classList.remove("is-panning");
      if (
        event &&
        event.pointerId !== undefined &&
        graphSvg.releasePointerCapture
      ) {
        try {
          graphSvg.releasePointerCapture(event.pointerId);
        } catch (error) {
          /* pointer capture is optional */
        }
      }
      if (moved) {
        window.setTimeout(function () {
          suppressGraphClick = false;
        }, 0);
      }
    }
    graphSvg.addEventListener("pointerup", endDrag);
    graphSvg.addEventListener("pointercancel", endDrag);
    graphSvg.addEventListener("click", function (event) {
      if (suppressGraphClick) {
        suppressGraphClick = false;
        return;
      }
      var node = findGraphNode(event.target);
      if (!node) return;
      selectGraphNode(Number(node.getAttribute("data-route-index")), node.getAttribute("data-node-key"));
    });
    graphSvg.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") return;
      var node = findGraphNode(event.target);
      if (!node) return;
      event.preventDefault();
      selectGraphNode(Number(node.getAttribute("data-route-index")), node.getAttribute("data-node-key"));
    });
  }

  function applyI18n() {
    root.setAttribute("lang", locale);
    eachNode("[data-i18n]", function (el) {
      el.textContent = t(el.getAttribute("data-i18n"), parseParams(el, "data-i18n-params"));
    });
    eachNode("[data-i18n-aria-label]", function (el) {
      el.setAttribute(
        "aria-label",
        t(el.getAttribute("data-i18n-aria-label"), parseParams(el, "data-i18n-params")),
      );
    });
    eachNode("[data-i18n-placeholder]", function (el) {
      el.setAttribute(
        "placeholder",
        t(el.getAttribute("data-i18n-placeholder"), parseParams(el, "data-i18n-params")),
      );
    });
    eachNode("[data-i18n-title]", function (el) {
      el.setAttribute(
        "title",
        t(el.getAttribute("data-i18n-title"), parseParams(el, "data-i18n-params")),
      );
    });
    eachNode("[data-lang]", function (button) {
      var active = button.getAttribute("data-lang") === locale;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    var title = META.title === null ? t("report.defaultTitle") : String(META.title);
    document.title =
      title + " · " + META.rootName + " · " + t("report.documentTitleSuffix");
    syncThemeLabel();
    applyFilters();
    updateExpandLabel();
    renderGraph();
  }

  function setLocale(next, persist) {
    if (next !== "en" && next !== "id") return;
    locale = next;
    if (persist) {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch (error) {
        /* storage can be blocked in private or embedded contexts */
      }
    }
    applyI18n();
  }

  eachNode("[data-lang]", function (button) {
    button.addEventListener("click", function () {
      setLocale(button.getAttribute("data-lang"), true);
    });
  });

  var storedLocale = null;
  try {
    storedLocale = window.localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    storedLocale = null;
  }
  if (storedLocale === "en" || storedLocale === "id") {
    locale = storedLocale;
  }

  setView("table");
  applyI18n();
})();
`;
}
