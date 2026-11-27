import Vp6DreMappings from "./Vp6DreMappings";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Alert, Autocomplete, Box, Button, Card, CardActionArea, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, Switch, TextField, Typography } from "@mui/material";
import SyncAltOutlinedIcon from "@mui/icons-material/SyncAltOutlined";
import vp6Logo from "../../assets/images/integrations/vp6-logo.png";
import { toast } from "sonner";
import { MainTemplate } from "../../components/AppLayout";
import { useAccountPlanId } from "../../utils/hooks/useAccountPlanId";
import { usePermission } from "../../contexts/PermissionsContext";
import { useMainContext } from "../../contexts/mainContext";
import { getBreadcrumb } from "../../services/apis/routes/breadcrumb.service";
import { getDropdownNavigation } from "../../services/apis/routes/companies.service";
import CompanyNavigationDropdown from "../../components/Inputs/CompanyNavigationDropdown";
import type { CompanyResponse } from "../../types/companyDropdown";
import { vp6Api } from "../../services/apis/routes/vp6.service";
import { branchLabel, canSaveConfiguration, configurationBranchIds, configurationStatus, hasEditPermission, integrationError } from "./vp6";
import type { Branch, ConnectionTest, Organization, Vp6Configuration } from "./vp6";
import { MainContainer, Title } from "../Params/styles";
import { useUnsavedChanges } from "./useUnsavedChanges";

