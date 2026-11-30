import type { DreV2Source, DreV2DetailData } from "../../../types/dreV2";
import type { MappingState } from "../../Integrations/vp6Dre";

export const DRE_SOURCE_OPTIONS: { value: DreV2Source; label: string; description?: string }[] = [
  { value: "mrp", label: "Dados MRP" },
  { value: "vp6-budget", label: "Mostrar somente orçamento", description: "Orçamento VP6 e realizado MRP" },
  { value: "vp6-full", label: "Mostrar orçamento + realizado", description: "Orçamento e realizado VP6" },
];

export const dreQueryKey = (id: number | null, year: number, source: DreV2Source) => `${id}:${year}:${source}`;

export function mappingPending(mapping: MappingState): string | null {
  if (mapping.contextChanged) return "O contexto da VP6 mudou. Revise o de/para.";
  if (!mapping.items.length) return "O de/para da DRE não está configurado.";
  if (mapping.items.some(item => item.destinationAvailable === false)) return "Há destinos indisponíveis no de/para da DRE.";
  return null;
}

export function canShowDreDetails(source: DreV2Source, scenario: string, available: boolean) {
  return available && source !== "vp6-full" && (source === "mrp" || scenario === "realizado");
}

export function mergeDreDetails(embedded: DreV2DetailData = {}, fetched: DreV2DetailData = {}): DreV2DetailData {
  const merged = { ...embedded };
  Object.entries(fetched).forEach(([scenario, periods]) => {
    merged[scenario] = { ...embedded[scenario], ...periods };
  });
  return merged;
}

export function dreErrorMessage(error: unknown): string {
  const response = (error as { response?: { status?: number; data?: { code?: string; title?: string; detail?: string; extensions?: { code?: string } } } })?.response;
  const problem = response?.data;
  const code = problem?.code ?? problem?.extensions?.code;
  const message = problem?.detail || problem?.title;
  if (code?.startsWith("Vp6DreMapping")) {
    return `${message || "O de/para da DRE possui uma pendência de configuração."} Revise o de/para em Verificar integração.`;
  }
  if ([502, 503, 504].includes(response?.status ?? 0)) return message || "Falha na consulta externa à VP6. Tente novamente.";
  return message || (error instanceof Error ? error.message : "Não foi possível consultar a DRE. Tente novamente.");
}
