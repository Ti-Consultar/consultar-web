import {
  Alert,
  Button,
  LinearProgress,
  Box,
  Paper,
  Tab,
  Tabs,
} from "@mui/material";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useParams, useLocation, useSearchParams } from "react-router";
import { toast } from "sonner";
import { MainTemplate } from "../../../components/AppLayout";
import { ExportButton } from "../../../components/Button/ExportButton";
import { BudgetToggleButton } from "../../../components/Button/TableOptions";
import { ExportDialog } from "../../../components/ExportModal";
import CompanyNavigationDropdown from "../../../components/Inputs/CompanyNavigationDropdown";
import { TableValueVisualization } from "../../../components/Inputs/TableValueVisualization";
import YearPicker from "../../../components/Inputs/YearPicker";
import { useLoading } from "../../../contexts/LoadingProvider";
import { useYear } from "../../../contexts/YearContext";
import { getDropdownNavigation } from "../../../services/apis/routes/companies.service";
import { useDreSource } from "../DreV2/useDreSource";
import { DreSourceFilter, DreSourceStatus } from "../DreV2/SourceControls";
import { HIDDEN_PERIODS_STORAGE_KEY } from "../DreV2/columns";
import { buildDreExport } from "../DreV2/export";
import { getReclassifiedBalanceSheetV2 } from "../../../services/apis/routes/reclassifiedBalanceSheetV2.service";
import type { CompanyResponse } from "../../../types/companyDropdown";
import type {
  ReclassifiedBalanceSheetData,
  ReclassifiedBalanceSheetRow,
} from "../../../types/reclassifiedBalanceSheetV2";
import { useAccountPlanId } from "../../../utils/hooks/useAccountPlanId";
import { useBreadcrumb } from "../../../utils/hooks/useBreadcrumb";
import { useExportUtils } from "../../../utils/hooks/useExportUtils";
import { DreV2Table } from "../DreV2/table";
import { metricNature } from "./metricNature";
import { ReclassifiedBalanceSheetTables } from "./ReclassifiedBalanceSheetTables";
import {
  EMPTY_RECLASSIFIED_BALANCE_SHEET_DATA,
  FINANCIAL_STATEMENT_TABS,
  deriveReclassifiedRows,
  getScenarioColumns,
  sortByDisplayOrder,
} from "./reclassifiedBalanceSheet.utils";
import { Container, MainContainer, Title } from "./styles";

interface FinancialExportRow {
  name: string;
  values: Record<string, number | string | null | undefined>;
}