function Vp6Modal({ config, name, editable, onClose, onSaved }: {
  config: Vp6Configuration; name: string; editable: boolean;
  onClose: () => void; onSaved: (config: Vp6Configuration) => void;
}) {
  const [schema, setSchema] = useState(config.schemaName ?? "");
  const persistedBranchIds = configurationBranchIds(config);
  const [branchIds, setBranchIds] = useState<number[]>(persistedBranchIds);
  const [enabled, setEnabled] = useState(config.enabled);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [orgLoading, setOrgLoading] = useState(false);
  const [branchLoading, setBranchLoading] = useState(false);
  const [orgError, setOrgError] = useState("");
  const [branchError, setBranchError] = useState("");
  const [actionError, setActionError] = useState("");
  const [retryOrganizations, setRetryOrganizations] = useState(0);
  const [retryBranches, setRetryBranches] = useState(0);
  const [test, setTest] = useState<ConnectionTest | null>(null);
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const action = useRef<AbortController | null>(null);
  const dirty = schema !== (config.schemaName ?? "") || (branchIds.length !== persistedBranchIds.length || branchIds.some(id => !persistedBranchIds.includes(id))) || enabled !== config.enabled;
  const validDraft = canSaveConfiguration({ schemaName: schema, branchIds, enabled });
  useUnsavedChanges(dirty, busy === "save");

  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    if (!editable) return;
    const controller = new AbortController();
    setOrgLoading(true); setOrgError("");
    vp6Api.organizations(config.accountPlanId, controller.signal)
      .then(value => { if (!controller.signal.aborted) setOrganizations(value); })
      .catch(error => { if (!controller.signal.aborted) setOrgError(integrationError(error)); })
      .finally(() => { if (!controller.signal.aborted) setOrgLoading(false); });
    return () => controller.abort();
  }, [config.accountPlanId, editable, retryOrganizations]);
  useEffect(() => {
    setBranches([]); setBranchError(""); setBranchLoading(false);
    if (!editable || !schema) return;
    const controller = new AbortController();
    setBranchLoading(true);
    vp6Api.branches(config.accountPlanId, schema, controller.signal)
      .then(value => { if (!controller.signal.aborted) setBranches(value); })
      .catch(error => { if (!controller.signal.aborted) setBranchError(integrationError(error)); })
      .finally(() => { if (!controller.signal.aborted) setBranchLoading(false); });
    return () => controller.abort();
  }, [config.accountPlanId, schema, editable, retryBranches]);

  const close = () => {
    if (busy === "save") return;
    if (!dirty || window.confirm("Descartar as alterações não salvas?")) onClose();
  };
  const changeSchema = (value: string) => {
    if (value === schema) return;
    action.current?.abort(); action.current = null; setBusy(null);
    setSchema(value); setBranchIds([]); setBranches([]); setTest(null); setActionError("");
  };
  const run = async (kind: "test" | "save") => {
    if (action.current || !editable || (kind === "save" && !validDraft)) return;
    const controller = new AbortController(); action.current = controller;
    setBusy(kind); setActionError("");
    if (kind === "test") setTest(null);
    try {
      if (kind === "test") {
        const result = await vp6Api.test(config.accountPlanId, schema, controller.signal);
        if (!controller.signal.aborted) setTest(result);
      } else {
        const result = await vp6Api.save(config.accountPlanId, { schemaName: schema, branchIds, enabled }, controller.signal);
        if (result.accountPlanId !== config.accountPlanId) throw new Error("A resposta não pertence ao escopo selecionado.");
        if (!controller.signal.aborted) { onSaved(result); toast.success("Configuração VP6 salva com sucesso."); }
      }
    } catch (error) {
      if (!controller.signal.aborted) setActionError(integrationError(error));
    } finally { if (!controller.signal.aborted) { action.current = null; setBusy(null); } }
  };
  const organization = organizations.find(item => item.schemaName === schema) ?? (schema ? { schemaName: schema, name: schema } : null);
  const selectedBranches = branchIds.map(id => branches.find(item => item.id === id) ?? { id, label: `Filial ${id}` });
  return <Dialog open onClose={close} fullWidth maxWidth="sm" aria-labelledby="vp6-title">
    <DialogTitle id="vp6-title">Integração VP6 concessionárias</DialogTitle>
    <DialogContent dividers><Stack spacing={3}>
      <Box><Typography variant="inherit">Empresa ou escopo MRP</Typography><Typography>{name}</Typography></Box>
      {!editable && <Alert severity="info">Você pode consultar a configuração persistida. A edição exige permissão no escopo.</Alert>}
      <Autocomplete options={organizations} value={organization} loading={orgLoading} disabled={!editable || busy === "save"}
        getOptionLabel={item => item.name} isOptionEqualToValue={(a, b) => a.schemaName === b.schemaName}
        filterOptions={(items, state) => items.filter(item => `${item.name} ${item.schemaName}`.toLocaleLowerCase().includes(state.inputValue.toLocaleLowerCase()))}
        onChange={(_, value) => changeSchema(value?.schemaName ?? "")}
        noOptionsText="Nenhuma empresa disponível"
        renderOption={(props, item) => <li {...props} key={item.schemaName}><Box>{item.name}<Typography variant="caption" display="block">{item.schemaName}</Typography></Box></li>}
        renderInput={params => <TextField {...params} label="Empresa na VP6" helperText={schema || "Selecione a empresa na VP6."} />} />
      {orgLoading && <Stack direction="row" spacing={1}><CircularProgress size={18} /><Typography>Carregando empresas…</Typography></Stack>}
      {editable && (orgError || (!orgLoading && !organizations.length)) && <Alert severity={orgError ? "error" : "info"} action={<Button onClick={() => setRetryOrganizations(n => n + 1)}>Tentar novamente</Button>}>{orgError || "Nenhuma organização disponível."}</Alert>}
      <Autocomplete multiple disableCloseOnSelect options={branches} value={selectedBranches} loading={branchLoading} disabled={!editable || !schema || branchLoading || !!branchError || busy === "save"}
        getOptionLabel={branchLabel} isOptionEqualToValue={(a, b) => a.id === b.id}
        onChange={(_, value) => { setBranchIds(value.map(item => item.id)); setTest(null); }} noOptionsText="Nenhuma filial disponível"
        renderInput={params => <TextField {...params} label="Filiais" />} />
      {branchLoading && <Stack direction="row" spacing={1}><CircularProgress size={18} /><Typography>Carregando filiais…</Typography></Stack>}
      {branchError && <Alert severity="error" action={<Button onClick={() => setRetryBranches(n => n + 1)}>Tentar novamente</Button>}>{branchError}</Alert>}
      {editable && !!schema && !branchLoading && !branchError && (!branches.length || (schema === config.schemaName && persistedBranchIds.some(id => !branches.some(item => item.id === id)))) && <Alert severity="warning">{!branches.length ? "Nenhuma filial disponível." : "Uma ou mais filiais salvas não estão disponíveis. A seleção foi mantida."}</Alert>}
      <Box><FormControlLabel control={<Switch checked={enabled} disabled={!editable || busy === "save"} onChange={(_, value) => setEnabled(value)} />} label="Habilitar integração" /></Box>
      {editable && <Button variant="outlined" disabled={!schema || !!busy} onClick={() => void run("test")}>{busy === "test" ? "Testando conexão…" : "Testar conexão"}</Button>}
      {test && <Alert severity={test.success ? "success" : "error"}><Typography>{test.message}</Typography><Typography variant="caption">{new Date(test.checkedAt).toLocaleString("pt-BR")} · {test.versionsCount} versões</Typography></Alert>}
      {actionError && <Alert severity="error">{actionError}</Alert>}
      {editable && <Typography variant="body2" color="text.secondary">O teste verifica o acesso à empresa VP6. As filiais selecionadas serão validadas ao salvar.</Typography>}
    </Stack></DialogContent>
    <DialogActions sx={{ flexWrap: "wrap", gap: 1, p: 2 }}><Button onClick={close} disabled={busy === "save"}>Cancelar</Button><Button variant="contained" disabled={!editable || !!busy || !validDraft || !dirty} onClick={() => void run("save")}>{busy === "save" ? "Salvando…" : "Salvar configuração"}</Button></DialogActions>
  </Dialog>;
}

