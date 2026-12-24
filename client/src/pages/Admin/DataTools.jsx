import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  InputAdornment,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import {
  Backup,
  DeleteForever,
  DeleteSweep,
  KeyboardArrowDown,
  KeyboardArrowUp,
  Refresh,
  Restore,
  Search,
  WarningAmber,
} from "@mui/icons-material";

import PageHeader from "../../components/common/PageHeader";
import PageCard from "../../components/common/PageCard";
import AppSnackbar from "../../components/common/AppSnackbar";
import LoadingOverlay from "../../components/common/LoadingOverlay";
import usePermissions from "../../hooks/usePermissions";
import { formatDateTimeDisplay } from "../../utils/dateFormat";
import {
  backupModule,
  clearModule,
  clearTable,
  getDataToolsOverview,
  restoreModule,
} from "../../services/dataToolsService";

// Admin > Data Tools (server/services/dataTools.service.js).
// For testing and data checks: per module copy the data to a backup, move it
// to the backup and clear the module, delete it, empty one table, restore the
// backup, and start IDs from 1 again. Admin users are never deleted.
// Uploaded files on disk are not touched.

const errorText = (error, fallback) => error?.response?.data?.message || fallback;

const DEFAULT_WORDS = { clear: "DELETE", restore: "RESTORE" };

const ACTIONS = {
  backup: {
    title: "Replace backup",
    color: "primary",
    word: null,
    text: "The module already has a backup. Taking a new copy REPLACES the old backup. Nothing is deleted from the module.",
  },
  move: {
    title: "Move to backup & clear",
    color: "warning",
    word: "clear",
    text: 'All data of this module is COPIED to the backup and then DELETED from the module. You can bring it back with "Restore backup". This replaces any older backup of this module.',
  },
  delete: {
    title: "Delete all (no backup)",
    color: "error",
    word: "clear",
    text: "All data of this module is DELETED. No backup is taken, so it cannot be brought back (unless an older backup exists).",
  },
  table: {
    title: "Delete table data",
    color: "error",
    word: "clear",
    text: 'All rows of this ONE table are DELETED. No backup is taken (use "Copy to backup" on the module first if you may need them back). Other tables of the module are not touched, except the ones listed below that need these rows.',
  },
  restore: {
    title: "Restore backup",
    color: "success",
    word: "restore",
    text: "The CURRENT data of this module is deleted and replaced with the backup.",
  },
};

const BACKUP_FILTERS = [
  { value: "all", label: "All modules" },
  { value: "with", label: "Has backup" },
  { value: "without", label: "No backup" },
];

const tableRows = (module, table) => module.tables.find((t) => t.table === table)?.rows ?? 0;

const canDeleteTable = (module, table) =>
  table.rows > 0 || (table.alsoClears || []).some((name) => tableRows(module, name) > 0);

