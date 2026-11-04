import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Alert, Autocomplete, Box, Button, Card, CardActionArea, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, Switch, TextField, Typography } from "@mui/material";
import ExtensionOutlinedIcon from "@mui/icons-material/ExtensionOutlined";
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
import { branchLabel, canSaveConfiguration, configurationStatus, hasEditPermission, integrationError } from "./vp6";
import type { Branch, ConnectionTest, Organization, Vp6Configuration } from "./vp6";
import { MainContainer, Title } from "../Params/styles";
import { useUnsavedChanges } from "./useUnsavedChanges";

function Vp6Modal({ config, name, editable, onClose, onSaved }: {
  config: Vp6Configuration; name: string; editable: boolean;
  onClose: () => void; onSaved: (config: Vp6Configuration) => void;
}) {
  const [schema, setSchema] = useState(config.schemaName ?? "");
  const [branchId, setBranchId] = useState(config.branchId ?? null);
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
  const dirty = schema !== (config.schemaName ?? "") || branchId !== (config.branchId ?? null) || enabled !== config.enabled;
  const validDraft = canSaveConfiguration(config, { schemaName: schema, branchId, enabled });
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
    setSchema(value); setBranchId(null); setBranches([]); setTest(null); setActionError("");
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
        const result = await vp6Api.save(config.accountPlanId, { schemaName: schema, branchId, enabled }, controller.signal);
        if (result.accountPlanId !== config.accountPlanId) throw new Error("A resposta não pertence ao escopo selecionado.");
        if (!controller.signal.aborted) { onSaved(result); toast.success("Configuração VP6 salva com sucesso."); }
      }
    } catch (error) {
      if (!controller.signal.aborted) setActionError(integrationError(error));
    } finally { if (!controller.signal.aborted) { action.current = null; setBusy(null); } }
  };
  const organization = organizations.find(item => item.schemaName === schema) ?? (schema ? { schemaName: schema, name: schema } : null);
  const branch = branches.find(item => item.id === branchId) ?? (branchId != null ? { id: branchId, label: `Filial ${branchId}` } : null);
  return <Dialog open onClose={close} fullWidth maxWidth="sm" aria-labelledby="vp6-title">
    <DialogTitle id="vp6-title">Integração VP6</DialogTitle>
    <DialogContent dividers><Stack spacing={3}>
      <Box><Typography variant="subtitle2">Empresa ou escopo MRP</Typography><Typography>{name}</Typography></Box>
      {!editable && <Alert severity="info">Você pode consultar a configuração persistida. A edição exige permissão no escopo.</Alert>}
      {config.configured && config.branchId == null && <Alert severity="warning">Selecione uma filial VP6 para concluir a configuração.</Alert>}
      <Autocomplete options={organizations} value={organization} loading={orgLoading} disabled={!editable || busy === "save"}
        getOptionLabel={item => item.name} isOptionEqualToValue={(a, b) => a.schemaName === b.schemaName}
        filterOptions={(items, state) => items.filter(item => `${item.name} ${item.schemaName}`.toLocaleLowerCase().includes(state.inputValue.toLocaleLowerCase()))}
        onChange={(_, value) => changeSchema(value?.schemaName ?? "")}
        noOptionsText="Nenhuma empresa disponível"
        renderOption={(props, item) => <li {...props} key={item.schemaName}><Box>{item.name}<Typography variant="caption" display="block">{item.schemaName}</Typography></Box></li>}
        renderInput={params => <TextField {...params} label="Empresa na VP6" helperText={schema || "Selecione a empresa na VP6."} />} />
      {orgLoading && <Stack direction="row" spacing={1}><CircularProgress size={18} /><Typography>Carregando empresas…</Typography></Stack>}
      {editable && (orgError || (!orgLoading && !organizations.length)) && <Alert severity={orgError ? "error" : "info"} action={<Button onClick={() => setRetryOrganizations(n => n + 1)}>Tentar novamente</Button>}>{orgError || "Nenhuma organização disponível."}</Alert>}
      <Autocomplete options={branches} value={branch} loading={branchLoading} disabled={!editable || !schema || branchLoading || !!branchError || busy === "save"}
        getOptionLabel={branchLabel} isOptionEqualToValue={(a, b) => a.id === b.id}
        onChange={(_, value) => { setBranchId(value?.id ?? null); setTest(null); }} noOptionsText="Nenhuma filial disponível"
        renderInput={params => <TextField {...params} label="Filial na VP6" helperText={!schema ? "Selecione uma empresa na VP6 para carregar as filiais." : "Selecione a filial que será vinculada ao MRP."} />} />
      {branchLoading && <Stack direction="row" spacing={1}><CircularProgress size={18} /><Typography>Carregando filiais…</Typography></Stack>}
      {branchError && <Alert severity="error" action={<Button onClick={() => setRetryBranches(n => n + 1)}>Tentar novamente</Button>}>{branchError}</Alert>}
      {editable && !!schema && !branchLoading && !branchError && (!branches.length || (schema === config.schemaName && config.branchId != null && !branches.some(item => item.id === config.branchId))) && <Alert severity="warning">{!branches.length ? "Nenhuma filial disponível." : "A filial persistida não está disponível. Nenhuma substituição foi selecionada."}</Alert>}
      <Box><FormControlLabel control={<Switch checked={enabled} disabled={!editable || busy === "save"} onChange={(_, value) => setEnabled(value)} />} label="Habilitar integração" /><Typography variant="body2" color="text.secondary">Habilitar a configuração não importa dados.</Typography></Box>
      {editable && <Button variant="outlined" disabled={!schema || !!busy} onClick={() => void run("test")}>{busy === "test" ? "Testando conexão…" : "Testar conexão"}</Button>}
      {test && <Alert severity={test.success ? "success" : "error"}><Typography>{test.message}</Typography><Typography variant="caption">{new Date(test.checkedAt).toLocaleString("pt-BR")} · {test.versionsCount} versões</Typography></Alert>}
      {actionError && <Alert severity="error">{actionError}</Alert>}
      {editable && <Typography variant="body2" color="text.secondary">O teste verifica o acesso à empresa VP6. A filial será validada ao salvar.</Typography>}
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
    <Card variant="outlined" sx={{ maxWidth: 480, borderColor: "var(--neutral-200)" }}><CardContent><Stack spacing={2}>
      <CardActionArea disabled={loading || !!error || !config} onClick={() => setOpen(true)} aria-label="Abrir integração VP6"><Stack spacing={2}>
        <Stack direction="row" spacing={1} alignItems="center"><ExtensionOutlinedIcon color="primary" /><Typography variant="h6">VP6</Typography></Stack>
        <Typography color="text.secondary">Configure o vínculo do MRP com a empresa e a filial na VP6.</Typography>
      </Stack></CardActionArea>
      {loading ? <CircularProgress size={24} aria-label="Carregando configuração" /> : error ? <Alert severity="error" action={<Button onClick={() => setRetry(n => n + 1)}>Tentar novamente</Button>}>{error}</Alert> : config && <Chip label={configurationStatus(config)} sx={{ alignSelf: "flex-start" }} />}
      <Button variant="outlined" disabled={loading || !!error || !config} onClick={() => setOpen(true)}>{config?.configured ? "Gerenciar" : "Configurar"}</Button>
    </Stack></CardContent></Card>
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
  return <MainTemplate><MainContainer><Title>Integrações</Title><Typography sx={{ mb: 3 }}>Configure as plataformas conectadas ao MRP.</Typography>
    {data && <Box sx={{ mb: 2 }}><CompanyNavigationDropdown data={data} selectedId={Number(subCompanyId ?? company ?? groupId)} onChange={({ id, type, parentId }) => {
      const path = type === "group" ? `/grupos/${id}` : type === "filial" ? `/grupos/${groupId}/empresas/${id}` : `/grupos/${groupId}/empresas/${parentId ?? company}/filiais/${id}`;
      navigate(`${path}/integracoes`);
    }} /></Box>}
    {navigationError && <Alert severity="warning" action={<Button onClick={() => setNavigationRetry(n => n + 1)}>Tentar novamente</Button>}>{navigationError}</Alert>}
    {isLoading ? <CircularProgress size={24} /> : !role ? <Alert severity="warning">Entre no MRP para consultar as integrações.</Alert> : accountPlanId && accountPlanContextKey === key ? <IntegrationScope key={key} id={accountPlanId} name={scopeName || "Escopo selecionado"} scopeEditable={hasEditPermission(selected?.permission.name)} /> : <Alert severity="info">Selecione um escopo com plano de contas para configurar as integrações.</Alert>}
  </MainContainer></MainTemplate>;
}