function IntegrationScope({ id, name, scopeEditable }: { id: number; name: string; scopeEditable: boolean }) {
  const { isAuthorized } = usePermission();
  const editable = scopeEditable && isAuthorized(["Admin", "Desenvolvedor", "Gestor"]);
  const [config, setConfig] = useState<Vp6Configuration | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  const [dreOpen, setDreOpen] = useState(false);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError("");
    vp6Api.configuration(id, controller.signal)
      .then(value => {
        if (value.accountPlanId !== id) throw new Error("A configuração recebida não pertence ao escopo selecionado.");
        if (!controller.signal.aborted) setConfig(value);
      })
      .catch(reason => { if (!controller.signal.aborted) setError(integrationError(reason)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, retry]);
  return <>
    <Typography sx={{ mb: 3 }}>Escopo MRP: {name}</Typography>
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" }, gap: 3, maxWidth: 1144, alignItems: "start" }}>
    <Card variant="outlined" sx={{ width: "100%", maxWidth: 560, borderColor: "var(--neutral-200)", borderRadius: 3, boxShadow: "0 2px 8px rgba(16, 24, 40, 0.04)", overflow: "hidden" }}>
      <CardActionArea disabled={loading || !!error || !config} onClick={() => setOpen(true)} aria-label="Abrir integração VP6 concessionárias">
        <CardContent sx={{ p: { xs: 2.5, sm: 3 }, "&:last-child": { pb: { xs: 2.5, sm: 3 } } }}>
          <Stack direction="row" spacing={2} alignItems="flex-start">
            <Box sx={{ width: 80, height: 64, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "#fff", boxShadow: "0 1px 3px rgba(16, 24, 40, 0.06)" }}>
              <Box component="img" src={vp6Logo} alt="VP6" sx={{ width: 64, height: 40, objectFit: "contain" }} />
            </Box>
            <Stack spacing={1.25} sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                <Typography variant="h6" sx={{ fontWeight: 600, lineHeight: 1.4 }}>VP6 concessionárias</Typography>
                {!loading && !error && config && <Chip size="small" label={configurationStatus(config)} color={config.configured && config.complete && config.enabled ? "success" : "default"} variant="outlined" sx={{ fontSize: 12 }} />}
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>Integra DRE orçamentária a empresa do MRP.</Typography>
            </Stack>
          </Stack>
        </CardContent>
      </CardActionArea>
      <Box sx={{ borderTop: "1px solid", borderColor: "divider", px: { xs: 2.5, sm: 3 }, py: 2 }}>
        <Stack spacing={2} alignItems="flex-start">
          {loading ? <CircularProgress size={24} aria-label="Carregando configuração" /> : error ? <Alert severity="error" sx={{ width: "100%", boxSizing: "border-box" }} action={<Button onClick={() => setRetry(n => n + 1)}>Tentar novamente</Button>}>{error}</Alert> : null}
          <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: "wrap" }}>
            <Button variant="outlined" startIcon={<SyncAltOutlinedIcon />} disabled={loading || !!error || !config} onClick={() => setOpen(true)} sx={{ borderColor: "divider", color: "text.primary", borderRadius: 2, px: 2, py: 1, textTransform: "none", fontWeight: 500, boxShadow: "0 1px 3px rgba(16, 24, 40, 0.08)", "&:hover": { borderColor: "text.secondary", bgcolor: "action.hover" } }}>{config?.configured ? "Gerenciar" : "Configurar"}</Button>
            {config?.configured && <Button variant="outlined" disabled={loading || !!error} onClick={() => setDreOpen(true)} sx={{ borderRadius: 2, px: 2, py: 1, textTransform: "none", fontWeight: 500 }}>De/Para</Button>}
          </Stack>
        </Stack>
      </Box>
    </Card>
    <Card variant="outlined" sx={{ width: "100%", maxWidth: 560, borderColor: "var(--neutral-200)", borderRadius: 3, boxShadow: "0 2px 8px rgba(16, 24, 40, 0.04)", overflow: "hidden", bgcolor: "action.disabledBackground" }}>
      <CardActionArea disabled aria-label="Integração VP6 indisponível">
        <CardContent sx={{ p: { xs: 2.5, sm: 3 }, "&:last-child": { pb: { xs: 2.5, sm: 3 } } }}>
          <Stack direction="row" spacing={2} alignItems="flex-start">
            <Box sx={{ width: 80, height: 64, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "#fff", boxShadow: "0 1px 3px rgba(16, 24, 40, 0.06)" }}>
              <Box component="img" src={vp6Logo} alt="VP6" sx={{ width: 64, height: 40, objectFit: "contain" }} />
            </Box>
            <Stack spacing={1.25} sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                <Typography variant="h6" color="text.secondary" sx={{ fontWeight: 600, lineHeight: 1.4 }}>VP6</Typography>
                <Chip size="small" label="Em breve" variant="outlined" sx={{ fontSize: 12 }} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>Integração ainda não disponível.</Typography>
            </Stack>
          </Stack>
        </CardContent>
      </CardActionArea>
      <Box sx={{ borderTop: "1px solid", borderColor: "divider", px: { xs: 2.5, sm: 3 }, py: 2 }}>
        <Button variant="outlined" startIcon={<SyncAltOutlinedIcon />} disabled sx={{ borderRadius: 2, px: 2, py: 1, textTransform: "none", fontWeight: 500 }}>Configurar</Button>
      </Box>
    </Card>
    </Box>
    {dreOpen && config && <Vp6DreMappings id={id} enabled={config.enabled} editable={editable} onClose={() => setDreOpen(false)} />}
    {open && config && <Vp6Modal config={config} name={name} editable={editable} onClose={() => setOpen(false)} onSaved={value => { setConfig(value); setOpen(false); }} />}
  </>;
}

