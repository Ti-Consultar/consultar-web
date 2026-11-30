import assert from "node:assert/strict";
import test from "node:test";
import { canRemoveSavedMappings, groupTree, mappingSources, createDreApi, issuesBySource, linkSources, mappingPayload, selectable, sourceKey } from "./vp6Dre.ts";
import type { DreNode, MappingState } from "./vp6Dre.ts";
import type { Vp6Request } from "./vp6.ts";
const node = (id: number, extra: Partial<DreNode> = {}): DreNode => ({ type: "CONTA", id, name: "Mesmo nome", code: "Mesmo código", children: [], referenceIds: [], ...extra });
const saved: MappingState = { accountPlanId: 42, contextKey: "server-context", contextChanged: false, integrationEnabled: true, revision: null, versao: null, visao: null, items: [] };
const query = { versao: 7, visao: "contabil", dataInicio: "2027-01-01", dataFim: "2027-12-01" };

test("remoção de vínculos salvos permite salvar sem carregar a árvore, incluindo limpar todos", () => {
  const items = [1, 2].map(sourceId => ({ sourceType: "SUBGRUPO", sourceId, destinationClassificationId: 801 }));
  const state = { ...saved, items };
  assert.equal(canRemoveSavedMappings(state, items.slice(1), query, query), true);
  assert.equal(canRemoveSavedMappings(state, [], query, query), true);
  assert.equal(canRemoveSavedMappings(state, items, query, query), false);
  assert.equal(canRemoveSavedMappings(null, [], query, query), false);
  assert.equal(canRemoveSavedMappings({ ...saved, items: [] }, [], query, query), false);
});

test("remoção não dispensa revisão de contexto, filtros, novas origens ou troca de destino", () => {
  const items = [1, 2].map(sourceId => ({ sourceType: "SUBGRUPO", sourceId, destinationClassificationId: 801 }));
  const state = { ...saved, items };
  assert.equal(canRemoveSavedMappings({ ...state, contextChanged: true }, [], query, query), false);
  for (const changed of [{ ...query, versao: 8 }, { ...query, visao: "gerencial" }, { ...query, dataInicio: "" }, { ...query, dataFim: "" }]) {
    assert.equal(canRemoveSavedMappings(state, [], changed, query), false);
  }
  assert.equal(canRemoveSavedMappings(state, [{ ...items[0], sourceId: 3 }], query, query), false);
  assert.equal(canRemoveSavedMappings(state, [{ ...items[0], sourceType: "GRUPO" }], query, query), false);
  assert.equal(canRemoveSavedMappings(state, [{ ...items[0], destinationClassificationId: 802 }], query, query), false);
});
test("only groups and subgroups with IDs can be selected, including parents with children", () => {
  assert.ok(selectable(node(1, { type: "GRUPO", children: [node(2)] })));
  assert.ok(selectable(node(2, { type: "SUBGRUPO", referenceIds: [3] })));
  for (const invalid of [node(1), node(1, { type: "INDICADOR" }), node(1, { type: "SUBTOTAL" }), node(1, { type: "GRUPO", id: null })]) assert.equal(selectable(invalid), false);
});

