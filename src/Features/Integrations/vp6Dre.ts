import type { Vp6Request } from "./vp6";
export interface DreNode { type: string; id: number | null; name: string; code?: string | null; children?: DreNode[]; referenceIds?: number[] }
export interface DreStructure { groups: DreNode[]; calculatedNodes: DreNode[]; otherNodes: DreNode[] }
export interface Destination { id: number; name: string; displayOrder: number; totalizerId?: number | null; totalizerName?: string | null }
export interface Mapping { sourceType: string; sourceId: number; sourceName?: string; sourceCode?: string | null; destinationClassificationId: number; destinationName?: string; destinationAvailable?: boolean }
export interface MappingState { accountPlanId: number; contextKey: string; contextChanged: boolean; integrationEnabled: boolean; revision: string | number | null; versao: number | null; visao: string | null; dataInicio?: string | null; dataFim?: string | null; items: Mapping[] }
export interface Query { versao: number; visao: string; dataInicio: string; dataFim: string }
export interface Issue { code: string; message: string; itemIndex?: number }
export interface Validation { valid: boolean; issues: Issue[] }
export interface MappingPayload extends Omit<Query, "dataInicio" | "dataFim"> { dataInicio?: string; dataFim?: string; expectedRevision: MappingState["revision"]; contextKey: string; items: Pick<Mapping, "sourceType" | "sourceId" | "destinationClassificationId">[] }
export class Vp6HttpError extends Error {
  status: number;
  issues: Issue[];
  constructor(message: string, status: number, issues: Issue[] = []) { super(message); this.status = status; this.issues = issues; }
}
export const sourceKey = (item: { sourceType: string; sourceId: number }) => `${item.sourceType}:${item.sourceId}`;

// Removing persisted links does not require fetching the external source tree.
// New links, reassignment and context/query changes still require that review.
export function canRemoveSavedMappings(saved: MappingState | null, items: Mapping[], query: Query, baseline: Query): boolean {
  if (!saved || saved.contextChanged || items.length >= saved.items.length) return false;
  if (query.versao !== baseline.versao || query.visao !== baseline.visao ||
    query.dataInicio !== baseline.dataInicio || query.dataFim !== baseline.dataFim) return false;
  const originals = new Map(saved.items.map(item => [sourceKey(item), item.destinationClassificationId]));
  return items.every(item => originals.get(sourceKey(item)) === item.destinationClassificationId);
}
export const isMappingType = (type: string) => type === "GRUPO" || type === "SUBGRUPO";
export const selectable = (node: DreNode) => isMappingType(node.type) && node.id != null;
// Preserve the server hierarchy: subgroups never become independent root options.
export function groupTree(structure: DreStructure): DreNode[] {
  const prune = (nodes: DreNode[]): DreNode[] => nodes.filter(node => isMappingType(node.type))
    .map(node => ({ ...node, children: prune(node.children ?? []) }));
  return prune(structure.groups);
}
export function mappingSources(structure: DreStructure): DreNode[] {
  const result = new Map<string, DreNode>();
  const walk = (nodes: DreNode[]) => nodes.forEach(node => { if (selectable(node)) result.set(`${node.type}:${node.id}`, node); walk(node.children ?? []); });
  walk(groupTree(structure));
  return [...result.values()];
}
export function linkSources(items: Mapping[], sources: Mapping[], destination: Destination): Mapping[] {
  const result = new Map(items.map(item => [sourceKey(item), item]));
  sources.forEach(item => result.set(sourceKey(item), { ...item, destinationClassificationId: destination.id, destinationName: destination.name, destinationAvailable: true }));
  return [...result.values()];
}
export function mappingPayload(saved: MappingState, query: Query, items: Mapping[]): MappingPayload {
  return { versao: query.versao, visao: query.visao, ...(query.dataInicio && query.dataFim ? { dataInicio: query.dataInicio, dataFim: query.dataFim } : {}), expectedRevision: saved.revision, contextKey: saved.contextKey, items: items.map(({ sourceType, sourceId, destinationClassificationId }) => ({ sourceType, sourceId, destinationClassificationId })) };
}
export const createDreApi = (request: Vp6Request) => ({
  mappings: (id: number, signal: AbortSignal) => request<MappingState>(id, "/dre/mappings", signal),
  destinations: (id: number, signal: AbortSignal) => request<Destination[]>(id, "/dre/mappings/destinations", signal),
  structure: (id: number, query: Query, signal: AbortSignal) => request<DreStructure>(id, "/dre/structure", signal, "GET", undefined, { versao: query.versao, visao: query.visao, incluirContas: "true", ...(query.dataInicio && query.dataFim ? { data_inicio: query.dataInicio, data_fim: query.dataFim } : {}) }),
  validate: (id: number, payload: MappingPayload, signal: AbortSignal) => request<Validation>(id, "/dre/mappings/validate", signal, "POST", payload),
  save: (id: number, payload: MappingPayload, signal: AbortSignal) => request<MappingState>(id, "/dre/mappings", signal, "PUT", payload),
});


// Resolve server indexes against the submitted snapshot, never the sorted/filtered UI.
export function issuesBySource(issues: Issue[], submitted: MappingPayload["items"]): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  issues.forEach(issue => {
    const item = issue.itemIndex == null ? undefined : submitted[issue.itemIndex];
    const key = item ? sourceKey(item) : "global";
    (result[key] ??= []).push(issue.message);
  });
  return result;
}
