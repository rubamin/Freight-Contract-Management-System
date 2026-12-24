import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { Edit, RestartAlt, Save } from "@mui/icons-material";

import PageHeader from "../../components/common/PageHeader";
import PageCard from "../../components/common/PageCard";
import AppSnackbar from "../../components/common/AppSnackbar";
import { formatDateTimeDisplay } from "../../utils/dateFormat";
import * as service from "../../services/emailTemplateService";

// Main Admin > System Remarks. The wording of every remark the system
// writes by itself: invoice audit + deviation remarks, the approval
// timeline and the created / updated history of masters. Like the Email
// Templates, the list is fixed - remarks can be reworded or restored,
// never added or deleted. A change applies to remarks written from now on.

const PREVIEW_DELAY_MS = 350;
const STATUS_FILTERS = ["All", "Default", "Edited"];
const errorText = (error, fallback) => error.response?.data?.message || fallback;

const RemarkPreview = ({ text, label = "Example" }) => (
  <Paper variant="outlined" sx={{ px: 1.5, py: 1, bgcolor: "grey.50", borderLeft: "3px solid", borderLeftColor: "secondary.main" }}>
    <Typography variant="caption" color="text.secondary">{label}</Typography>
    <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{text || "-"}</Typography>
  </Paper>
);

const EditDialog = ({ remark, onClose, onSaved, notify }) => {
  const [text, setText] = useState(remark.text);
  const [preview, setPreview] = useState({ preview: remark.preview, problem: null });
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        setPreview((await service.previewSystemRemark(remark.key, text)).data.data);
      } catch {
        /* keep the last preview */
      }
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [remark.key, text]);

  // Puts {{key}} where the cursor is.
  const insert = (value) => {
    const input = inputRef.current;
    const start = input?.selectionStart ?? text.length;
    const end = input?.selectionEnd ?? start;
    setText(text.slice(0, start) + value + text.slice(end));
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + value.length, start + value.length);
    });
  };

  const save = async () => {
    setBusy(true);
    try {
      notify((await service.saveSystemRemark(remark.key, text)).data.message, "success");
      onSaved();
    } catch (err) {
      notify(errorText(err, "Could not save the remark."), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>
        {remark.name}
        <Typography variant="body2" color="text.secondary">{remark.usedIn}</Typography>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {remark.placeholders.length > 0 && (
            <Box>
              <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.75 }}>
                Click a value to put it where the cursor is. Text inside <code>[[ ]]</code> is left out when a value in it is empty.
              </Typography>
              <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap" }}>
                {remark.placeholders.map((p) => (
                  <Tooltip key={p.key} title={p.sample ? `e.g. ${p.sample}` : "may be blank"}>
                    <Chip size="small" variant="outlined" label={`{{${p.key}}} · ${p.label}`} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`{{${p.key}}}`)} />
                  </Tooltip>
                ))}
              </Stack>
            </Box>
          )}
          <TextField
            label="Remark text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            inputRef={inputRef}
            multiline
            minRows={3}
            fullWidth
            error={Boolean(preview.problem)}
            helperText={preview.problem || `${text.length} / 1000`}
            slotProps={{ htmlInput: { maxLength: 1000, style: { fontFamily: "Consolas, monospace", fontSize: 14 } } }}
          />
          <RemarkPreview text={preview.preview} label="Preview with sample values" />
          <Typography variant="caption" color="text.secondary">
            Default: <code>{remark.defaultText}</code>
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setText(remark.defaultText)} color="inherit" startIcon={<RestartAlt />} disabled={text === remark.defaultText}>Put default text back</Button>
        <Box sx={{ flexGrow: 1 }} />
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" startIcon={<Save />} onClick={save} disabled={busy || Boolean(preview.problem)}>{busy ? "Saving..." : "Save"}</Button>
      </DialogActions>
    </Dialog>
  );
};

