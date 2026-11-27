import assert from "node:assert/strict";
import test from "node:test";
import { createDreQueryApi } from "../DreV2/api.ts";
import { canShowDreDetails, dreErrorMessage, dreQueryKey, mappingPending } from "../DreV2/source.ts";
import { buildDreExport } from "../DreV2/export.ts";
import type { DreV2Data, DreV2Source } from "../../../types/dreV2";
import type { MappingState } from "../../Integrations/vp6Dre";

test("DRE e detalhes enviam plano, ano e origem no transporte MRP com cancelamento", async () => {
  for (const source of ["mrp", "vp6-budget", "vp6-full"] as DreV2Source[]) {
    const controller = new AbortController();
    const calls: { path: string; params: Record<string, string | number>; signal?: AbortSignal }[] = [];
    const api = createDreQueryApi(async <T>(path: string, options: { params: Record<string, string | number>; signal?: AbortSignal }) => {
      calls.push({ path, ...options });
      return { data: { data: [] } as T };
    });
    await api.query(20, 2026, source, controller.signal);
    await api.details("A/B", { accountPlanId: 20, year: 2026, source, scenario: "realizado", period: "01" }, controller.signal);
    assert.deepEqual(calls.map(call => call.path), ["/api/v2/dre", "/api/v2/dre/rows/A%2FB/details"]);
    assert.deepEqual(calls[0].params, { accountPlanId: 20, year: 2026, source });
    assert.deepEqual(calls[1].params, { accountPlanId: 20, year: 2026, source, scenario: "realizado", period: "01" });
    assert.ok(calls.every(call => call.signal === controller.signal));
    controller.abort();
    assert.ok(calls.every(call => call.signal?.aborted));
  }
});

test("falha VP6 não dispara uma segunda consulta com origem MRP", async () => {
  const calls: string[] = [];
  const failure = { response: { status: 422, data: { code: "Vp6DreMappingSourceOverlap", title: "Grupo e subgrupo sobrepostos." } } };
  const api = createDreQueryApi(async (_path, options) => { calls.push(String(options.params.source)); throw failure; });
  await assert.rejects(api.query(20, 2026, "vp6-full"), error => error === failure);
  assert.deepEqual(calls, ["vp6-full"]);
  assert.match(dreErrorMessage(failure), /Grupo e subgrupo sobrepostos.*Revise o de\/para/);
  assert.doesNotMatch(dreErrorMessage(failure), /conexão/);
});

test("a identidade dos resultados diferencia plano, ano e origem", () => {
  const keys = [dreQueryKey(20, 2026, "mrp"), dreQueryKey(21, 2026, "mrp"), dreQueryKey(20, 2025, "mrp"), dreQueryKey(20, 2026, "vp6-budget"), dreQueryKey(20, 2026, "vp6-full")];
  assert.equal(new Set(keys).size, 5);
});

test("somente cenários MRP disponibilizam lançamentos, respeitando available", () => {
  for (const scenario of ["realizado", "orcado", "rolling", "variacao"]) {
    assert.equal(canShowDreDetails("vp6-full", scenario, true), false);
    assert.equal(canShowDreDetails("vp6-budget", scenario, true), scenario === "realizado");
    assert.equal(canShowDreDetails("mrp", scenario, true), true);
    assert.equal(canShowDreDetails("mrp", scenario, false), false);
  }
});

test("verificação do de/para sinaliza contexto, lista vazia e destino indisponível", () => {
  const mapping = { contextChanged: false, items: [{ destinationAvailable: true }] } as MappingState;
  assert.equal(mappingPending(mapping), null);
  assert.match(mappingPending({ ...mapping, contextChanged: true })!, /contexto/);
  assert.match(mappingPending({ ...mapping, items: [] })!, /não está configurado/);
  assert.match(mappingPending({ ...mapping, items: [{ ...mapping.items[0], destinationAvailable: false }] })!, /indisponíveis/);
});

test("todos os erros de de/para orientam configuração; 502/503/504 identificam consulta externa", () => {
  for (const suffix of ["NotConfigured", "Disabled", "ContextChanged", "Conflict", "DestinationChanged", "UnsupportedDestination", "SourceNotFound", "AmbiguousSource", "AmbiguousReference", "InvalidHierarchy"]) {
    assert.match(dreErrorMessage({ response: { data: { code: `Vp6DreMapping${suffix}` } } }), /Revise o de\/para/);
  }
  for (const status of [502, 503, 504]) assert.match(dreErrorMessage({ response: { status } }), /consulta externa/);
});

test("exportação usa valores recebidos, preserva null e zero e respeita colunas e meses", () => {
  const data = {
    periods: [{ key: "01", label: "Jan", year: 2026, month: 1, type: "month", displayOrder: 1, columns: [
      { key: "realizado", label: "Realizado", displayOrder: 1 }, { key: "orcado", label: "Orçado", displayOrder: 2 },
    ] }],
    scenarios: [], rows: [{ code: "receita", name: "Receita", rowType: "classification", valueType: "currency", parentCode: null, expandable: false, source: { sourceType: "classification", totalizerId: null, classificationId: 1, sourceParentTotalizerId: null }, details: { available: false, counts: {} }, level: 0, displayOrder: 1, values: { realizado: { "01": 0 }, orcado: { "01": null } } }],
  } as DreV2Data;
  const full = buildDreExport(data, true, []);
  assert.equal(full.columns[1].accessor(full.rows[0]), 0);
  assert.equal(full.rows[0].values["orcado:01"], null);
  assert.equal(full.columns[2].accessor(full.rows[0]), "-");
  assert.equal(buildDreExport(data, false, []).columns.length, 2);
  assert.equal(buildDreExport(data, true, ["01"]).columns.length, 1);
  data.rows[0].values.orcado["01"] = 123;
  const budget = buildDreExport(data, true, []);
  assert.equal(budget.columns[2].accessor(budget.rows[0]), 123);
});
