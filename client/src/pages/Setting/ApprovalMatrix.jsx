import React, { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  MenuItem,
  Paper,
  Stack,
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
import { Add, DeleteOutlined as DeleteOutline, Save, Sync, ArrowForward } from "@mui/icons-material";

import PageHeader from "../../components/common/PageHeader";
import AppSnackbar from "../../components/common/AppSnackbar";
import LoadingOverlay from "../../components/common/LoadingOverlay";
import ApproverPicker from "../../components/masterApproval/ApproverPicker";
import SetupImportButton from "../../components/common/SetupImportButton";
import usePermissions from "../../hooks/usePermissions";
import {
  getApprovalMatrix,
  saveApprovalMatrix,
  saveContractTypeSections,
  saveProfitCenterAccounts,
  syncApprovalMatrixAccess,
} from "../../services/approvalMatrixService";
import { PROCESSING_MODE_OPTIONS, SECTION_LABELS, SECTION_ORDER } from "../../constants/approvalMatrix";
import { SETUP_IMPORT_TYPES } from "../../constants/setupImport";
import { INVOICE_TYPE_OPTIONS, getContractTypeLabel } from "../../constants/contractTypes";

const TABS = { MATRIX: "matrix", ACCOUNTS: "accounts", SECTIONS: "sections" };
const IMPORT_TYPES = [SETUP_IMPORT_TYPES.APPROVAL_MATRIX, SETUP_IMPORT_TYPES.PROFIT_CENTER_ACCOUNTS];
const HEAD_SX = { fontWeight: 700, bgcolor: "#F1F5F9", whiteSpace: "nowrap" };
const PICKER_CELL_SX = { minWidth: 230, verticalAlign: "top", pt: 1.5 };

const idsOf = (users) => (users || []).map((user) => Number(user.UserID));
const emptyRow = (sbuId, section) => ({ sbuId, section, processingMode: "", processorIds: [], approver1Ids: [], approver2Ids: [] });
const isRowEmpty = (row) => !row.processorIds.length && !row.approver1Ids.length && !row.approver2Ids.length;

// Editable matrix: { [sbuId]: { [section]: row } } for every division shown.
const toEditableMatrix = (rows) => {
  const matrix = {};
  rows.forEach((row) => {
    matrix[row.sbuId] = matrix[row.sbuId] || Object.fromEntries(SECTION_ORDER.map((section) => [section, emptyRow(row.sbuId, section)]));
    matrix[row.sbuId][row.section] = {
      sbuId: row.sbuId,
      section: row.section,
      processingMode: row.processingMode || "",
      processorIds: idsOf(row.processors),
      approver1Ids: idsOf(row.approver1),
      approver2Ids: idsOf(row.approver2),
    };
  });
  return matrix;
};

// Flow summary shown on top so everyone sees how an invoice moves.
const RoutingSummary = () => (
  <Paper elevation={0} sx={{ p: 2, mb: 2.5, borderRadius: 1.5, border: "1px solid", borderColor: "divider" }}>
    <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>How invoices are routed</Typography>
    <Stack spacing={1}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap", rowGap: 1 }}>
        <Chip size="small" color="error" variant="outlined" label="Discrepancy / Ad-Hoc (extra expense)" />
        <ArrowForward fontSize="small" color="action" />
        <Chip size="small" label="Approver 1" />
        <ArrowForward fontSize="small" color="action" />
        <Chip size="small" label="Approver 2" />
        <ArrowForward fontSize="small" color="action" />
        <Chip size="small" color="primary" label="Accounts (by Profit Center)" />
      </Stack>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap", rowGap: 1 }}>
        <Chip size="small" color="success" variant="outlined" label="Matches contract / Pre-Approved" />
        <ArrowForward fontSize="small" color="action" />
        <Chip size="small" color="primary" label="Accounts (by Profit Center)" />
      </Stack>
      <Typography variant="caption" color="text.secondary">
        Approvers come from the invoice's Division and Section. Division = the SBU of the profit center (Zinc / Metal); for
        Corporate and other entities the uploader picks it on Add Invoice. Section comes from the contract type. A level with
        nobody assigned is skipped. Saving gives every person listed here the invoice access they need.
      </Typography>
    </Stack>
  </Paper>
);

export default function ApprovalMatrix() {
  const { loaded, isAdmin } = usePermissions();
  const [config, setConfig] = useState(null);
  const [tab, setTab] = useState(TABS.MATRIX);
  const [matrix, setMatrix] = useState({});
  const [accounts, setAccounts] = useState({});
  const [sections, setSections] = useState({});
  const [newDivisionId, setNewDivisionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const notify = (message, severity = "success") => setSnackbar({ open: true, message, severity });

  const load = async () => {
    setBusy(true);
    try {
      const data = await getApprovalMatrix();
      setConfig(data);
      setMatrix(toEditableMatrix(data.rows));
      setAccounts(Object.fromEntries(data.profitCenters.map((pc) => [pc.locationId, idsOf(pc.accounts)])));
      const mapped = Object.fromEntries(data.contractTypeSections.map((row) => [row.contractType, row.section]));
      setSections(Object.fromEntries(INVOICE_TYPE_OPTIONS.map((option) => [option.value, mapped[option.value] || ""])));
    } catch (error) {
      notify(error?.response?.data?.message || "Failed to load the Approval Matrix.", "error");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin]);

  const sbuById = useMemo(() => new Map((config?.sbus || []).map((sbu) => [Number(sbu.SBUID), sbu])), [config]);
  const divisionIds = Object.keys(matrix).map(Number).sort((a, b) => String(sbuById.get(a)?.SBUName).localeCompare(String(sbuById.get(b)?.SBUName)));
  const addableSbus = (config?.sbus || []).filter((sbu) => !divisionIds.includes(Number(sbu.SBUID)));

  if (loaded && !isAdmin) return <Navigate to="/dashboard" replace />;

  const updateRow = (sbuId, section, patch) =>
    setMatrix((prev) => ({ ...prev, [sbuId]: { ...prev[sbuId], [section]: { ...prev[sbuId][section], ...patch } } }));

  const addDivision = () => {
    const sbuId = Number(newDivisionId);
    if (!sbuId) return;
    setMatrix((prev) => ({ ...prev, [sbuId]: Object.fromEntries(SECTION_ORDER.map((section) => [section, emptyRow(sbuId, section)])) }));
    setNewDivisionId("");
  };

  const removeDivision = (sbuId) =>
    setMatrix((prev) => {
      const next = { ...prev };
      delete next[sbuId];
      return next;
    });

  const run = async (action, fallback) => {
    setBusy(true);
    try {
      const response = await action();
      notify(response?.data?.message || "Saved.");
      await load();
    } catch (error) {
      notify(error?.response?.data?.message || fallback, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMatrix = () => {
    const rows = divisionIds.flatMap((sbuId) => SECTION_ORDER.map((section) => matrix[sbuId][section]))
      .filter((row) => !isRowEmpty(row));
    const invalid = rows.find((row) => !row.approver1Ids.length && !row.approver2Ids.length);
    if (invalid) {
      notify(`${sbuById.get(Number(invalid.sbuId))?.SBUName} - ${SECTION_LABELS[invalid.section]}: assign Approver 1 or Approver 2.`, "error");
      return;
    }
    run(() => saveApprovalMatrix(rows.map((row) => ({ ...row, processingMode: row.processingMode || null }))), "Failed to save the Approval Matrix.");
  };

  const handleSaveAccounts = () =>
    run(
      () => saveProfitCenterAccounts(Object.entries(accounts).map(([locationId, userIds]) => ({ locationId: Number(locationId), userIds }))),
      "Failed to save Accounts."
    );

  const handleSaveSections = () => {
    const missing = Object.entries(sections).find(([, section]) => !section);
    if (missing) {
      notify(`Choose a section for ${getContractTypeLabel(missing[0])}.`, "error");
      return;
    }
    run(() => saveContractTypeSections(Object.entries(sections).map(([contractType, section]) => ({ contractType, section }))), "Failed to save sections.");
  };

  const users = config?.users || [];
  const pcWithoutAccounts = (config?.profitCenters || []).filter((pc) => !(accounts[pc.locationId] || []).length);

  return (
    <Box>
      <PageHeader
        title="Approval Matrix"
        subtitle="Who processes and approves freight bills - by Division and Section - and which Accounts user books each Profit Center."
        breadcrumbs={[{ label: "Dashboard", path: "/dashboard" }, { label: "Approval Matrix" }]}
        actions={<SetupImportButton types={IMPORT_TYPES} onSaved={load} disabled={busy} />}
      />

      <RoutingSummary />

      <Paper elevation={0} sx={{ borderRadius: 1.5, border: "1px solid", borderColor: "divider" }}>
        <Box sx={{ px: 2, borderBottom: "1px solid", borderColor: "divider", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
          <Tabs value={tab} onChange={(event, value) => setTab(value)} variant="scrollable">
            <Tab value={TABS.MATRIX} label="Division × Section" />
            <Tab value={TABS.ACCOUNTS} label={`Accounts by Profit Center${pcWithoutAccounts.length ? ` (${pcWithoutAccounts.length} open)` : ""}`} />
            <Tab value={TABS.SECTIONS} label="Section by Contract Type" />
          </Tabs>
          <Tooltip title="Give every person in the matrix the invoice access they need (adds only, never removes).">
            <span>
              <Button size="small" startIcon={<Sync />} disabled={busy} onClick={() => run(syncApprovalMatrixAccess, "Failed to apply access.")} sx={{ textTransform: "none" }}>
                Re-apply access
              </Button>
            </span>
          </Tooltip>
        </Box>

        <Box sx={{ p: 2 }}>
          {tab === TABS.MATRIX && (
            <>
              {divisionIds.length === 0 && (
                <Alert severity="info" sx={{ mb: 2 }}>No divisions yet. Add an SBU (e.g. Zinc, Metal) below to start the matrix.</Alert>
              )}

              {divisionIds.map((sbuId) => (
                <Box key={sbuId} sx={{ mb: 3 }}>
                  <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                    <Typography variant="subtitle1" fontWeight={700}>{sbuById.get(sbuId)?.SBUName || `SBU #${sbuId}`}</Typography>
                    <Tooltip title="Remove this division from the matrix">
                      <IconButton size="small" color="error" onClick={() => removeDivision(sbuId)}><DeleteOutline fontSize="small" /></IconButton>
                    </Tooltip>
                  </Stack>
                  <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell sx={HEAD_SX}>Section</TableCell>
                          <TableCell sx={HEAD_SX}>Bills Parked / Processed by</TableCell>
                          <TableCell sx={HEAD_SX}>Approver 1</TableCell>
                          <TableCell sx={HEAD_SX}>Approver 2</TableCell>
                          <TableCell sx={HEAD_SX}>Booked in</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {SECTION_ORDER.map((section) => {
                          const row = matrix[sbuId][section];
                          return (
                            <TableRow key={section}>
                              <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap", verticalAlign: "top", pt: 2.5 }}>{SECTION_LABELS[section]}</TableCell>
                              <TableCell sx={PICKER_CELL_SX}>
                                <ApproverPicker label="Processors" users={users} value={row.processorIds} onChange={(ids) => updateRow(sbuId, section, { processorIds: ids })} />
                              </TableCell>
                              <TableCell sx={PICKER_CELL_SX}>
                                <ApproverPicker label="Approver 1" users={users} value={row.approver1Ids} onChange={(ids) => updateRow(sbuId, section, { approver1Ids: ids })} />
                              </TableCell>
                              <TableCell sx={PICKER_CELL_SX}>
                                <ApproverPicker label="Approver 2" users={users} value={row.approver2Ids} onChange={(ids) => updateRow(sbuId, section, { approver2Ids: ids })} />
                              </TableCell>
                              <TableCell sx={{ verticalAlign: "top", pt: 1.5, minWidth: 130 }}>
                                <TextField
                                  select
                                  size="small"
                                  fullWidth
                                  value={row.processingMode}
                                  onChange={(event) => updateRow(sbuId, section, { processingMode: event.target.value })}
                                >
                                  {PROCESSING_MODE_OPTIONS.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
                                </TextField>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Box>
              ))}

              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} justifyContent="space-between" alignItems={{ sm: "center" }}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <TextField select size="small" label="Add division (SBU)" value={newDivisionId} onChange={(event) => setNewDivisionId(event.target.value)} sx={{ minWidth: 220 }}>
                    {addableSbus.length === 0 && <MenuItem value="" disabled>All SBUs are divisions</MenuItem>}
                    {addableSbus.map((sbu) => <MenuItem key={sbu.SBUID} value={sbu.SBUID}>{sbu.SBUName}</MenuItem>)}
                  </TextField>
                  <Button variant="outlined" startIcon={<Add />} disabled={!newDivisionId} onClick={addDivision} sx={{ textTransform: "none" }}>Add</Button>
                </Stack>
                <Button variant="contained" startIcon={<Save />} disabled={busy} onClick={handleSaveMatrix} sx={{ textTransform: "none", fontWeight: 600 }}>
                  Save Matrix
                </Button>
              </Stack>
            </>
          )}

          {tab === TABS.ACCOUNTS && (
            <>
              {pcWithoutAccounts.length > 0 && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  No Accounts user for PC {pcWithoutAccounts.map((pc) => pc.profitCenterCode || pc.locationName).join(", ")}.
                  Invoices of these profit centers are approved without an Accounts check.
                </Alert>
              )}
              <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={HEAD_SX}>PC</TableCell>
                      <TableCell sx={HEAD_SX}>Location</TableCell>
                      <TableCell sx={HEAD_SX}>SBU › Plant</TableCell>
                      <TableCell sx={HEAD_SX}>Accounts / Finance</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(config?.profitCenters || []).map((pc) => (
                      <TableRow key={pc.locationId} hover>
                        <TableCell sx={{ fontWeight: 700, verticalAlign: "top", pt: 2.5 }}>{pc.profitCenterCode || "-"}</TableCell>
                        <TableCell sx={{ verticalAlign: "top", pt: 2.5 }}>{pc.locationName}</TableCell>
                        <TableCell sx={{ verticalAlign: "top", pt: 2.5, color: "text.secondary" }}>{[pc.sbuName, pc.plantName].filter(Boolean).join(" › ")}</TableCell>
                        <TableCell sx={PICKER_CELL_SX}>
                          <ApproverPicker
                            label="Accounts users"
                            users={users}
                            value={accounts[pc.locationId] || []}
                            onChange={(ids) => setAccounts((prev) => ({ ...prev, [pc.locationId]: ids }))}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                Add a profit center code to a location in Hierarchy &amp; Approval Workflow.
              </Typography>
              <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 2 }}>
                <Button variant="contained" startIcon={<Save />} disabled={busy} onClick={handleSaveAccounts} sx={{ textTransform: "none", fontWeight: 600 }}>
                  Save Accounts
                </Button>
              </Box>
            </>
          )}

          {tab === TABS.SECTIONS && (
            <>
              <Alert severity="info" sx={{ mb: 2 }}>
                The section of an invoice is decided by its contract type. Change a mapping here if, for example, a contract type is
                used for import or export freight.
              </Alert>
              <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.5, maxWidth: 640 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={HEAD_SX}>Contract type</TableCell>
                      <TableCell sx={HEAD_SX}>Section</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {INVOICE_TYPE_OPTIONS.map((option) => (
                      <TableRow key={option.value}>
                        <TableCell sx={{ fontWeight: 600 }}>{option.label}</TableCell>
                        <TableCell>
                          <TextField
                            select
                            size="small"
                            fullWidth
                            value={sections[option.value] || ""}
                            onChange={(event) => setSections((prev) => ({ ...prev, [option.value]: event.target.value }))}
                          >
                            {SECTION_ORDER.map((section) => <MenuItem key={section} value={section}>{SECTION_LABELS[section]}</MenuItem>)}
                          </TextField>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
              <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 2, maxWidth: 640 }}>
                <Button variant="contained" startIcon={<Save />} disabled={busy} onClick={handleSaveSections} sx={{ textTransform: "none", fontWeight: 600 }}>
                  Save Sections
                </Button>
              </Box>
            </>
          )}
        </Box>
      </Paper>

      <LoadingOverlay open={busy && !config} message="Loading Approval Matrix..." />
      <AppSnackbar open={snackbar.open} severity={snackbar.severity} message={snackbar.message} onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))} />
    </Box>
  );
}
