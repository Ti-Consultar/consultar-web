import type { DreV2DetailItem, DreV2Response, DreV2Source } from "../../../types/dreV2";

type DreGet = <T>(path: string, options: { params: Record<string, string | number>; signal?: AbortSignal }) => Promise<{ data: T }>;

export function createDreQueryApi(get: DreGet) {
  return {
    query: async (accountPlanId: number, year: number, source: DreV2Source = "mrp", signal?: AbortSignal) => {
      const response = await get<DreV2Response>("/api/v2/dre", { params: { accountPlanId, year, source }, signal });
      return response.data;
    },
    details: async (rowCode: string, params: { accountPlanId: number; year: number; scenario: string; period: string; source: DreV2Source }, signal: AbortSignal) => {
      const response = await get<{ data: DreV2DetailItem[] }>(`/api/v2/dre/rows/${encodeURIComponent(rowCode)}/details`, { params, signal });
      return response.data.data;
    },
  };
}