const SystemRemarks = () => {
  const [remarks, setRemarks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("All");
  const [status, setStatus] = useState("All");
  const [snack, setSnack] = useState({ open: false, message: "", severity: "success" });
  const notify = useCallback((message, severity) => setSnack({ open: true, message, severity }), []);

  const load = useCallback(async () => {
    try {
      setRemarks((await service.listSystemRemarks()).data.data || []);
      setLoadError("");
    } catch (err) {
      setLoadError(errorText(err, "Could not load the system remarks."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const restore = async (remark) => {
    try {
      notify((await service.resetSystemRemark(remark.key)).data.message, "success");
      load();
    } catch (err) {
      notify(errorText(err, "Could not restore the default."), "error");
    }
  };

  const groups = useMemo(() => [...new Set(remarks.map((r) => r.group))], [remarks]);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return remarks.filter((r) =>
      (group === "All" || r.group === group) &&
      (status === "All" || (r.isCustomized ? "Edited" : "Default") === status) &&
      (!term || `${r.name} ${r.text} ${r.usedIn}`.toLowerCase().includes(term)));
  }, [remarks, search, group, status]);

  return (
    <Box>
      <PageHeader
        title="System Remarks"
        subtitle="The wording of every remark the system writes by itself: invoice audit and deviation remarks, the approval timeline and the created / updated history. Changes apply to remarks written from now on."
        breadcrumbs={[{ label: "System Remarks" }]}
      />

      <PageCard sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
          <TextField size="small" label="Search name or text" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ flex: 1 }} />
          <TextField select size="small" label="Group" value={group} onChange={(e) => setGroup(e.target.value)} sx={{ minWidth: 260 }}>
            {["All", ...groups].map((g) => <MenuItem key={g} value={g}>{g}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Text" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 130 }}>
            {STATUS_FILTERS.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
          </TextField>
        </Stack>
      </PageCard>

      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}
      {loading && <CircularProgress size={28} />}

      {groups.filter((g) => filtered.some((r) => r.group === g)).map((g) => (
        <Box key={g} sx={{ mb: 3 }}>
          <Typography variant="overline" color="text.secondary" fontWeight={700}>{g}</Typography>
          <Stack spacing={1.25}>
            {filtered.filter((r) => r.group === g).map((r) => (
              <PageCard key={r.key} sx={{ p: 2 }}>
                <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ alignItems: { md: "flex-start" } }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }} useFlexGap>
                      <Typography variant="subtitle2" fontWeight={700}>{r.name}</Typography>
                      {r.isCustomized ? (
                        <Tooltip title={`${r.updatedByName || "Admin"} · ${formatDateTimeDisplay(r.updatedAt)}`}><Chip size="small" color="primary" label="Edited" /></Tooltip>
                      ) : (
                        <Chip size="small" variant="outlined" label="Default" />
                      )}
                    </Stack>
                    <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>{r.usedIn}</Typography>
                    <Typography variant="body2" sx={{ fontFamily: "Consolas, monospace", fontSize: 13, mb: 1, wordBreak: "break-word" }}>{r.text}</Typography>
                    <RemarkPreview text={r.preview} />
                  </Box>
                  <Stack direction={{ xs: "row", md: "column" }} spacing={1}>
                    <Button size="small" variant="outlined" startIcon={<Edit />} onClick={() => setEditing(r)}>Edit</Button>
                    <Button size="small" color="error" startIcon={<RestartAlt />} disabled={!r.isCustomized} onClick={() => restore(r)}>Default</Button>
                  </Stack>
                </Stack>
              </PageCard>
            ))}
          </Stack>
        </Box>
      ))}
      {!loading && !filtered.length && !loadError && <Alert severity="info">No remark matches the filters.</Alert>}

      {editing && (
        <EditDialog remark={editing} notify={notify} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      )}
      <AppSnackbar open={snack.open} message={snack.message} severity={snack.severity} autoHideDuration={5000} onClose={() => setSnack((s) => ({ ...s, open: false }))} />
    </Box>
  );
};

export default SystemRemarks;