test("cascade preserves subgroup parents and excludes accounts, indicators and calculated nodes", () => {
  const structure = {
    groups: [
      node(10, { type: "GRUPO", children: [node(20, { type: "SUBGRUPO", children: [node(30)] }), node(31, { type: "INDICADOR" })] }),
      node(11, { type: "GRUPO", children: [node(21, { type: "SUBGRUPO" })] }),
    ],
    calculatedNodes: [node(40, { type: "INDICADOR" })], otherNodes: [node(50)],
  };
  const hierarchy = groupTree(structure);
  assert.deepEqual(hierarchy.map(n => [n.id, n.children?.map(child => child.id)]), [[10, [20]], [11, [21]]]);
  assert.deepEqual(hierarchy[0].children?.[0].children, []);
  assert.deepEqual(mappingSources(structure).map(n => [n.type, n.id]), [["GRUPO", 10], ["SUBGRUPO", 20], ["GRUPO", 11], ["SUBGRUPO", 21]]);
  assert.equal(structure.groups[0].children?.[0].children?.length, 1);
});
test("many subgroups share a destination; reassignment replaces only the same source identity", () => {
  const destination = { id: 801, name: "Nome personalizado", displayOrder: 1 };
  const sources = [1, 2].map(sourceId => ({ sourceType: "SUBGRUPO", sourceId, sourceName: "Duplicado", sourceCode: "Duplicado", destinationClassificationId: 0 }));
  const linked = linkSources([], sources, destination);
  assert.deepEqual(linked.map(i => i.destinationClassificationId), [801, 801]);
  const changed = linkSources(linked, [sources[0]], { ...destination, id: 802 });
  assert.equal(changed.length, 2);
  assert.deepEqual(changed.map(i => [sourceKey(i), i.destinationClassificationId]), [["SUBGRUPO:1", 802], ["SUBGRUPO:2", 801]]);
});
test("payload preserves every source independent of display; removal and clear use replacement PUT", () => {
  const items = [1, 2].map(sourceId => ({ sourceType: "SUBGRUPO", sourceId, destinationClassificationId: 801 }));
  assert.deepEqual(mappingPayload(saved, query, items).items, items);
  assert.equal(mappingPayload(saved, query, items).expectedRevision, null);
  assert.equal(mappingPayload({ ...saved, revision: "server-revision" }, query, items).expectedRevision, "server-revision");
  assert.equal(mappingPayload(saved, query, items).contextKey, "server-context");
  assert.deepEqual(mappingPayload(saved, query, items.slice(1)).items, [items[1]]);
  assert.deepEqual(mappingPayload(saved, query, []).items, []);
});
test("transport uses persisted destinations, optional paired snake case query dates and separate validation", async () => {
  const calls: Parameters<Vp6Request>[] = [];
  const request: Vp6Request = async <T>(...args: Parameters<Vp6Request>) => { calls.push(args); return saved as T; };
  const api = createDreApi(request), signal = new AbortController().signal;
  await api.destinations(42, signal);
  await api.structure(42, query, signal);
  await api.structure(42, { ...query, dataInicio: "", dataFim: "" }, signal);
  await api.validate(42, mappingPayload(saved, query, []), signal);
  assert.equal(calls[0][1], "/dre/mappings/destinations");
  assert.deepEqual(calls[1][5], { versao: 7, visao: "contabil", incluirContas: "true", data_inicio: query.dataInicio, data_fim: query.dataFim });
  assert.deepEqual(calls[2][5], { versao: 7, visao: "contabil", incluirContas: "true" });
  assert.equal(calls[3][1], "/dre/mappings/validate");
  assert.equal(calls[3][3], "POST");
  assert.ok(calls.every(call => call[0] === 42 && call[3] !== "PUT"));
  await api.save(42, mappingPayload(saved, query, []), signal);
  assert.equal(calls[4][3], "PUT");
  assert.deepEqual(calls[4][4], { ...query, contextKey: "server-context", expectedRevision: null, items: [] });
});

test("server issue indexes refer to the submitted order even when display order differs", () => {
  const submitted = [{ sourceType: "SUBGRUPO", sourceId: 200, destinationClassificationId: 1 }, { sourceType: "SUBGRUPO", sourceId: 100, destinationClassificationId: 1 }];
  assert.deepEqual(issuesBySource([{ code: "DuplicateSource", message: "Corrigir conta 100", itemIndex: 1 }, { code: "Context", message: "Revisar contexto" }], submitted), { "SUBGRUPO:100": ["Corrigir conta 100"], global: ["Revisar contexto"] });
});

test("optional dates are omitted from JSON instead of sending empty date strings", () => {
  const payload = mappingPayload(saved, { ...query, dataInicio: "", dataFim: "" }, []);
  assert.equal("dataInicio" in payload, false);
  assert.equal("dataFim" in payload, false);
});

test("group and subgroup with the same numeric ID remain independent in the payload", () => {
  const destination = { id: 1, name: "Classificação", displayOrder: 1 };
  const sources = ["GRUPO", "SUBGRUPO"].map(sourceType => ({ sourceType, sourceId: 10, destinationClassificationId: 1 }));
  const linked = linkSources([], sources, destination);
  assert.equal(linked.length, 2);
  assert.deepEqual(mappingPayload(saved, query, linked).items, sources);
});
