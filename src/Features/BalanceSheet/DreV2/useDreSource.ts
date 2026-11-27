import { useEffect, useState } from "react";
import type { DreV2Data, DreV2Source } from "../../../types/dreV2";
import { getDreV2 } from "../../../services/apis/routes/dreV2.service";
import { vp6Api, vp6DreApi } from "../../../services/apis/routes/vp6.service";
import { integrationError } from "../../Integrations/vp6";
import { dreErrorMessage, dreQueryKey, mappingPending } from "./source";

const EMPTY_DATA: DreV2Data = { periods: [], scenarios: [], rows: [] };
type ConfigurationState = { id: number; enabled: boolean; loading: boolean; error: string | null; pending: string | null };
type Result = { key: string; data: DreV2Data; error: string | null; loading: boolean };

export function useDreSource(id: number | null, year: number, active: boolean) {
  const [selection, setSelection] = useState<{ id: number | null; source: DreV2Source }>({ id, source: "mrp" });
  const [configuration, setConfiguration] = useState<ConfigurationState | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [revision, setRevision] = useState(0);
  const config = active && configuration?.id === id ? configuration : null;
  // Unknown configuration is not the same as disabled configuration.
  const source = selection.id === id && !(config && !config.loading && !config.error && !config.enabled)
    ? selection.source : "mrp";
  const key = dreQueryKey(id, year, source);

  useEffect(() => {
    if (!active || !id) return;
    const controller = new AbortController();
    setConfiguration({ id, enabled: false, loading: true, error: null, pending: null });
    void (async () => {
      let enabled = false;
      try {
        const value = await vp6Api.configuration(id, controller.signal);
        if (controller.signal.aborted) return;
        if (value.accountPlanId !== id) throw new Error("A configuração recebida não pertence ao plano selecionado.");
        enabled = value.configured && value.enabled;
        if (!enabled) setSelection({ id, source: "mrp" });
        setConfiguration({ id, enabled, loading: enabled, error: null, pending: null });
        if (enabled) {
          const mappings = await vp6DreApi.mappings(id, controller.signal);
          if (controller.signal.aborted) return;
          if (mappings.accountPlanId !== id) throw new Error("O de/para recebido não pertence ao plano selecionado.");
          setConfiguration({ id, enabled, loading: false, error: null, pending: mappingPending(mappings) });
        }
      } catch (error) {
        if (!controller.signal.aborted) setConfiguration({ id, enabled, loading: false, error: integrationError(error), pending: null });
      }
    })();
    return () => controller.abort();
  }, [id, active, revision]);

  useEffect(() => {
    if (!active || !id) return;
    const controller = new AbortController();
    setResult({ key, data: EMPTY_DATA, error: null, loading: true });
    getDreV2(id, year, source, controller.signal)
      .then(response => { if (!controller.signal.aborted) setResult({ key, data: response.data ?? EMPTY_DATA, error: null, loading: false }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ key, data: EMPTY_DATA, error: dreErrorMessage(error), loading: false }); });
    return () => controller.abort();
  }, [id, year, source, key, active, revision]);

  const current = active && result?.key === key ? result : null;
  return {
    source, key,
    setSource: (next: DreV2Source) => setSelection({ id, source: next }),
    data: current?.data ?? EMPTY_DATA,
    loading: !!id && (!current || current.loading),
    error: current?.error ?? null,
    enabled: config?.enabled ?? false,
    checking: !!id && (!config || config.loading),
    pending: config?.error ?? config?.pending ?? null,
    retry: () => { setResult(null); setRevision(value => value + 1); },
  };
}
