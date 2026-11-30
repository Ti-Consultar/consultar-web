import { useState } from "react";
import { Box, Button, CircularProgress, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip, Typography } from "@mui/material";
import FilterListIcon from "@mui/icons-material/FilterList";
import CheckIcon from "@mui/icons-material/Check";
import type { DreV2Source } from "../../../types/dreV2";
import { DRE_SOURCE_OPTIONS } from "./source";

export function DreSourceFilter({ source, onChange }: { source: DreV2Source; onChange: (source: DreV2Source) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return <>
    <Button id="dre-source-button" startIcon={<FilterListIcon />} onClick={event => setAnchor(event.currentTarget)}
      aria-haspopup="menu" aria-controls={anchor ? "dre-source-menu" : undefined} aria-expanded={!!anchor}
      sx={{ backgroundColor: "#fff", borderRadius: "8px", textTransform: "none", color: "var(--neutral-700)", border: "1px solid var(--neutral-200)", px: 2, py: 1 }}>Filtros</Button>
    <Menu id="dre-source-menu" anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} MenuListProps={{ "aria-labelledby": "dre-source-button" }}
      PaperProps={{ sx: { borderRadius: "8px" } }}>
      {DRE_SOURCE_OPTIONS.map(option => <MenuItem key={option.value} role="menuitemradio" aria-checked={source === option.value} selected={source === option.value}
        onClick={() => { onChange(option.value); setAnchor(null); }}>
        <ListItemIcon>{source === option.value && <CheckIcon fontSize="small" />}</ListItemIcon>
        <ListItemText primary={option.label} secondary={option.description} />
      </MenuItem>)}
    </Menu>
  </>;
}

export function DreSourceStatus({ source, loading, checking, pending, error, onVerify, onRetry }: {
  source: DreV2Source; loading: boolean; checking: boolean; pending: string | null; error: string | null;
  onVerify: () => void; onRetry: () => void;
}) {
  const problem = pending || (source !== "mrp" ? error : null);
  const busy = checking || (source !== "mrp" && loading);
  if (!problem && !busy && source === "mrp") return null;
  const description = source === "vp6-budget" ? "Orçamento VP6 · Realizado MRP" : "Orçamento e realizado VP6";
  return <Box role="status" aria-live="polite" display="flex" alignItems="center" justifyContent="flex-end" gap={1} flexWrap="wrap" sx={{ maxWidth: 520 }}>
    {problem ? <>
      <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: "error.main", flexShrink: 0 }} />
      <Typography variant="caption">{problem}</Typography>
      <Button size="small" onClick={onVerify}>Verificar integração</Button>
      <Button size="small" onClick={onRetry}>Tentar novamente</Button>
    </> : busy ? <><CircularProgress size={14} aria-label="Carregando integração VP6" /><Typography variant="caption">{checking ? "Verificando integração…" : "Consultando VP6…"}</Typography></> :
      <Tooltip title={description}><Box display="flex" alignItems="center" gap={1} aria-label={`Fonte VP6: ${description}`}>
        <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: "success.main", animation: "vp6Pulse 2s ease-in-out infinite", "@keyframes vp6Pulse": { "50%": { opacity: 0.4 } }, "@media (prefers-reduced-motion: reduce)": { animation: "none" } }} />
        <Typography variant="caption">Fonte VP6</Typography>
      </Box></Tooltip>}
  </Box>;
}
