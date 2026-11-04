export interface Vp6Configuration {
  accountPlanId: number;
  configured: boolean;
  schemaName: string | null;
  branchId?: number | null;
  complete: boolean;
  enabled: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
  updatedByUserId?: number | string | null;
}
export interface Organization { schemaName: string; name: string }
export interface Branch {
  id: number;
  nome?: string | null;
  codigo?: string | null;
  label?: string | null;
  marca?: string | null;
  nome_dealernet?: string | null;
  ativo_integracao?: boolean | null;
}
export interface BranchPage {
  count: number;
  next: string | null;
  previous: string | null;
  total_pages?: number;
  results: Branch[];
}
export interface ConnectionTest {
  success: boolean;
  schemaName: string;
  organizationName: string;
  versionsCount: number;
  message: string;
  checkedAt: string;
}
export const configurationStatus = (value: Vp6Configuration) =>
  !value.configured ? "Não configurada" : !value.complete
    ? "Configuração incompleta" : value.enabled ? "Habilitada" : "Desabilitada";

export const branchLabel = (branch: Branch) =>
  branch.label || [branch.codigo, branch.nome].filter(Boolean).join(" — ") || String(branch.id);

export interface Vp6Draft { schemaName: string; branchId: number | null; enabled: boolean }
export function canSaveConfiguration(config: Vp6Configuration, draft: Vp6Draft) {
  if (!draft.schemaName) return false;
  const preservesLink = config.configured && draft.schemaName === config.schemaName && draft.branchId === (config.branchId ?? null);
  return (preservesLink && !draft.enabled) || (draft.branchId != null && draft.branchId > 0);
}

export const problemMessages: Record<string, string> = {
  AccountPlanVp6BranchRequired: "Selecione uma filial VP6 para concluir a configuração.",
  AccountPlanVp6BranchNotListed: "A filial não pertence ou não está disponível na empresa VP6 selecionada.",
  AccountPlanVp6SchemaNotListed: "A empresa VP6 não está disponível para o seu perfil.",
  AccountPlanVp6NotConfigured: "Ainda não existe configuração salva para este escopo.",
  AccountPlanVp6InvalidPagination: "Não foi possível consultar esta página de filiais.",
  AccountPlanVp6Conflict: "A configuração foi alterada por outro usuário. Cancele e reabra a configuração antes de salvar novamente.",
};

// Pagination stays on the authenticated MRP endpoint, never follows external URLs.
export async function collectBranches(
  fetchPage: (page: number) => Promise<BranchPage>,
  signal: AbortSignal,
): Promise<Branch[]> {
  const branches = new Map<number, Branch>();
  for (let page = 1; ; page++) {
    signal.throwIfAborted();
    const result = await fetchPage(page);
    signal.throwIfAborted();
    result.results.forEach(branch => branches.set(branch.id, branch));
    if (!result.next && page >= (result.total_pages ?? 1) && branches.size >= result.count) break;
    if (!result.results.length || page >= 1000) throw new Error("Não foi possível carregar todas as filiais. Tente novamente.");
  }
  return [...branches.values()];
}

export function integrationError(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") return "A consulta excedeu o tempo limite. Tente novamente.";
    if (error.code === "ERR_NETWORK") return "Não foi possível acessar o serviço. Verifique a conexão e tente novamente.";
  }
  return error instanceof Error ? error.message : "Não foi possível consultar a VP6. Tente novamente.";
}

// Scope permissions come from the same hierarchy used by CompanyNavigationDropdown.
export function hasEditPermission(permissionName?: string) {
  return ["admin", "administrador", "desenvolvedor", "gestor", "editor", "editar", "edicao", "proprietario"]
    .includes((permissionName ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
}

export type Vp6Request = <T>(id: number, path: string, signal: AbortSignal, method?: string, data?: unknown, params?: Record<string, number | string>) => Promise<T>;

export function createVp6Api(request: Vp6Request) {
  return {
    configuration: (id: number, signal: AbortSignal) => request<Vp6Configuration>(id, "", signal),
    organizations: (id: number, signal: AbortSignal) => request<Organization[]>(id, "/organizations", signal),
    branches: (id: number, schemaName: string, signal: AbortSignal) => collectBranches(page =>
      request<BranchPage>(id, "/branches", signal, "GET", undefined, { schemaName, page, page_size: 1000 }), signal),
    test: (id: number, schemaName: string, signal: AbortSignal) => request<ConnectionTest>(id, "/test", signal, "POST", { schemaName }),
    save: (id: number, draft: Vp6Draft, signal: AbortSignal) => request<Vp6Configuration>(id, "", signal, "PUT", {
      schemaName: draft.schemaName, branchId: draft.branchId, enabled: draft.enabled,
    }),
  };
}
