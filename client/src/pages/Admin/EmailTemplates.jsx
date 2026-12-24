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
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  Grid,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { ArrowBack, RestartAlt, Save, Send, UploadFile } from "@mui/icons-material";

import PageHeader from "../../components/common/PageHeader";
import PageCard from "../../components/common/PageCard";
import AppSnackbar from "../../components/common/AppSnackbar";
import RichTextEditor from "../../components/admin/RichTextEditor";
import { formatDateTimeDisplay } from "../../utils/dateFormat";
import * as service from "../../services/emailTemplateService";

// Main Admin > Email Templates. The list of emails is fixed by the system
// (no add / delete). The Admin edits the subject, heading, body and button
// of each, stops / starts it, and changes the logo, header, footer and line
// colours they all share. The preview uses sample values.

const PREVIEW_DELAY_MS = 500;
const LAYOUT_PREVIEW_KEYS = { account: "password_changed", other: "invoice_action_required" };
const LINE_COLORS = [
  { key: "accountLineColor", label: "Account & password emails", hint: "Line on top of the card and the button.", previewKey: LAYOUT_PREVIEW_KEYS.account },
  { key: "lineColor", label: "All other emails", hint: "Line on top of the card and the button.", previewKey: LAYOUT_PREVIEW_KEYS.other },
];
const SEND_FILTERS = ["All", "Sending", "Stopped", "Always on"];
const TEXT_FILTERS = ["All", "Default", "Edited"];

const errorText = (error, fallback) => error.response?.data?.message || fallback;
const sendState = (t) => (!t.canDisable ? "Always on" : t.isEnabled ? "Sending" : "Stopped");

