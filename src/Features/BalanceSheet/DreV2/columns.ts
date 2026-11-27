import type { DreV2Period, DreV2PeriodColumn } from "../../../types/dreV2";

export const HIDDEN_PERIODS_STORAGE_KEY = "dreV2Table.hiddenPeriods";
export const getPeriodColumns = (
  period: DreV2Period,
  showBudgetColumns: boolean,
): DreV2PeriodColumn[] => {
  const columns = [...(period.columns ?? [])].sort((a, b) => a.displayOrder - b.displayOrder);
  if (showBudgetColumns) return columns;

  const primaryKey = period.type === "rolling" ? "rolling" : "realizado";
  const primaryColumn = columns.find((column) => column.key === primaryKey);
  return primaryColumn ? [primaryColumn] : columns.slice(0, 1);
};

