import { useEffect, useRef, useState } from "react";
import { Alert, Autocomplete, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import { vp6DreApi } from "../../services/apis/routes/vp6.service";
import { integrationError } from "./vp6";
import { groupTree, isMappingType, mappingSources, issuesBySource, linkSources, mappingPayload, selectable, sourceKey, Vp6HttpError } from "./vp6Dre";
import type { Destination, DreNode, DreStructure, Issue, Mapping, MappingState, Query } from "./vp6Dre";
import { useUnsavedChanges } from "./useUnsavedChanges";
const initial: Query = { versao: 2, visao: "contabil", dataInicio: "", dataFim: "" };
export default function Vp6DreMappings({ id, enabled, editable, onClose }: { id: number; enabled: boolean; editable: boolean; onClose: () => void }) {
  const [saved, setSaved] = useState<MappingState | null>(null);
  const [items, setItems] = useState<Mapping[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [query, setQuery] = useState(initial), [baseline, setBaseline] = useState(initial);
  const [structure, setStructure] = useState<DreStructure | null>(null);
  const [loadedQuery, setLoadedQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [destination, setDestination] = useState<Destination | null>(null);
  const [search, setSearch] = useState(""), [filter, setFilter] = useState("all");
  const [error, setError] = useState(""), [validation, setValidation] = useState("");
  const [issues, setIssues] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(""), [conflict, setConflict] = useState(false), [reviewed, setReviewed] = useState(false);
  const [retry, setRetry] = useState(0);
  const action = useRef<AbortController | null>(null);
  const dirty = !!saved && (JSON.stringify(items) !== JSON.stringify(saved.items) || JSON.stringify(query) !== JSON.stringify(baseline));
  useUnsavedChanges(dirty, busy === "save");
  useEffect(() => {
    const controller = new AbortController(); setBusy("initial"); setError("");
    Promise.all([vp6DreApi.mappings(id, controller.signal), vp6DreApi.destinations(id, controller.signal)]).then(([state, options]) => {
      if (controller.signal.aborted) return;
      if (state.accountPlanId !== id) throw new Error("Resposta de outro plano de contas.");
      const restored = { versao: state.versao ?? 2, visao: state.visao ?? "contabil", dataInicio: state.dataInicio ?? "", dataFim: state.dataFim ?? "" };
      setSaved(state); setItems(state.items); setQuery(restored); setBaseline(restored); setDestinations(options.sort((a, b) => (a.totalizerId ?? 0) - (b.totalizerId ?? 0) || a.displayOrder - b.displayOrder));
      setConflict(false); setReviewed(false); setStructure(null); setSelected([]); setIssues({}); setValidation("");
    }).catch(reason => { if (!controller.signal.aborted) setError(integrationError(reason)); }).finally(() => { if (!controller.signal.aborted) setBusy(""); });
    return () => { controller.abort(); action.current?.abort(); };
  }, [id, retry]);
  const loaded = structure ? mappingSources(structure) : [];
  const origins = new Map(loaded.map(node => [`${node.type}:${node.id}`, node]));
  const bySource = new Map(items.map(item => [sourceKey(item), item]));
  const current = !!structure && loadedQuery === JSON.stringify(query);
  const problem = (item: Mapping) => [
    ...(!isMappingType(item.sourceType) ? ["Vínculo antigo fora do escopo de grupos e subgrupos. Remova-o para corrigir."] : []),
    ...(item.destinationAvailable === false || !destinations.some(d => d.id === item.destinationClassificationId) ? ["Destino indisponível"] : []),
    ...(current && !origins.has(sourceKey(item)) ? ["Grupo ou subgrupo não encontrado na estrutura atual"] : []), ...(issues[sourceKey(item)] ?? []),
  ];
  const invalidate = () => { setValidation(""); setIssues({}); };
  const change = (value: Mapping[]) => { setItems(value); invalidate(); };
  const canEdit = editable && enabled && saved?.integrationEnabled && !busy;
  const validQuery = Number.isInteger(query.versao) && query.versao > 0 && !!query.visao.trim() && !!query.dataInicio === !!query.dataFim && (!query.dataInicio || query.dataInicio <= query.dataFim);
  const load = async () => {
    if (!validQuery || busy) return;
    const controller = new AbortController(); action.current = controller; setBusy("structure"); setError(""); invalidate(); setReviewed(false);
    try { const value = await vp6DreApi.structure(id, query, controller.signal); if (!controller.signal.aborted) { setStructure(value); setLoadedQuery(JSON.stringify(query)); } }
    catch (reason) { if (!controller.signal.aborted) setError(integrationError(reason)); }
    finally { if (!controller.signal.aborted) { setBusy(""); action.current = null; } }
  };
  const run = async (kind: "save" | "validate") => {
    if (!saved || !canEdit || !validQuery || !current || conflict || (saved.contextChanged && !reviewed)) return;
    const controller = new AbortController(); action.current = controller; setBusy(kind); setError(""); invalidate();
    const payload = mappingPayload(saved, query, items);
    const showIssues = (rows: Issue[]) => setIssues(issuesBySource(rows, payload.items));
    try {
      if (kind === "validate") { const result = await vp6DreApi.validate(id, payload, controller.signal); if (!controller.signal.aborted) { showIssues(result.issues); setValidation(result.valid ? "Validação concluída. Nenhum vínculo foi gravado." : "Existem problemas nos vínculos. Revise as linhas sinalizadas."); } }
      else { const result = await vp6DreApi.save(id, payload, controller.signal); if (!controller.signal.aborted) { if (result.accountPlanId !== id) throw new Error("Resposta de outro plano de contas."); setSaved(result); setItems(result.items); setBaseline(query); setReviewed(false); setValidation("Vínculos salvos."); } }
    } catch (reason) { if (!controller.signal.aborted) { if (reason instanceof Vp6HttpError) { showIssues(reason.issues); if (reason.status === 409) setConflict(true); } setError(integrationError(reason)); } }
    finally { if (!controller.signal.aborted) { setBusy(""); action.current = null; } }
  };
  const matches = (key: string, text: string) => text.toLocaleLowerCase().includes(search.toLocaleLowerCase()) && (filter === "all" || filter === "unlinked" && !bySource.has(key) || filter === "linked" && bySource.has(key) || filter === "problem" && !!bySource.get(key) && problem(bySource.get(key)!).length > 0);
  const tree = (nodes: DreNode[], path = "root"): React.ReactNode[] => nodes.map((node, index) => {
    const key = `${node.type}:${node.id}`;
    const children = tree(node.children ?? [], `${path}.${index}`);
    const visible = matches(key, `${node.name} ${node.code ?? ""}`);
    if (!visible && !children.some(Boolean)) return null;
    const row = <Stack direction="row" alignItems="center" spacing={1}>
      {selectable(node) && visible && <Checkbox
        inputProps={{ "aria-label": `Selecionar ${node.type === "GRUPO" ? "grupo" : "subgrupo"} ${node.name}` }}
        disabled={!canEdit || !current} checked={selected.includes(key)}
        onClick={event => event.stopPropagation()}
        onChange={(_, checked) => setSelected(prev => checked ? [...new Set([...prev, key])] : prev.filter(k => k !== key))}
      />}
      <Typography>{node.name} {node.code ?? ""}</Typography>
      <Chip size="small" variant="outlined" label={node.type === "GRUPO" ? "Grupo" : "Subgrupo"} />
      {bySource.has(key) && <Chip size="small" label="Vinculado" />}
    </Stack>;
    return children.some(Boolean)
      ? <Box component="details" open key={node.id != null ? key : `${path}.${index}`} sx={{ ml: 1, borderLeft: "1px solid", borderColor: "divider", pl: 1 }}>
          <Box component="summary" sx={{ cursor: "pointer" }}>{row}</Box>
          <Box sx={{ pl: 3 }}>{children}</Box>
        </Box>
      : <Box key={node.id != null ? key : `${path}.${index}`} sx={{ pl: 1 }}>{row}</Box>;
  });
  const close = () => { if (!busy && (!dirty || window.confirm("Descartar as alterações não salvas?"))) onClose(); };
  return <Dialog open fullWidth maxWidth="lg" onClose={close} aria-labelledby="dre-mapping-title"><DialogTitle id="dre-mapping-title">De/Para da DRE VP6 → MRP</DialogTitle><DialogContent dividers><Stack spacing={2}>
    <Typography variant="body2">Selecione grupos e subgrupos VP6 para uma classificação MRP. Os subgrupos aparecem dentro do respectivo grupo. A seleção do grupo não seleciona seus subgrupos automaticamente. É permitido salvar parcialmente.</Typography>
    {(!editable || !enabled || saved?.integrationEnabled === false) && <Alert severity="info">Consulta dos vínculos salvos. A gravação exige integração habilitada e permissão de edição.</Alert>}
    {error && <Alert severity="error" action={<Button disabled={!!busy} onClick={() => saved ? void load() : setRetry(n => n + 1)}>Tentar novamente</Button>}>{error}</Alert>}
    {conflict && <Alert severity="warning" action={<Button disabled={!!busy} onClick={() => { if (window.confirm("Recarregar o servidor e descartar a edição local para revisão?")) setRetry(n => n + 1); }}>Recarregar para revisão</Button>}>Conflito: sua edição foi preservada. Revise antes de recarregar. Não haverá nova tentativa automática de gravação.</Alert>}
    {saved?.contextChanged && <Alert severity="warning">O tenant ou as filiais mudaram. Carregue os grupos e subgrupos e revise todos os vínculos.<FormControlLabel control={<Checkbox checked={reviewed} disabled={!current || !!busy} onChange={(_, value) => setReviewed(value)} />} label="Revisei os vínculos no contexto atual" /></Alert>}
    <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
      <TextField label="Versão" type="number" value={query.versao} disabled={!!busy} onChange={e => { setQuery({ ...query, versao: Number(e.target.value) }); invalidate(); setReviewed(false); }} />
      <TextField label="Visão" value={query.visao} disabled={!!busy} onChange={e => { setQuery({ ...query, visao: e.target.value }); invalidate(); setReviewed(false); }} />
      {(["dataInicio", "dataFim"] as const).map(field => <TextField key={field} type="date" label={field === "dataInicio" ? "Data inicial" : "Data final"} slotProps={{ inputLabel: { shrink: true } }} value={query[field]} disabled={!!busy} onChange={e => { setQuery({ ...query, [field]: e.target.value }); invalidate(); setReviewed(false); }} />)}
      <Button onClick={() => void load()} disabled={!validQuery || !!busy || !enabled}>Carregar grupos e subgrupos</Button>
    </Stack>
    {!validQuery && <Alert severity="warning">Informe versão positiva, visão e ambas as datas em ordem, ou deixe as duas datas vazias.</Alert>}
    {!!structure && !current && <Alert severity="info">Os filtros mudaram. Carregue novamente os grupos e subgrupos para conferir os vínculos.</Alert>}
    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap"><Chip label={`Origens carregadas: ${loaded.length}`} /><Chip label={`Vinculadas: ${loaded.filter(n => bySource.has(`${n.type}:${n.id}`)).length}`} /><Chip label={`Sem vínculo: ${loaded.filter(n => !bySource.has(`${n.type}:${n.id}`)).length}`} /><Chip label={`Vínculos com problema: ${items.filter(i => problem(i).length).length}`} /></Stack>
    <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
      <Paper variant="outlined" sx={{ p: 2, flex: 1, minWidth: 0 }}><Typography variant="h6">Origem VP6</Typography><TextField fullWidth label="Buscar nome ou código" value={search} onChange={e => setSearch(e.target.value)} /><TextField select fullWidth label="Filtro" value={filter} onChange={e => setFilter(e.target.value)} sx={{ my: 2 }}>{[["all", "Todas"], ["unlinked", "Sem vínculo"], ["linked", "Vinculadas"], ["problem", "Com problema"]].map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField><Box sx={{ maxHeight: 420, overflow: "auto" }}>{structure ? tree(groupTree(structure)) : <Typography>Carregue os grupos e subgrupos para navegar na estrutura.</Typography>}</Box></Paper>
      <Paper variant="outlined" sx={{ p: 2, flex: 1, minWidth: 0 }}><Typography variant="h6">Destino MRP</Typography><Autocomplete options={destinations} value={destination} disabled={!canEdit} groupBy={d => d.totalizerName ?? "Outras classificações"} getOptionLabel={d => d.name} isOptionEqualToValue={(a, b) => a.id === b.id} onChange={(_, value) => setDestination(value)} renderOption={(props, option) => <li {...props} key={option.id}>{option.name}</li>} renderInput={params => <TextField {...params} label="Buscar classificação" />} /><Button sx={{ mt: 2 }} variant="contained" disabled={!canEdit || !current || !destination || !selected.length} onClick={() => { if (!destination) return; change(linkSources(items, selected.flatMap(key => { const node = origins.get(key); return node ? [{ sourceType: node.type, sourceId: node.id!, sourceName: node.name, sourceCode: node.code, destinationClassificationId: destination.id }] : []; }), destination)); setSelected([]); }}>Vincular selecionadas ({selected.length})</Button></Paper>
    </Stack>
    <Stack direction="row" justifyContent="space-between"><Typography variant="h6">Vínculos por destino ({items.length})</Typography><Button disabled={!canEdit || !items.length} color="error" onClick={() => { if (window.confirm("Remover todos os vínculos? A remoção será aplicada ao salvar.")) change([]); }}>Limpar todos</Button></Stack>
    {[...new Set(items.map(item => item.destinationClassificationId))].map(destId => <Paper variant="outlined" sx={{ p: 2 }} key={destId}><Typography fontWeight={600}>{destinations.find(d => d.id === destId)?.name ?? items.find(i => i.destinationClassificationId === destId)?.destinationName ?? `Destino ${destId}`} · {items.filter(i => i.destinationClassificationId === destId).length} origens</Typography>{items.filter(i => i.destinationClassificationId === destId).filter(i => matches(sourceKey(i), `${i.sourceName ?? ""} ${i.sourceCode ?? ""} ${i.sourceId}`)).map(item => <Stack key={sourceKey(item)} spacing={1} sx={{ my: 2 }}><Typography>{item.sourceType === "GRUPO" ? "Grupo" : item.sourceType === "SUBGRUPO" ? "Subgrupo" : item.sourceType} · {item.sourceName ?? `ID ${item.sourceId}`} · {item.sourceCode} · ID {item.sourceId}</Typography>{problem(item).map((message, index) => <Alert key={index} severity="warning">{message}</Alert>)}<Stack direction={{ xs: "column", sm: "row" }} spacing={1}><Autocomplete sx={{ flex: 1 }} size="small" options={destinations} value={destinations.find(d => d.id === destId) ?? null} disabled={!canEdit} getOptionLabel={d => d.name} isOptionEqualToValue={(a, b) => a.id === b.id} renderOption={(props, option) => <li {...props} key={option.id}>{option.name}</li>} onChange={(_, value) => { if (value) change(linkSources(items, [item], value)); }} renderInput={params => <TextField {...params} label="Trocar destino" />} /><Button disabled={!canEdit} onClick={() => change(items.filter(i => sourceKey(i) !== sourceKey(item)))}>Remover vínculo</Button></Stack></Stack>)}</Paper>)}
    {issues.global?.map((message, index) => <Alert key={index} severity="error">{message}</Alert>)}
    {validation && <Alert severity="info">{validation}</Alert>}{!!busy && <Typography role="status">{busy === "save" ? "Salvando…" : "Carregando / validando…"}</Typography>}
  </Stack></DialogContent><DialogActions sx={{ flexWrap: "wrap", gap: 1 }}><Button onClick={close} disabled={!!busy}>Fechar</Button><Button disabled={!dirty || !!busy} onClick={() => { if (!saved) return; setItems(saved.items); setQuery(baseline); setSelected([]); invalidate(); setReviewed(false); }}>Cancelar alterações</Button><Button disabled={!canEdit || !current || !validQuery || conflict || !!saved?.contextChanged && !reviewed} onClick={() => void run("validate")}>Validar</Button><Button variant="contained" disabled={!canEdit || !current || !validQuery || conflict || !!saved?.contextChanged && !reviewed || !dirty && !saved?.contextChanged} onClick={() => void run("save")}>Salvar alterações</Button></DialogActions></Dialog>;
}