// Rebuilds the preview a moment after the last change.
const usePreview = (key, payload) => {
  const [preview, setPreview] = useState({ subject: "", html: "" });
  const [error, setError] = useState("");
  const payloadJson = JSON.stringify(payload);

  useEffect(() => {
    if (!key) return undefined;
    const timer = setTimeout(async () => {
      try {
        const response = await service.previewEmailTemplate(key, JSON.parse(payloadJson));
        setPreview(response.data.data);
        setError("");
      } catch (err) {
        setError(errorText(err, "Could not build the preview."));
      }
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [key, payloadJson]);

  return { preview, error };
};

const PreviewPane = ({ preview, error }) => (
  <Paper variant="outlined" sx={{ height: "100%", overflow: "hidden" }}>
    <Box sx={{ px: 2, py: 1.25, borderBottom: "1px solid", borderColor: "divider", bgcolor: "grey.50" }}>
      <Typography variant="caption" color="text.secondary">Preview (sample values)</Typography>
      <Typography variant="body2" fontWeight={600} noWrap title={preview.subject}>
        Subject: {preview.subject || "-"}
      </Typography>
    </Box>
    {error && <Alert severity="warning" sx={{ m: 1 }}>{error}</Alert>}
    {/* sandbox: the preview can never run scripts; links may open in a new tab */}
    <Box
      component="iframe"
      title="Email preview"
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      srcDoc={preview.html}
      sx={{ width: "100%", height: 680, border: 0, display: "block" }}
    />
  </Paper>
);

const TextStatusChip = ({ isCustomized, updatedAt, updatedByName }) =>
  isCustomized ? (
    <Tooltip title={`${updatedByName || "Admin"} · ${formatDateTimeDisplay(updatedAt)}`}>
      <Chip size="small" color="primary" label="Edited" />
    </Tooltip>
  ) : (
    <Chip size="small" variant="outlined" label="Default" />
  );

// ON / STOPPED switch. The emails needed to sign in are always on.
const SendSwitch = ({ template, onChanged, onConfirmStop }) => {
  const [busy, setBusy] = useState(false);
  if (!template.canDisable) {
    return (
      <Tooltip title="Needed to sign in - cannot be stopped">
        <Chip size="small" color="success" variant="outlined" label="Always on" />
      </Tooltip>
    );
  }
  const change = async () => {
    if (template.isEnabled && !(await onConfirmStop(template))) return;
    setBusy(true);
    try {
      const response = await service.setEmailTemplateEnabled(template.key, !template.isEnabled);
      onChanged(response.data.message, "success");
    } catch (err) {
      onChanged(errorText(err, "Could not switch the email on / off."), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Tooltip title={template.statusChangedAt ? `${template.statusChangedByName || "Admin"} · ${formatDateTimeDisplay(template.statusChangedAt)}` : ""}>
      <FormControlLabel
        sx={{ m: 0 }}
        control={<Switch size="small" color="success" checked={template.isEnabled} disabled={busy} onChange={change} />}
        label={
          <Typography variant="body2" fontWeight={600} color={template.isEnabled ? "success.main" : "error.main"}>
            {template.isEnabled ? "Sending" : "Stopped"}
          </Typography>
        }
      />
    </Tooltip>
  );
};

// ---------------------------------------------------------------- list

const TemplateList = ({ templates, onEdit, onChanged, onConfirmStop }) => {
  const [search, setSearch] = useState("");
  const [sendFilter, setSendFilter] = useState("All");
  const [textFilter, setTextFilter] = useState("All");

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return templates.filter((t) =>
      (!term || `${t.name} ${t.subject} ${t.trigger} ${t.recipient} ${t.group}`.toLowerCase().includes(term)) &&
      (sendFilter === "All" || sendState(t) === sendFilter) &&
      (textFilter === "All" || (t.isCustomized ? "Edited" : "Default") === textFilter));
  }, [templates, search, sendFilter, textFilter]);
  const groups = [...new Set(filtered.map((t) => t.group))];
  let serial = 0;

  return (
    <PageCard sx={{ p: 0 }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ p: 2 }}>
        <TextField size="small" label="Search name, subject, when, sent to" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ flex: 1 }} />
        <TextField select size="small" label="Send" value={sendFilter} onChange={(e) => setSendFilter(e.target.value)} sx={{ minWidth: 140 }}>
          {SEND_FILTERS.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Text" value={textFilter} onChange={(e) => setTextFilter(e.target.value)} sx={{ minWidth: 140 }}>
          {TEXT_FILTERS.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
        </TextField>
      </Stack>
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Sr.</TableCell>
              <TableCell sx={{ width: "24%" }}>Email</TableCell>
              <TableCell>When the system sends it</TableCell>
              <TableCell sx={{ width: "15%" }}>Sent to</TableCell>
              <TableCell sx={{ width: 130 }}>Send</TableCell>
              <TableCell sx={{ width: 120 }}>Text</TableCell>
              <TableCell sx={{ width: 80 }} />
            </TableRow>
          </TableHead>
          <TableBody>
            {!groups.length && (
              <TableRow><TableCell colSpan={7} align="center" sx={{ py: 4, color: "text.secondary" }}>No email matches the filters.</TableCell></TableRow>
            )}
            {groups.map((group) => (
              <React.Fragment key={group}>
                <TableRow>
                  <TableCell colSpan={7} sx={{ bgcolor: "grey.50", fontWeight: 700, fontSize: 12, textTransform: "uppercase", color: "text.secondary" }}>{group}</TableCell>
                </TableRow>
                {filtered.filter((t) => t.group === group).map((t) => {
                  serial += 1;
                  return (
                    <TableRow key={t.key} hover sx={{ opacity: t.isEnabled ? 1 : 0.65 }}>
                      <TableCell>{serial}</TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{t.name}</Typography>
                        <Typography variant="caption" color="text.secondary">{t.subject}</Typography>
                      </TableCell>
                      <TableCell><Typography variant="body2">{t.trigger}</Typography></TableCell>
                      <TableCell><Typography variant="body2">{t.recipient}</Typography></TableCell>
                      <TableCell><SendSwitch template={t} onChanged={onChanged} onConfirmStop={onConfirmStop} /></TableCell>
                      <TableCell><TextStatusChip {...t} /></TableCell>
                      <TableCell align="right"><Button size="small" variant="outlined" onClick={() => onEdit(t.key)}>Edit</Button></TableCell>
                    </TableRow>
                  );
                })}
              </React.Fragment>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", px: 2, py: 1.5 }}>
        Showing {filtered.length} of {templates.length} emails.
      </Typography>
    </PageCard>
  );
};

// ---------------------------------------------------------------- one template

const EMPTY_FORM = { subject: "", heading: "", bodyHtml: "", buttonLabel: "", showButton: true };

const TemplateEditor = ({ templateKey, onBack, onSaved, notify, confirm, onConfirmStop }) => {
  const [template, setTemplate] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const editorRef = useRef(null);
  const { preview, error: previewError } = usePreview(template ? templateKey : null, form);

  const load = useCallback(async () => {
    try {
      const t = (await service.getEmailTemplate(templateKey)).data.data;
      setTemplate(t);
      setForm({ subject: t.subject, heading: t.heading || "", bodyHtml: t.bodyHtml, buttonLabel: t.buttonLabel || "", showButton: t.showButton !== false });
    } catch (err) {
      setLoadError(errorText(err, "Could not load the email template."));
    }
  }, [templateKey]);

  useEffect(() => { load(); }, [load]);

  const setField = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));
  const setBody = useCallback((bodyHtml) => setForm((f) => (f.bodyHtml === bodyHtml ? f : { ...f, bodyHtml })), []);

  const call = async (fn, fallback, after) => {
    setBusy(true);
    try {
      const response = await fn();
      notify(response.data.message, "success");
      if (after) await after();
    } catch (err) {
      notify(errorText(err, fallback), "error");
    } finally {
      setBusy(false);
    }
  };
  const reloadAll = async () => { await load(); onSaved(); };

  const save = () => call(() => service.saveEmailTemplate(templateKey, form), "Could not save.", reloadAll);
  const sendTest = () => call(() => service.sendTestEmail(templateKey, form), "Could not send the test email.");
  const restoreDefault = async () => {
    if (!(await confirm("Restore default?", "Replace this email's subject, heading, body and button with the original default text?"))) return;
    call(() => service.resetEmailTemplate(templateKey), "Could not restore the default.", reloadAll);
  };
  const insert = (text) => editorRef.current?.insertText(text);

  if (!template) {
    return (
      <Box>
        <Button startIcon={<ArrowBack />} onClick={onBack} sx={{ mb: 2 }}>All emails</Button>
        {loadError ? <Alert severity="error">{loadError}</Alert> : <CircularProgress size={28} />}
      </Box>
    );
  }

  return (
    <Box>
      <Button startIcon={<ArrowBack />} onClick={onBack} sx={{ mb: 1 }}>All emails</Button>
      <Stack direction={{ xs: "column", lg: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { lg: "flex-start" }, mb: 2 }}>
        <Box>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Typography variant="h6" fontWeight={700}>{template.name}</Typography>
            <TextStatusChip {...template} />
            <SendSwitch template={template} onChanged={async (text, type) => { notify(text, type); await reloadAll(); }} onConfirmStop={onConfirmStop} />
          </Stack>
          {!template.isEnabled && <Alert severity="warning" sx={{ mt: 1, py: 0 }}>This email is stopped: the system does not send it. You can still edit it.</Alert>}
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}><strong>When:</strong> {template.trigger}</Typography>
          <Typography variant="body2" color="text.secondary"><strong>Sent to:</strong> {template.recipient}</Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }} useFlexGap>
          <Button variant="outlined" startIcon={<Send />} onClick={sendTest} disabled={busy}>Send test to me</Button>
          <Button variant="outlined" color="error" startIcon={<RestartAlt />} onClick={restoreDefault} disabled={busy || !template.isCustomized}>Restore default</Button>
          <Button variant="contained" startIcon={<Save />} onClick={save} disabled={busy}>{busy ? "Please wait..." : "Save"}</Button>
        </Stack>
      </Stack>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, xl: 6 }}>
          <PageCard sx={{ p: 2.5 }}>
            <Stack spacing={2}>
              <TextField label="Subject" value={form.subject} onChange={setField("subject")} slotProps={{ htmlInput: { maxLength: 300 } }} fullWidth size="small" />
              <TextField label="Heading" helperText="Title inside the email; may be blank" value={form.heading} onChange={setField("heading")} slotProps={{ htmlInput: { maxLength: 300 } }} fullWidth size="small" />
              <Box>
                <Typography variant="subtitle2" fontWeight={700}>Mail body</Typography>
                <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>
                  Click a value to put it where the cursor is; it is replaced with the real value when the email is sent.
                  Text inside <code>[[ ]]</code> is left out when its value is empty.
                </Typography>
                <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", mb: 1 }}>
                  {template.hasButton && (
                    <Tooltip title="Puts the button here. Text after it shows under the button.">
                      <Chip size="small" color="primary" variant="outlined" label="{{button}} · Button position" onMouseDown={(e) => e.preventDefault()} onClick={() => insert("{{button}}")} />
                    </Tooltip>
                  )}
                  {template.placeholders.map((p) => (
                    <Tooltip key={p.key} title={p.html ? `${p.label} (ready-made table)` : `${p.label} - e.g. ${p.sample}`}>
                      <Chip size="small" variant="outlined" label={`{{${p.key}}} · ${p.label}`} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(`{{${p.key}}}`)} />
                    </Tooltip>
                  ))}
                </Stack>
                <RichTextEditor ref={editorRef} value={form.bodyHtml} onChange={setBody} minHeight={280} />
              </Box>
              {template.hasButton && (
                <Paper variant="outlined" sx={{ p: 2, bgcolor: "grey.50" }}>
                  <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>Button</Typography>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" } }}>
                    <TextField size="small" label="Button text" placeholder={template.defaultButtonLabel || "Open"} value={form.buttonLabel} disabled={!form.showButton}
                      onChange={setField("buttonLabel")} slotProps={{ htmlInput: { maxLength: 60 } }} sx={{ flex: 1 }} />
                    <FormControlLabel control={<Switch checked={form.showButton} onChange={(e) => setForm((f) => ({ ...f, showButton: e.target.checked }))} />} label="Show the button" />
                  </Stack>
                  <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
                    The link is added by the system. Empty text = &quot;{template.defaultButtonLabel || "Open"}&quot;. Without {"{{button}}"} in the body the button goes at the end.
                  </Typography>
                </Paper>
              )}
              <Typography variant="caption" color="text.secondary">The logo, header, footer and line colours are shared by every email: edit them on the &quot;Logo, header &amp; footer&quot; tab.</Typography>
            </Stack>
          </PageCard>
        </Grid>
        <Grid size={{ xs: 12, xl: 6 }}>
          <PreviewPane preview={preview} error={previewError} />
        </Grid>
      </Grid>
    </Box>
  );
};