const BalancoReclassificado = () => {
  useBreadcrumb("financial-statements");

  const [searchParams, setSearchParams] = useSearchParams();
  const tabValue = searchParams.get("tab") === "dre" ? 3 : 1;
  const location = useLocation();
  const { year, setYear } = useYear();
  const { setLoading } = useLoading();
  const [reclassifiedData, setReclassifiedData] =
    useState<ReclassifiedBalanceSheetData>(
      EMPTY_RECLASSIFIED_BALANCE_SHEET_DATA,
    );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exportOpen, setExportMenuOpen] = useState(false);
  const [showBudgetColumns, setShowBudgetColumns] = useState(false);
  const [dropdownData, setDropdownData] = useState<CompanyResponse | null>(
    null,
  );
  const { groupId, companyid, subCompanyId } = useParams<{
    groupId: string;
    companyid?: string;
    subCompanyId?: string;
  }>();
  const navigate = useNavigate();
  const { exportPDF, exportCSV, exportExcel, exportPPTX } = useExportUtils();
  const { accountPlanId: resolvedPlanId, entityName, accountPlanContextKey } = useAccountPlanId({
    groupId,
    companyId: companyid,
    subCompanyId,
  });
  const scopeKey = `g:${groupId || 0}-c:${companyid || 0}-s:${subCompanyId || 0}`;
  const accountPlanId = accountPlanContextKey === scopeKey ? resolvedPlanId : null;
  const dre = useDreSource(accountPlanId, year, tabValue === 3);
  const dreV2Data = dre.data;
  const requestSequence = useRef(0);
  const setLoadingRef = useRef(setLoading);

  const periods = useMemo(
    () => sortByDisplayOrder(reclassifiedData.periods ?? []),
    [reclassifiedData.periods],
  );
  const scenarios = useMemo(
    () => sortByDisplayOrder(reclassifiedData.scenarios ?? []),
    [reclassifiedData.scenarios],
  );
  const { assetRows, liabilityRows, balanceDifferenceRow } = useMemo(
    () => deriveReclassifiedRows(reclassifiedData.rows ?? []),
    [reclassifiedData.rows],
  );

  useEffect(() => {
    setLoadingRef.current = setLoading;
  }, [setLoading]);

  useEffect(() => {
    const loadSetting = () => {
      setShowBudgetColumns(
        localStorage.getItem("showBudgetColumns") === "true",
      );
    };
    loadSetting();
    window.addEventListener("storage", loadSetting);
    return () => window.removeEventListener("storage", loadSetting);
  }, []);

  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    const fetchDropdown = async () => {
      try {
        const response = await getDropdownNavigation(Number(groupId));
        if (!cancelled) setDropdownData(response);
      } catch (error) {
        console.error("Erro ao buscar dropdown:", error);
      }
    };
    void fetchDropdown();
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  useEffect(() => {
    if (tabValue === 3) return;
    if (!accountPlanId) {
      setLoadError(null);
      setReclassifiedData(EMPTY_RECLASSIFIED_BALANCE_SHEET_DATA);
      return;
    }

    const currentRequest = ++requestSequence.current;
    const fetchData = async () => {
      setLoadError(null);
      setLoadingRef.current(
        true,
        "Buscando Balanço Contábil",
      );

      setReclassifiedData(EMPTY_RECLASSIFIED_BALANCE_SHEET_DATA);

      try {
        const response = await getReclassifiedBalanceSheetV2({
          accountPlanId,
          year,
          groupId: groupId ? Number(groupId) : undefined,
          companyId: companyid ? Number(companyid) : undefined,
          subCompanyId: subCompanyId ? Number(subCompanyId) : undefined,
        });
        if (requestSequence.current !== currentRequest) return;
        setReclassifiedData(
          response.data ?? EMPTY_RECLASSIFIED_BALANCE_SHEET_DATA,
        );
      } catch (error) {
        if (requestSequence.current !== currentRequest) return;
        console.error("Erro ao buscar demonstrações contábeis:", error);
        setLoadError("Ocorreu um erro ao tentar buscar os dados.");
        toast.error("Ocorreu um erro ao tentar buscar os dados");
      } finally {
        if (requestSequence.current === currentRequest) {
          setLoadingRef.current(false);
        }
      }
    };

    void fetchData();
    return () => {
      if (requestSequence.current === currentRequest) {
        requestSequence.current += 1;
        setLoadingRef.current(false);
      }
    };
  }, [
    accountPlanId,
    companyid,
    groupId,
    subCompanyId,
    tabValue,
    year,
  ]);

  const buildDreV2ExportData = () => {
    let hiddenPeriods: string[] = [];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(HIDDEN_PERIODS_STORAGE_KEY) ?? "[]");
      if (Array.isArray(saved)) hiddenPeriods = saved.filter((key): key is string => typeof key === "string");
    } catch { /* Use all periods when the saved visual filter is invalid. */ }
    return buildDreExport(dreV2Data, showBudgetColumns, hiddenPeriods);
  };

  const buildReclassifiedExportData = () => {
    const exportScenarios = getScenarioColumns(scenarios, showBudgetColumns);
    const columns = [
      {
        label: "Conta / Classificação",
        accessor: (row: FinancialExportRow) => row.name,
      },
      ...periods.flatMap((period) =>
        exportScenarios.map((scenario) => {
          const key = `${scenario.key}:${period.key}`;
          return {
            label: showBudgetColumns
              ? `${period.label} - ${scenario.label}`
              : period.label,
            accessor: (row: FinancialExportRow) => row.values[key] ?? "-",
          };
        }),
      ),
    ];

    const statementRows = (
      title: string,
      rows: ReclassifiedBalanceSheetRow[],
    ): FinancialExportRow[] => [
      { name: title, values: {} },
      ...rows.map((row) => ({
        name: `${"   ".repeat(row.level ?? 0)}${row.name}`,
        values: Object.fromEntries(
          periods.flatMap((period) =>
            exportScenarios.map((scenario) => [
              `${scenario.key}:${period.key}`,
              row.values?.[scenario.key]?.[period.key],
            ]),
          ),
        ),
      })),
    ];

    return {
      columns,
      rows: [
        ...statementRows("ATIVO", assetRows),
        ...statementRows("PASSIVO", liabilityRows),
      ],
    };
  };

  const handleExport = (format: string) => {
    const hasData =
      tabValue === 3 ? dreV2Data.rows.length > 0 : reclassifiedData.rows.length > 0;
    if (!hasData) {
      toast.warning("Nenhum dado para exportar");
      return;
    }

    const { columns, rows } =
      tabValue === 3
        ? buildDreV2ExportData()
        : buildReclassifiedExportData();
    const fileName = `demonstracoes-${entityName}-${year}${tabValue === 3 ? `-${dre.source}` : ""}`;
    switch (format) {
      case "PDF":
        exportPDF(rows, columns, fileName, "landscape");
        break;
      case "CSV":
        exportCSV(rows, columns, fileName);
        break;
      case "EXCEL":
        exportExcel(rows, columns, fileName);
        break;
      case "PPT":
        exportPPTX(rows, columns, fileName);
        break;
    }
  };

  const selectedId = subCompanyId
    ? Number(subCompanyId)
    : companyid
      ? Number(companyid)
      : Number(groupId);

  return (
    <MainTemplate>
      <MainContainer>
        <Paper elevation={0} sx={{ borderRadius: 3, p: 2 }}>
          <Title>Demonstrações Contábeis</Title>
          <Box
            sx={{
              borderBottom: "1px solid",
              borderColor: "divider",
              width: "100%",
              mb: 3,
            }}
          >
            <Tabs
              value={tabValue}
              onChange={(_event, value: number) => setSearchParams(previous => {
                const next = new URLSearchParams(previous);
                if (value === 3) next.set("tab", "dre"); else next.delete("tab");
                return next;
              }, { replace: true })}
              aria-label="Abas de demonstrações contábeis"
              textColor="primary"
              indicatorColor="primary"
              sx={{
                "& .MuiTabs-indicator": {
                  backgroundColor: "var(--neutral-700)",
                },
              }}
            >
              {FINANCIAL_STATEMENT_TABS.map((tab) => (
                <Tab
                  key={tab.value}
                  label={tab.label}
                  value={tab.value}
                  sx={{
                    color: "var(--neutral-700)",
                    fontWeight: "bold",
                    "&.Mui-selected": { color: "var(--neutral-700)" },
                  }}
                />
              ))}
            </Tabs>
          </Box>

          <Box display="flex" justifyContent="space-between" gap={2}>
            <Box display="flex" gap={2} alignItems="center" mb={2} flexWrap="wrap">
              {dropdownData && (
                <Box sx={{ minWidth: 260 }}>
                  <CompanyNavigationDropdown
                    data={dropdownData.data}
                    selectedId={selectedId}
                    onChange={({ id, type, parentId }) => {
                      if (type === "group")
                        return navigate(`/grupos/${id}/demonstracoes-contabeis${tabValue === 3 ? "?tab=dre" : ""}`);
                      if (type === "filial")
                        return navigate(
                          `/grupos/${groupId}/empresas/${id}/demonstracoes-contabeis${tabValue === 3 ? "?tab=dre" : ""}`,
                        );
                      if (type === "sub")
                        return navigate(
                          `/grupos/${groupId}/empresas/${parentId ?? companyid}/filiais/${id}/demonstracoes-contabeis${tabValue === 3 ? "?tab=dre" : ""}`,
                        );
                    }}
                  />
                </Box>
              )}
              <YearPicker year={year} onChange={setYear} />
              <TableValueVisualization />
              {tabValue === 3 && (dre.enabled || dre.source !== "mrp") && <DreSourceFilter source={dre.source} onChange={dre.setSource} />}
              <ExportButton onClick={() => setExportMenuOpen(true)} />
            </Box>
            <Box display="flex" flexDirection="column" alignItems="flex-end" gap={1}>
            <BudgetToggleButton
              showBudgetColumns={showBudgetColumns}
              setShowBudgetColumns={setShowBudgetColumns}
            />
            {tabValue === 3 && <DreSourceStatus {...dre}
              onVerify={() => navigate(location.pathname.replace(/demonstracoes-contabeis\/?$/, "integracoes"))}
              onRetry={dre.retry} />}
            </Box>
          </Box>

          <Container>
            {tabValue === 3 && dre.loading && <LinearProgress aria-label="Carregando DRE" sx={{ width: "100%" }} />}
            {(tabValue === 3 ? dre.error : loadError) ? (
              <Alert severity="error" sx={{ width: "100%" }} action={tabValue === 3 ? <Button onClick={dre.retry}>Tentar novamente</Button> : undefined}>
                {tabValue === 3 ? dre.error : loadError}
              </Alert>
            ) : !accountPlanId ? (
              <Alert severity="warning" sx={{ width: "100%" }}>
                Plano de contas não encontrado.
              </Alert>
            ) : tabValue === 3 ? (
              <DreV2Table
                data={dreV2Data}
                source={dre.source}
                accountPlanId={accountPlanId}
                year={year}
                queryKey={dre.key}
                showBudgetColumns={showBudgetColumns}
                metricNature={metricNature}
              />
            ) : (
              <ReclassifiedBalanceSheetTables
                assetRows={assetRows}
                liabilityRows={liabilityRows}
                balanceDifferenceRow={balanceDifferenceRow}
                periods={periods}
                scenarios={scenarios}
                showBudgetColumns={showBudgetColumns}
              />
            )}
          </Container>
        </Paper>
      </MainContainer>
      <ExportDialog
        open={exportOpen}
        onClose={() => setExportMenuOpen(false)}
        hasChart={false}
        onExport={handleExport}
      />
    </MainTemplate>
  );
};

export default BalancoReclassificado;