function ConfirmDialog({ dialog, confirmWords, onCancel, onDone }) {
  const { module, action, table } = dialog;
  const info = ACTIONS[action];
  const word = info.word ? confirmWords[info.word] : null;
  const [typed, setTyped] = useState("");
  const [resetIds, setResetIds] = useState(action !== "restore" && action !== "backup");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      let response;
      if (action === "backup") response = await backupModule(module.key);
      else if (action === "restore") response = await restoreModule(module.key, { confirm: typed });
      else if (action === "table") response = await clearTable(module.key, table.table, { confirm: typed, resetIds });
      else response = await clearModule(module.key, { confirm: typed, backupFirst: action === "move", resetIds });
      onDone(response.message);
    } catch (err) {
      setError(errorText(err, "The action failed. Nothing was changed."));
      setBusy(false);
    }
  };

  const ready = !busy && (!word || typed.trim() === word);

  return (
    <Dialog open onClose={busy ? undefined : onCancel} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontWeight: 700 }}>
        {info.title}: {table ? table.table : module.name}
      </DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" sx={{ mb: 1.5 }}>{info.text}</Typography>
        <Box component="ul" sx={{ m: 0, mb: 2, pl: 2.5, color: "text.secondary", "& li": { fontSize: 13, mb: 0.5 } }}>
          {table ? (
            <>
              <li>Module: <strong>{module.name}</strong> · rows in this table now: <strong>{table.rows}</strong></li>
              {table.alsoClears?.length > 0 && (
                <Box component="li" sx={{ color: "error.main" }}>
                  Also emptied (their rows need this table):{" "}
                  <strong>{table.alsoClears.map((name) => `${name} (${tableRows(module, name)})`).join(", ")}</strong>
                </Box>
              )}
            </>
          ) : (
            <li>
              Rows now: <strong>{module.totalRows}</strong>
              {module.backup && (
                <> · backup: <strong>{module.backup.totalRows}</strong> row(s) from {formatDateTimeDisplay(module.backup.createdAt)}</>
              )}
            </li>
          )}
          {module.keepsAdmins && <li>Users with the Admin role (and their permissions, password history ...) are always kept.</li>}
          {action !== "backup" && (
            <li>
              Links from other modules to this data are cleared; if another module still NEEDS this data, nothing is
              deleted and you are told which module to clear first.
            </li>
          )}
          <li>Uploaded files on disk are not deleted.</li>
        </Box>

        {module.dangerous && action !== "backup" && (
          <Alert severity="error" icon={<WarningAmber />} sx={{ mb: 2 }}>
            This is the org hierarchy. Users lose their location rights and invoices / contracts lose their location or plant.
          </Alert>
        )}

        {action !== "restore" && action !== "backup" && (
          <FormControlLabel
            sx={{ mb: 1.5 }}
            control={<Checkbox checked={resetIds} onChange={(e) => setResetIds(e.target.checked)} />}
            label={<Typography variant="body2">Start IDs from 1 again (new records get ID 1, 2, 3 ...)</Typography>}
          />
        )}

        {word && (
          <TextField
            fullWidth
            size="small"
            autoFocus
            autoComplete="off"
            label={`Type ${word} to confirm`}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && ready) run(); }}
          />
        )}

        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Button onClick={onCancel} disabled={busy} sx={{ textTransform: "none" }}>Cancel</Button>
        <Button variant="contained" color={info.color} onClick={run} disabled={!ready} sx={{ textTransform: "none", fontWeight: 600 }}>
          {busy ? "Working..." : info.title}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ModuleTables({ module, onDeleteTable }) {
  return (
    <Table size="small" sx={{ bgcolor: "grey.50", "& td, & th": { fontSize: 13 } }}>
      <TableHead>
        <TableRow>
          <TableCell>Sr. No</TableCell>
          <TableCell>Table</TableCell>
          <TableCell align="right">Rows now</TableCell>
          <TableCell align="right">In backup</TableCell>
          {!module.readOnly && <TableCell align="right">Action</TableCell>}
        </TableRow>
      </TableHead>
      <TableBody>
        {module.tables.map((table, index) => (
          <TableRow key={table.table}>
            <TableCell sx={{ color: "text.secondary" }}>{index + 1}</TableCell>
            <TableCell>
              <Box component="code" sx={{ fontSize: 13 }}>{table.table}</Box>
              {table.alsoClears?.length > 0 && (
                <Typography variant="caption" display="block" color="text.secondary">
                  Deleting also empties: {table.alsoClears.join(", ")}
                </Typography>
              )}
            </TableCell>
            <TableCell align="right">{table.rows}</TableCell>
            <TableCell align="right">{table.backupRows ?? "—"}</TableCell>
            {!module.readOnly && (
              <TableCell align="right">
                <Button
                  size="small"
                  color="error"
                  variant="outlined"
                  startIcon={<DeleteSweep />}
                  disabled={!canDeleteTable(module, table)}
                  onClick={() => onDeleteTable(table)}
                  sx={{ textTransform: "none", py: 0 }}
                >
                  Delete
                </Button>
              </TableCell>
            )}
          </TableRow>
        ))}
        {module.missingTables?.length > 0 && (
          <TableRow>
            <TableCell colSpan={5} sx={{ color: "text.secondary" }}>
              Not in the database yet: {module.missingTables.join(", ")}
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

function ModuleRow({ module, index, open, onToggle, busy, onBackup, onAction }) {
  const noTables = module.tables.length === 0;
  return (
    <>
      <TableRow hover sx={{ "& > td": { borderBottom: open ? "none" : undefined }, verticalAlign: "top" }}>
        <TableCell sx={{ color: "text.secondary" }}>{index + 1}</TableCell>
        <TableCell sx={{ minWidth: 280 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="subtitle2" fontWeight={700}>{module.name}</Typography>
            {module.dangerous && <Chip size="small" color="error" icon={<WarningAmber />} label="Dangerous" />}
            {module.keepsAdmins && <Chip size="small" color="info" variant="outlined" label="Admins kept" />}
            {module.readOnly && <Chip size="small" variant="outlined" label="Read only" />}
          </Stack>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.25, maxWidth: 520 }}>
            {module.description}
          </Typography>
          <Button
            size="small"
            onClick={onToggle}
            endIcon={open ? <KeyboardArrowUp /> : <KeyboardArrowDown />}
            sx={{ textTransform: "none", px: 0, mt: 0.5, minWidth: 0 }}
          >
            {open ? "Hide tables" : `Show ${module.tables.length} table(s)`}
          </Button>
        </TableCell>
        <TableCell align="right" sx={{ fontWeight: 700 }}>{module.totalRows}</TableCell>
        <TableCell sx={{ fontSize: 13, whiteSpace: "nowrap" }}>
          {module.readOnly ? (
            <Typography variant="caption" color="text.secondary">—</Typography>
          ) : module.backup ? (
            <>
              {module.backup.totalRows} row(s)
              <Typography variant="caption" color="text.secondary" display="block">
                {formatDateTimeDisplay(module.backup.createdAt)}
                {module.backup.createdByName ? ` · ${module.backup.createdByName}` : ""}
              </Typography>
            </>
          ) : (
            <Typography variant="caption" color="text.secondary">No backup</Typography>
          )}
        </TableCell>
        <TableCell align="right">
          {module.readOnly ? (
            <Typography variant="caption" color="text.secondary">Reference data — not changed here</Typography>
          ) : (
            <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
              <Button size="small" variant="outlined" startIcon={<Backup />} disabled={busy || noTables} onClick={onBackup} sx={{ textTransform: "none" }}>
                {busy ? "Copying..." : "Copy to backup"}
              </Button>
              <Button size="small" variant="contained" color="warning" startIcon={<DeleteSweep />} disabled={noTables} onClick={() => onAction("move")} sx={{ textTransform: "none" }}>
                Move to backup &amp; clear
              </Button>
              <Button size="small" variant="outlined" color="error" startIcon={<DeleteForever />} disabled={noTables} onClick={() => onAction("delete")} sx={{ textTransform: "none" }}>
                Delete all
              </Button>
              <Button size="small" variant="outlined" color="success" startIcon={<Restore />} disabled={!module.backup} onClick={() => onAction("restore")} sx={{ textTransform: "none" }}>
                Restore backup
              </Button>
            </Stack>
          )}
        </TableCell>
      </TableRow>
      <TableRow>
        <TableCell colSpan={5} sx={{ p: 0, borderBottom: open ? undefined : "none" }}>
          <Collapse in={open} unmountOnExit>
            <Box sx={{ px: 2, py: 1.5 }}>
              <ModuleTables module={module} onDeleteTable={(table) => onAction("table", table)} />
            </Box>
          </Collapse>
        </TableCell>
      </TableRow>
    </>
  );
}

function DataToolsPage() {
  const [modules, setModules] = useState(null);
  const [confirmWords, setConfirmWords] = useState(DEFAULT_WORDS);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState(null); // { module, action, table? }
  const [busyKey, setBusyKey] = useState("");
  const [openKey, setOpenKey] = useState("");
  const [search, setSearch] = useState("");
  const [backupFilter, setBackupFilter] = useState("all");
  const [snackbar, setSnackbar] = useState({ open: false, severity: "success", message: "" });

  const notify = (message, severity = "success") => setSnackbar({ open: true, message, severity });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getDataToolsOverview();
      setModules(data.modules || []);
      if (data.confirmWords) setConfirmWords(data.confirmWords);
    } catch (error) {
      notify(errorText(error, "Failed to load the modules."), "error");
      setModules((prev) => prev || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const visibleModules = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (modules || []).filter((module) => {
      if (backupFilter === "with" && !module.backup) return false;
      if (backupFilter === "without" && module.backup) return false;
      if (!term) return true;
      const text = `${module.name} ${module.description} ${module.tables.map((t) => t.table).join(" ")}`.toLowerCase();
      return text.includes(term);
    });
  }, [modules, search, backupFilter]);

  const handleBackup = async (module) => {
    if (module.backup) {
      setDialog({ module, action: "backup" });
      return;
    }
    setBusyKey(module.key);
    try {
      const response = await backupModule(module.key);
      notify(response.message);
      load();
    } catch (error) {
      notify(errorText(error, "Failed to copy the data."), "error");
    } finally {
      setBusyKey("");
    }
  };

  const handleDone = (message) => {
    setDialog(null);
    notify(message);
    load();
  };

  return (
    <Box sx={{ pb: 4 }}>
      <PageHeader
        title="Data Tools"
        subtitle="Back up, clear and restore the data of each module, and start IDs from 1 again. For testing and data checks."
        breadcrumbs={[{ label: "Dashboard", path: "/dashboard" }, { label: "Data Tools" }]}
        actions={
          <Button variant="outlined" startIcon={<Refresh />} onClick={load} disabled={loading} sx={{ textTransform: "none" }}>
            Refresh
          </Button>
        }
      />

      <Alert severity="warning" sx={{ mb: 2, borderRadius: 1.5 }}>
        <strong>Careful:</strong> this works on the real database of this server. Take a backup before clearing. Open
        &quot;Show tables&quot; to delete the data of one table only. Every action is all-or-nothing and is written to the
        audit log. When emptying everything, clear in this order:{" "}
        <em>Invoices → Invoice drafts → Notifications → Master approvals → Approval matrix &amp; workflows → Users</em>.
        Vendors, Contracts and the other masters can be cleared once no invoice needs them. Users with the Admin role are
        never deleted; Roles and statuses are never cleared.
      </Alert>

      <PageCard sx={{ p: 0 }}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ p: 2 }}>
          <TextField
            size="small"
            placeholder="Search module / table"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ flex: 1, maxWidth: { sm: 360 } }}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> } }}
          />
          <TextField select size="small" value={backupFilter} onChange={(e) => setBackupFilter(e.target.value)} sx={{ minWidth: 170 }}>
            {BACKUP_FILTERS.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
          </TextField>
        </Stack>

        <TableContainer sx={{ overflowX: "auto" }}>
          <Table>
            <TableHead>
              <TableRow sx={{ "& th": { fontWeight: 700, bgcolor: "grey.100" } }}>
                <TableCell sx={{ width: 64 }}>Sr. No</TableCell>
                <TableCell>Module</TableCell>
                <TableCell align="right">Rows now</TableCell>
                <TableCell>Backup</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visibleModules.map((module, index) => (
                <ModuleRow
                  key={module.key}
                  module={module}
                  index={index}
                  open={openKey === module.key}
                  onToggle={() => setOpenKey(openKey === module.key ? "" : module.key)}
                  busy={busyKey === module.key}
                  onBackup={() => handleBackup(module)}
                  onAction={(action, table) => setDialog({ module, action, table })}
                />
              ))}
              {modules && visibleModules.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4, color: "text.secondary" }}>
                    No module matches the search.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
        {modules && (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", px: 2, py: 1.5 }}>
            Showing {visibleModules.length} of {modules.length} modules
          </Typography>
        )}
      </PageCard>

      {dialog && (
        <ConfirmDialog
          key={`${dialog.module.key}-${dialog.action}-${dialog.table?.table || ""}`}
          dialog={dialog}
          confirmWords={confirmWords}
          onCancel={() => setDialog(null)}
          onDone={handleDone}
        />
      )}

      <LoadingOverlay open={loading && modules === null} message="Loading modules..." />
      <AppSnackbar
        open={snackbar.open}
        severity={snackbar.severity}
        message={snackbar.message}
        autoHideDuration={snackbar.severity === "error" ? 10000 : 7000}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
      />
    </Box>
  );
}

export default function DataTools() {
  const { loaded, isAdmin } = usePermissions();
  if (!loaded) return null;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;
  return <DataToolsPage />;
}
