import { useEffect, useRef, useState } from "react";
import type { DreV2DetailData, DreV2Period, DreV2Row, DreV2Source } from "../../../types/dreV2";
import { getDreV2Details } from "../../../services/apis/routes/dreV2.service";
import { canShowDreDetails, dreErrorMessage } from "./source";
import { getPeriodColumns } from "./columns";

export function useDreDetails(rows: DreV2Row[], periods: DreV2Period[], expandedRows: Set<string>, showBudget: boolean,
  source: DreV2Source, id: number | undefined, year: number | undefined, queryKey: string) {
  const cache = useRef<{ key: string; dataRows: DreV2Row[]; rows: Record<string, DreV2DetailData> }>({ key: "", dataRows: [], rows: {} });
  const [result, setResult] = useState<{ key: string; dataRows: DreV2Row[]; rows: Record<string, DreV2DetailData>; error: string | null; loading: boolean } | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (cache.current.key !== queryKey || cache.current.dataRows !== rows) cache.current = { key: queryKey, dataRows: rows, rows: {} };
    if (!id || !year) return;
    const controller = new AbortController();
    const snapshot = cache.current;
    const requests: Promise<void>[] = [];
    const next = structuredClone(snapshot.rows);
    rows.filter(row => expandedRows.has(row.code)).forEach(row => {
      periods.forEach(period => getPeriodColumns(period, showBudget).forEach(column => {
        if (!canShowDreDetails(source, column.key, row.details.available)) return;
        if (row.details.data?.[column.key]?.[period.key] !== undefined || next[row.code]?.[column.key]?.[period.key] !== undefined) return;
        if (!(row.details.counts?.[column.key]?.[period.key] > 0)) return;
        requests.push(getDreV2Details(row.code, { accountPlanId: id, year, source, scenario: column.key, period: period.key }, controller.signal)
          .then(items => {
            ((next[row.code] ??= {})[column.key] ??= {})[period.key] = items;
          }));
      }));
    });
    if (requests.length) {
      setResult({ key: queryKey, dataRows: rows, rows: snapshot.rows, error: null, loading: true });
      Promise.all(requests).then(() => {
        if (controller.signal.aborted) return;
        cache.current = { key: queryKey, dataRows: rows, rows: next };
        setResult({ key: queryKey, dataRows: rows, rows: next, error: null, loading: false });
      }).catch(error => {
        if (!controller.signal.aborted) setResult({ key: queryKey, dataRows: rows, rows: snapshot.rows, error: dreErrorMessage(error), loading: false });
      });
    } else {
      setResult({ key: queryKey, dataRows: rows, rows: snapshot.rows, error: null, loading: false });
    }
    return () => controller.abort();
  }, [rows, periods, expandedRows, showBudget, source, id, year, queryKey, revision]);
  const current = result?.key === queryKey && result.dataRows === rows ? result : null;
  return { rows: current?.rows ?? {}, error: current?.error, loading: current?.loading, retry: () => setRevision(value => value + 1) };
}
