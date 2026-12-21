import type {
  DependencySection,
  EvidenceRecord,
  PackageUsageRecord,
  ProofStrength,
  SieveReport,
  UsageStatus,
} from "@zetilace/sieve-graph";

/**
 * Environment-neutral Route Graph dataset builder for the browser client.
 * Mirrors `@zetilace/sieve-reporter`'s deterministic dataset without importing
 * the reporter runtime (or any Node built-in) into the browser bundle.
 */

export interface RouteGraphWorkspace {
  readonly name: string;
  readonly path: string;
}

export interface RouteGraphEvidence {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly specifier: string;
  readonly resolvedPath?: string;
  readonly importKind: EvidenceRecord["importKind"];
  readonly boundary: EvidenceRecord["boundary"];
  readonly proof: ProofStrength;
  readonly adapter: EvidenceRecord["adapter"];
  readonly note?: string;
}

export interface RouteGraphRecord {
  readonly index: number;
  readonly workspace: string;
  readonly packageName: string;
  readonly declaredSections: readonly DependencySection[];
  readonly resolvedVersions: readonly string[];
  readonly status: UsageStatus;
  readonly runtimeUsed: boolean;
  readonly typeOnlyUsed: boolean;
  readonly depth: number | null;
  readonly direct: boolean;
  readonly proof: string;
  readonly evidence: readonly RouteGraphEvidence[];
  readonly shortestPaths: readonly (readonly string[])[];
  readonly transitive: readonly string[];
  readonly cycle: boolean;
  readonly cycleChains: readonly (readonly string[])[];
  readonly duplicate: boolean;
  readonly duplicateVersions: readonly string[];
}

export interface RouteGraphDuplicate {
  readonly name: string;
  readonly versions: readonly string[];
}

export interface RouteGraphData {
  readonly rootName: string;
  readonly workspaces: readonly RouteGraphWorkspace[];
  readonly records: readonly RouteGraphRecord[];
  readonly cycles: readonly (readonly string[])[];
  readonly duplicates: readonly RouteGraphDuplicate[];
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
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

/** Builds the deterministic Route Graph dataset from a normalized report. */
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
    (left, right) => compareText(left.name, right.name) || compareText(left.path, right.path),
  );

  const cycles = report.graph.cycles.map((cycle) => [...cycle]);
  const duplicates = report.graph.duplicates
    .map((duplicate) => ({ name: duplicate.name, versions: [...duplicate.versions] }))
    .sort(
      (left, right) =>
        compareText(left.name, right.name) ||
        compareText(left.versions.join("\u0000"), right.versions.join("\u0000")),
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