// ---------------------------------------------------------------- layout

const LayoutEditor = ({ notify, confirm }) => {
  const [layout, setLayout] = useState(null);
  const [form, setForm] = useState({ showLogo: true, headerHtml: "", footerHtml: "", accountLineColor: "", lineColor: "" });
  const [previewKey, setPreviewKey] = useState(LAYOUT_PREVIEW_KEYS.other);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  // Forces a new preview after a logo upload (same form values).
  const [logoVersion, setLogoVersion] = useState(0);
  const fileRef = useRef(null);
  const { preview, error: previewError } = usePreview(layout ? previewKey : null, { layout: form, logoVersion });

  const apply = (data) => {
    setLayout(data);
    setForm({
      showLogo: data.showLogo,
      headerHtml: data.headerHtml || "",
      footerHtml: data.footerHtml || "",
      accountLineColor: data.accountLineColor || data.defaults?.accountLineColor || "",
      lineColor: data.lineColor || data.defaults?.lineColor || "",
    });
    setLogoVersion((v) => v + 1);
  };

  useEffect(() => {
    service.getEmailLayout()
      .then((response) => apply(response.data.data))
      .catch((err) => setLoadError(errorText(err, "Could not load the logo, header and footer.")));
  }, []);

  const call = async (fn, fallback) => {
    setBusy(true);
    try {
      const response = await fn();
      notify(response.data.message, "success");
      if (response.data.data) apply(response.data.data);
    } catch (err) {
      notify(errorText(err, fallback), "error");
    } finally {
      setBusy(false);
    }
  };

  const setHeader = useCallback((headerHtml) => setForm((f) => (f.headerHtml === headerHtml ? f : { ...f, headerHtml })), []);
  const setFooter = useCallback((footerHtml) => setForm((f) => (f.footerHtml === footerHtml ? f : { ...f, footerHtml })), []);

  const uploadLogo = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) call(() => service.uploadEmailLogo(file), "Could not upload the logo.");
  };
  const restoreDefaults = async () => {
    if (!(await confirm("Restore defaults?", "Put the logo, header, footer and line colours back to the original defaults?"))) return;
    call(service.resetEmailLayout, "Could not restore the defaults.");
  };

  if (!layout) return loadError ? <Alert severity="error">{loadError}</Alert> : <CircularProgress size={28} />;

  return (
    <Box>
      <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { md: "center" }, mb: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Used by <strong>every</strong> email the system sends. {"{{year}}"} shows the current year.
          {layout.isCustomized && layout.updatedAt && <> Last changed by {layout.updatedByName || "Admin"} on {formatDateTimeDisplay(layout.updatedAt)}.</>}
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" color="error" startIcon={<RestartAlt />} onClick={restoreDefaults} disabled={busy || !layout.isCustomized}>Restore defaults</Button>
          <Button variant="contained" startIcon={<Save />} onClick={() => call(() => service.saveEmailLayout(form), "Could not save.")} disabled={busy}>
            {busy ? "Please wait..." : "Save header, footer & colours"}
          </Button>
        </Stack>
      </Stack>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, xl: 6 }}>
          <Stack spacing={2}>
            <PageCard sx={{ p: 2.5 }}>
              <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>Logo</Typography>
              <Stack direction="row" spacing={2} sx={{ alignItems: "center", flexWrap: "wrap" }} useFlexGap>
                <Paper variant="outlined" sx={{ p: 1.5, minWidth: 160, textAlign: "center", bgcolor: "grey.50" }}>
                  {layout.logoUrl ? <Box component="img" src={layout.logoUrl} alt="Email logo" sx={{ height: 40, maxWidth: 220 }} /> : <Typography variant="caption">No logo</Typography>}
                  <Typography variant="caption" color="text.secondary" component="div">{layout.isDefaultLogo ? "Default logo" : layout.logoName}</Typography>
                </Paper>
                <Stack spacing={1}>
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif" hidden onChange={uploadLogo} />
                  <Button size="small" variant="outlined" startIcon={<UploadFile />} onClick={() => fileRef.current?.click()} disabled={busy}>Upload new logo</Button>
                  {!layout.isDefaultLogo && (
                    <Button size="small" variant="outlined" color="inherit" onClick={() => call(service.removeEmailLogo, "Could not remove the logo.")} disabled={busy}>Use default logo</Button>
                  )}
                </Stack>
              </Stack>
              <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>PNG, JPG or GIF, max 1 MB. Shown 36px high. Uploading saves straight away.</Typography>
              <FormControlLabel control={<Switch checked={form.showLogo} onChange={(e) => setForm((f) => ({ ...f, showLogo: e.target.checked }))} />} label="Show the logo in emails" />
            </PageCard>

            <PageCard sx={{ p: 2.5 }}>
              <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>Header <Typography component="span" variant="caption" color="text.secondary">(next to the logo)</Typography></Typography>
              <RichTextEditor value={form.headerHtml} onChange={setHeader} minHeight={70} />
            </PageCard>

            <PageCard sx={{ p: 2.5 }}>
              <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>Line colours</Typography>
              <Stack spacing={1.5}>
                {LINE_COLORS.map((c) => {
                  const def = layout.defaults?.[c.key];
                  return (
                    <Stack key={c.key} direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap" }} useFlexGap>
                      <Box component="input" type="color" aria-label={c.label} value={form[c.key] || def || "#000000"}
                        onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, [c.key]: v })); setPreviewKey(c.previewKey); }}
                        sx={{ width: 44, height: 32, p: 0, border: "1px solid", borderColor: "divider", borderRadius: 1, cursor: "pointer" }} />
                      <Box sx={{ minWidth: 220 }}>
                        <Typography variant="body2" fontWeight={600}>{c.label} <code>{form[c.key]}</code></Typography>
                        <Typography variant="caption" color="text.secondary">{c.hint}</Typography>
                      </Box>
                      <Button size="small" variant="outlined" color="inherit" disabled={!def || form[c.key] === def}
                        onClick={() => { setForm((f) => ({ ...f, [c.key]: def })); setPreviewKey(c.previewKey); }}>Use default</Button>
                    </Stack>
                  );
                })}
              </Stack>
            </PageCard>

            <PageCard sx={{ p: 2.5 }}>
              <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>Footer <Typography component="span" variant="caption" color="text.secondary">(under the card)</Typography></Typography>
              <RichTextEditor value={form.footerHtml} onChange={setFooter} minHeight={90} />
            </PageCard>
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, xl: 6 }}>
          <Tabs value={previewKey} onChange={(e, value) => setPreviewKey(value)} sx={{ mb: 1, minHeight: 36, "& .MuiTab-root": { minHeight: 36, textTransform: "none" } }}>
            {LINE_COLORS.map((c) => <Tab key={c.previewKey} value={c.previewKey} label={`Preview: ${c.label.toLowerCase()}`} />)}
          </Tabs>
          <PreviewPane preview={preview} error={previewError} />
        </Grid>
      </Grid>
    </Box>
  );
};