export default function Integrations() {
  const navigate = useNavigate();
  const { groupId, companyid, companyId, subCompanyId } = useParams();
  const company = companyId ?? companyid;
  const { accountPlanId, entityName, accountPlanContextKey } = useAccountPlanId({ groupId, companyId: company, subCompanyId });
  const { setBreadcrumbs } = useMainContext();
  const { role, isLoading } = usePermission();
  const [navigation, setNavigation] = useState<CompanyResponse | null>(null);
  const [navigationError, setNavigationError] = useState("");
  const [navigationRetry, setNavigationRetry] = useState(0);
  const data = navigation?.data.id === Number(groupId) ? navigation.data : null;
  const selectedCompany = data?.filiais.find(item => item.id === Number(company));
  const selected = subCompanyId ? selectedCompany?.subCompanies.find(item => item.id === Number(subCompanyId)) : company ? selectedCompany : data;
  const scopeName = [data?.name, company ? selectedCompany?.name : null, subCompanyId ? selected?.name : null].filter(Boolean).join(" / ") || entityName;
  useEffect(() => {
    let active = true;
    setNavigation(null); setNavigationError("");
    if (groupId) getDropdownNavigation(Number(groupId))
      .then(value => { if (active) setNavigation(value); })
      .catch(() => { if (active) setNavigationError("Não foi possível carregar os escopos e suas permissões."); });
    return () => { active = false; };
  }, [groupId, navigationRetry]);
  const key = `g:${groupId || 0}-c:${company || 0}-s:${subCompanyId || 0}`;
  useEffect(() => {
    let active = true;
    setBreadcrumbs([{ name: "Grupos", link: "/grupos" }, { name: "Integrações", link: "" }]);
    const id = subCompanyId ?? company ?? groupId;
    if (id) getBreadcrumb({ id: Number(id), type: subCompanyId ? "subcompany" : company ? "company" : "group" })
      .then(items => { if (active && Array.isArray(items)) setBreadcrumbs([...items, { name: "Integrações", link: "" }]); })
      .catch(() => { /* Keep the local breadcrumb when hierarchy is unavailable. */ });
    return () => { active = false; };
  }, [groupId, company, subCompanyId, setBreadcrumbs]);
  return <MainTemplate><MainContainer><Title>Integrações</Title>
    {data && <Box sx={{ mb: 2 }}>
      <Box sx={{maxWidth: "400px"}}>
      <CompanyNavigationDropdown data={data} selectedId={Number(subCompanyId ?? company ?? groupId)} onChange={({ id, type, parentId }) => {
      const path = type === "group" ? `/grupos/${id}` : type === "filial" ? `/grupos/${groupId}/empresas/${id}` : `/grupos/${groupId}/empresas/${parentId ?? company}/filiais/${id}`;
      navigate(`${path}/integracoes`);
    }} />
      </Box>
    </Box>}
    {navigationError && <Alert severity="warning" action={<Button onClick={() => setNavigationRetry(n => n + 1)}>Tentar novamente</Button>}>{navigationError}</Alert>}
    {isLoading ? <CircularProgress size={24} /> : !role ? <Alert severity="warning">Entre no MRP para consultar as integrações.</Alert> : accountPlanId && accountPlanContextKey === key ? <IntegrationScope key={key} id={accountPlanId} name={scopeName || "Escopo selecionado"} scopeEditable={hasEditPermission(selected?.permission.name)} /> : <Alert severity="info">Selecione um escopo com plano de contas para configurar as integrações.</Alert>}
    </MainContainer>
  </MainTemplate>;
}
