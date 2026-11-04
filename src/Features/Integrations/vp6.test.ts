import assert from "node:assert/strict";
import test from "node:test";
import { branchLabel, canSaveConfiguration, collectBranches, configurationBranchIds, configurationStatus, createVp6Api, hasEditPermission, problemMessages } from "./vp6.ts";
import type { BranchPage, Vp6Configuration, Vp6Request } from "./vp6.ts";

const configured: Vp6Configuration = { accountPlanId: 123, configured: true, complete: true, schemaName: "Tenant_A", branchId: 4, enabled: true };
const page = (ids: number[], next: string | null = null, count = ids.length): BranchPage => ({ count, next, previous: null, results: ids.map(id => ({ id, codigo: `00${id}`, ativo_integracao: false })) });

test("persisted state gives incomplete configuration priority", () => {
  assert.equal(configurationStatus({ ...configured, configured: false }), "Não configurada");
  assert.equal(configurationStatus({ ...configured, complete: false }), "Configuração incompleta");
  assert.equal(configurationStatus(configured), "Habilitada");
  assert.equal(configurationStatus({ ...configured, enabled: false }), "Desabilitada");
});

test("branches are optional for new configurations, tenant changes and reactivation", () => {
  for (const enabled of [true, false]) {
    assert.equal(canSaveConfiguration({ schemaName: "Tenant_A", branchIds: [], enabled }), true);
    assert.equal(canSaveConfiguration({ schemaName: "Tenant_B", branchIds: [4, 5], enabled }), true);
  }
  assert.equal(canSaveConfiguration({ schemaName: " ", branchIds: [], enabled: true }), false);
  assert.equal(canSaveConfiguration({ schemaName: "Tenant_A", branchIds: [0], enabled: true }), false);
});

test("saved selections prefer branchIds and support legacy single branches", () => {
  assert.deepEqual(configurationBranchIds({ ...configured, branchIds: [4, 5] }), [4, 5]);
  assert.deepEqual(configurationBranchIds({ ...configured, branchIds: [] }), []);
  assert.deepEqual(configurationBranchIds(configured), [4]);
  assert.deepEqual(configurationBranchIds({ ...configured, branchId: null }), []);
});

test("all pages load without following external URLs or filtering inactive branches", async () => {
  const calls: number[] = [];
  const rows = await collectBranches(async index => { calls.push(index); return index === 1 ? page([1], "https://external.invalid/page2", 2) : page([4], null, 2); }, new AbortController().signal);
  assert.deepEqual(calls, [1, 2]);
  assert.equal(rows.find(row => row.id === configured.branchId)?.codigo, "004");
  assert.equal(branchLabel(rows[1]), "004");
});

test("empty list finishes; inconsistent pagination fails instead of silently losing rows", async () => {
  assert.deepEqual(await collectBranches(async () => page([]), new AbortController().signal), []);
  await assert.rejects(collectBranches(async () => page([], "next", 2), new AbortController().signal));
});

test("an old tenant response arriving after cancellation is rejected", async () => {
  const controller = new AbortController();
  let resolve!: (value: BranchPage) => void;
  const old = collectBranches(() => new Promise<BranchPage>(done => { resolve = done; }), controller.signal);
  const rejected = assert.rejects(old, { name: "AbortError" });
  controller.abort();
  const current = await collectBranches(async () => page([9]), new AbortController().signal);
  resolve(page([4]));
  await rejected;
  assert.deepEqual(current.map(item => item.id), [9]);
});

test("read and test do not save; branches send exact accountPlanId, schema and pagination", async () => {
  const calls: unknown[][] = [];
  const mock: Vp6Request = async <T>(...args: Parameters<Vp6Request>) => {
    calls.push(args);
    return (args[1] === "/branches" ? page([4]) : args[1] === "/test" ? { success: true, versionsCount: 0 } : configured) as T;
  };
  const api = createVp6Api(mock), signal = new AbortController().signal;
  await api.configuration(123, signal);
  await api.branches(123, "Tenant_A", signal);
  const result = await api.test(123, "Tenant_A", signal);
  assert.equal(result.success, true);
  assert.equal(result.versionsCount, 0);
  assert.equal(calls.some(call => call[3] === "PUT"), false);
  assert.equal(calls[1][0], 123);
  assert.deepEqual(calls[1][5], { schemaName: "Tenant_A", page: 1, page_size: 1000 });
});

test("save sends branchIds for multiple selections and an empty selection", async () => {
  const calls: unknown[][] = [];
  const api = createVp6Api(async <T>(...args: Parameters<Vp6Request>) => { calls.push(args); return configured as T; });
  const signal = new AbortController().signal;
  await api.save(123, { schemaName: "Tenant_A", branchIds: [4, 5], enabled: false }, signal);
  await api.save(123, { schemaName: "Tenant_A", branchIds: [], enabled: true }, signal);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call[3] === "PUT"));
  assert.deepEqual(calls[0][4], { schemaName: "Tenant_A", branchIds: [4, 5], enabled: false });
  assert.deepEqual(calls[1][4], { schemaName: "Tenant_A", branchIds: [], enabled: true });
});

test("read-only and unknown scope permissions do not allow editing", () => {
  assert.equal(hasEditPermission("Visualização"), false);
  assert.equal(hasEditPermission(undefined), false);
  assert.equal(hasEditPermission("Gestor"), true);
  assert.equal(hasEditPermission("Edição"), true);
});

test("conflict errors propagate without rewriting the caller's draft", async () => {
  const draft = { schemaName: "Tenant_A", branchIds: [4, 5], enabled: false };
  const api = createVp6Api(async () => { throw new Error(problemMessages.AccountPlanVp6Conflict); });
  await assert.rejects(api.save(123, draft, new AbortController().signal), /outro usuário/);
  assert.deepEqual(draft, { schemaName: "Tenant_A", branchIds: [4, 5], enabled: false });
});
