import type { DreV2Data } from "../../../types/dreV2";
import { getPeriodColumns } from "./columns.ts";

interface ExportRow { name: string; values: Record<string, number | string | null | undefined> }

export function buildDreExport(data: DreV2Data, showBudgetColumns: boolean, hiddenPeriods: string[]) {
  const periods = [...data.periods].sort((a, b) => a.displayOrder - b.displayOrder)
    .sort((a, b) => Number(a.type === "rolling") - Number(b.type === "rolling"))
    .filter(period => !hiddenPeriods.includes(period.key));
  const columns = [
    { label: "Conta / Classificação", accessor: (row: ExportRow) => row.name },
    ...periods.flatMap(period => getPeriodColumns(period, showBudgetColumns).map(column => ({
      label: `${period.label} - ${column.label}`,
      accessor: (row: ExportRow) => row.values[`${column.key}:${period.key}`] ?? "-",
    }))),
  ];
  const rows = [...data.rows].sort((a, b) => a.displayOrder - b.displayOrder).map(row => ({
    name: `${"   ".repeat(row.level)}${row.name}`,
    values: Object.fromEntries(periods.flatMap(period => getPeriodColumns(period, showBudgetColumns)
      .map(column => [`${column.key}:${period.key}`, row.values[column.key]?.[period.key]]))),
  }));
  return { columns, rows };
}
