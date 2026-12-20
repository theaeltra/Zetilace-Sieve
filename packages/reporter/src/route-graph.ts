import type {
  DependencySection,
  EvidenceRecord,
  PackageUsageRecord,
  ProofStrength,
  SieveReport,
  UsageStatus,
} from "@zetilace/sieve-graph";
import { compareText } from "@zetilace/sieve-graph";

export interface RouteGraphWorkspace {
  name: string;
  path: string;
}

export interface RouteGraphEvidence {
  file: string;
  line: number;
  column: number;
  specifier: string;
  resolvedPath?: string;
  importKind: EvidenceRecord["importKind"];
  boundary: EvidenceRecord["boundary"];
  proof: ProofStrength;
  adapter: EvidenceRecord["adapter"];
  note?: string;
}

export interface RouteGraphRecord {
  index: number;
  workspace: string;
  packageName: string;
  declaredSections: DependencySection[];
  resolvedVersions: string[];
  status: UsageStatus;
  runtimeUsed: boolean;
  typeOnlyUsed: boolean;
  depth: number | null;
  direct: boolean;
  proof: string;
  evidence: RouteGraphEvidence[];
  shortestPaths: string[][];
  transitive: string[];
  cycle: boolean;
  cycleChains: string[][];
  duplicate: boolean;
  duplicateVersions: string[];
}

export interface RouteGraphDuplicate {
  name: string;
  versions: string[];
}

export interface RouteGraphData {
  rootName: string;
  workspaces: RouteGraphWorkspace[];
  records: RouteGraphRecord[];
  cycles: string[][];
  duplicates: RouteGraphDuplicate[];
}

function recordDepth(report: SieveReport, record: PackageUsageRecord): number | undefined {
  let minDepth: number | undefined;
  for (const node of report.graph.nodes) {
    if (node.name !== record.packageName) {
      continue;
    }
    if (record.resolvedVersions.length > 0 && !record.resolvedVersions.includes(node.version)) {
      continue;
    }
    if (minDepth === undefined || node.minDepth < minDepth) {
      minDepth = node.minDepth;
    }
  }
  for (const dependencyPath of record.shortestPaths) {
    if (dependencyPath.length === 0) {
      continue;
    }
    const pathDepth = dependencyPath.length - 1;
    if (minDepth === undefined || pathDepth < minDepth) {
      minDepth = pathDepth;
    }
  }
  return minDepth;
}

function proofLabel(record: PackageUsageRecord): string {
  const proofs = [...new Set(record.evidence.map((evidence) => evidence.proof))].sort(compareText);
  if (proofs.length > 0) {
    return proofs.join(" / ");
  }
  return record.status === "INDETERMINATE" ? "INDETERMINATE" : "—";
}

function transitiveNodes(shortestPaths: readonly (readonly string[])[]): string[] {
  const nodes = new Set<string>();
  for (const dependencyPath of shortestPaths) {
    for (const nodeId of dependencyPath.slice(2)) {
      nodes.add(nodeId);
    }
  }
  return [...nodes].sort(compareText);
}

function normalizedEvidence(evidence: EvidenceRecord): RouteGraphEvidence {
  return {
    file: evidence.file,
    line: evidence.line,
    column: evidence.column,
    specifier: evidence.specifier,
    ...(evidence.resolvedPath !== undefined ? { resolvedPath: evidence.resolvedPath } : {}),
    importKind: evidence.importKind,
    boundary: evidence.boundary,
    proof: evidence.proof,
    adapter: evidence.adapter,
    ...(evidence.note !== undefined ? { note: evidence.note } : {}),
  };
}

/**
 * Builds the deterministic, serializable dataset consumed by the offline
 * Route Graph. All source data is taken from an already normalized report; no
 * network, DOM, or browser-only API is used here.
 */
export function buildRouteGraphData(report: SieveReport): RouteGraphData {
  const workspaceByName = new Map<string, RouteGraphWorkspace>();
  for (const workspace of report.graph.workspaces) {
    workspaceByName.set(workspace.name, { name: workspace.name, path: workspace.path });
  }
  const missingUsageWorkspaces = new Set<string>();
  for (const record of report.usage) {
    if (!workspaceByName.has(record.workspace)) {
      missingUsageWorkspaces.add(record.workspace);
    }
  }
  for (const workspaceName of [...missingUsageWorkspaces].sort(compareText)) {
    workspaceByName.set(workspaceName, { name: workspaceName, path: "" });
  }
  const workspaces = [...workspaceByName.values()].sort(
    (a, b) => compareText(a.name, b.name) || compareText(a.path, b.path),
  );

  const cycles = report.graph.cycles.map((cycle) => [...cycle]);
  const duplicates = report.graph.duplicates
    .map((duplicate) => ({ name: duplicate.name, versions: [...duplicate.versions] }))
    .sort(
      (a, b) =>
        compareText(a.name, b.name) ||
        compareText(a.versions.join("\u0000"), b.versions.join("\u0000")),
    );

  const records: RouteGraphRecord[] = report.usage.map((record, index) => {
    const matchingNodeIds = new Set<string>();
    for (const node of report.graph.nodes) {
      if (node.name !== record.packageName) {
        continue;
      }
      if (record.resolvedVersions.length > 0 && !record.resolvedVersions.includes(node.version)) {
        continue;
      }
      matchingNodeIds.add(node.id);
    }
    for (const version of record.resolvedVersions) {
      matchingNodeIds.add(`${record.packageName}@${version}`);
    }
    const cycleChains = cycles
      .filter((cycle) => cycle.some((nodeId) => matchingNodeIds.has(nodeId)))
      .map((cycle) => [...cycle]);
    const duplicateEntry = duplicates.find((entry) => entry.name === record.packageName);
    const depth = recordDepth(report, record);
    return {
      index,
      workspace: record.workspace,
      packageName: record.packageName,
      declaredSections: [...record.declaredSections],
      resolvedVersions: [...record.resolvedVersions],
      status: record.status,
      runtimeUsed: record.runtimeUsed,
      typeOnlyUsed: record.typeOnlyUsed,
      depth: depth ?? null,
      direct: record.declaredSections.some((section) => section !== "transitive"),
      proof: proofLabel(record),
      evidence: record.evidence.map(normalizedEvidence),
      shortestPaths: record.shortestPaths.map((dependencyPath) => [...dependencyPath]),
      transitive: transitiveNodes(record.shortestPaths),
      cycle: cycleChains.length > 0,
      cycleChains,
      duplicate: duplicateEntry !== undefined,
      duplicateVersions:
        duplicateEntry !== undefined ? [...duplicateEntry.versions] : [...record.resolvedVersions],
    };
  });

  return {
    rootName: report.repository.rootName,
    workspaces,
    records,
    cycles,
    duplicates,
  };
}
