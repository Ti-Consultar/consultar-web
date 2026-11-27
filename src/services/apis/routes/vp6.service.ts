import { createDreApi, Vp6HttpError } from "../../../Features/Integrations/vp6Dre";
import { env } from "../../../config/env";
import { axiosInstanceWithToken } from "../config";
import { createVp6Api, problemMessages } from "../../../Features/Integrations/vp6";

async function request<T>(id: number, path: string, signal: AbortSignal, method = "GET", data?: unknown, params?: Record<string, number | string>) {
  // Handle integration errors here: a VP6 401 must never clear the MRP session.
  const response = await axiosInstanceWithToken.request<T>({
    url: `${env.api.mrp}/api/accountplans/${id}/integrations/vp6${path}`,
    method, data, params, signal, timeout: 30000, validateStatus: () => true,
  });
  if (response.status >= 400) {
    const body = response.data as { code?: string; title?: string; message?: string; detail?: string; issues?: import("../../../Features/Integrations/vp6Dre").Issue[]; extensions?: { code?: string; issues?: import("../../../Features/Integrations/vp6Dre").Issue[] } } | null;
    const code = body?.code ?? body?.extensions?.code;
    const fallback: Record<number, string> = {
      401: "Acesso não autorizado. Verifique sua sessão MRP ou o acesso à VP6.",
      403: "Você não tem permissão para esta operação ou acesso à empresa VP6.",
      404: "Configuração ou recurso não encontrado.",
      409: path.startsWith("/dre/mappings") ? "Os vínculos ou o contexto foram alterados. Sua edição foi preservada; recarregue para revisão." : "A configuração foi alterada. Reabra a modal antes de continuar.",
      422: path.startsWith("/dre/mappings") ? "Os vínculos possuem problemas. Revise as linhas sinalizadas." : "A empresa ou filial não está disponível para este vínculo.",
      502: "A VP6 está indisponível. Tente novamente.",
      503: "Serviço indisponível. Tente novamente.",
      504: "A consulta à VP6 excedeu o tempo limite.",
    };
    throw new Vp6HttpError((code && problemMessages[code]) || body?.detail || body?.message || body?.title || fallback[response.status] || "Não foi possível concluir a operação.", response.status, body?.issues ?? body?.extensions?.issues ?? []);
  }
  return response.data;
}

export const vp6Api = createVp6Api(request);

export const vp6DreApi = createDreApi(request);