// ---------------------------------------------------------------- page

const EmailTemplates = () => {
  const [tab, setTab] = useState("mails");
  const [templates, setTemplates] = useState([]);
  const [editingKey, setEditingKey] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [snack, setSnack] = useState({ open: false, message: "", severity: "success" });
  const [dialog, setDialog] = useState(null); // { title, text, resolve }

  const notify = useCallback((message, severity = "success") => setSnack({ open: true, message, severity }), []);
  const confirm = useCallback((title, text) => new Promise((resolve) => setDialog({ title, text, resolve })), []);
  const confirmStop = useCallback((template) => confirm(
    `Stop "${template.name}"?`,
    "The system will NOT send this email until you start it again. The template is kept."
  ), [confirm]);
  const closeDialog = (answer) => { dialog?.resolve(answer); setDialog(null); };

  const loadTemplates = useCallback(async () => {
    try {
      setTemplates((await service.listEmailTemplates()).data.data || []);
      setLoadError("");
    } catch (err) {
      setLoadError(errorText(err, "Could not load the email list."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  return (
    <Box>
      <PageHeader
        title="Email Templates"
        subtitle="Every email the system sends and when. Edit the text, stop the ones you don't want sent, and change the logo, header and footer they share. Emails cannot be added or deleted."
        breadcrumbs={[{ label: "Email Templates" }]}
      />

      <Tabs value={tab} onChange={(e, value) => setTab(value)} sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}>
        <Tab value="mails" label={`Emails (${templates.length})`} />
        <Tab value="layout" label="Logo, header & footer" />
      </Tabs>

      {tab === "mails" && (
        <>
          {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}
          {editingKey ? (
            <TemplateEditor templateKey={editingKey} onBack={() => setEditingKey(null)} onSaved={loadTemplates} notify={notify} confirm={confirm} onConfirmStop={confirmStop} />
          ) : loading ? (
            <CircularProgress size={28} />
          ) : (
            <TemplateList templates={templates} onEdit={setEditingKey} onConfirmStop={confirmStop}
              onChanged={(message, severity) => { notify(message, severity); loadTemplates(); }} />
          )}
        </>
      )}
      {tab === "layout" && <LayoutEditor notify={notify} confirm={confirm} />}

      <Dialog open={Boolean(dialog)} onClose={() => closeDialog(false)}>
        <DialogTitle>{dialog?.title}</DialogTitle>
        <DialogContent><DialogContentText>{dialog?.text}</DialogContentText></DialogContent>
        <DialogActions>
          <Button onClick={() => closeDialog(false)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={() => closeDialog(true)} autoFocus>Yes</Button>
        </DialogActions>
      </Dialog>

      <AppSnackbar open={snack.open} message={snack.message} severity={snack.severity} autoHideDuration={5000} onClose={() => setSnack((s) => ({ ...s, open: false }))} />
    </Box>
  );
};

export default EmailTemplates;
