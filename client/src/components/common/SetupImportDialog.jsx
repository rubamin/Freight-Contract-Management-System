import React, { useState } from "react";
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, LinearProgress,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from "@mui/material";
import { CloudUpload, Download } from "@mui/icons-material";

import UploadRequirementsHint from "./UploadRequirementsHint";
import { UPLOAD_RULES, findUploadRuleViolation } from "../../constants/uploadRules";
import { SETUP_IMPORT_INFO, SETUP_IMPORT_MODES } from "../../constants/setupImport";
import { downloadSetupTemplate, uploadSetupFile } from "../../services/setupImportService";
import { triggerBlobDownload } from "../../utils/downloadFile";

const BUSY = { DOWNLOAD: "Preparing the Excel...", CHECK: "Checking the file...", SAVE: "Saving... do not close this window." };

const ErrorList = ({ title, errors }) => (
  <Alert severity="error" sx={{ mt: 2 }}>
    <Typography variant="body2" fontWeight={700}>{title}</Typography>
    <Box component="ul" sx={{ m: 0, pl: 2.5, maxHeight: 200, overflowY: "auto" }}>
      {errors.map((error, index) => <li key={index}>Row {error.row}: {error.message}</li>)}
    </Box>
  </Alert>
);

const ChangeTable = ({ changes }) => (
  <TableContainer sx={{ mt: 2, maxHeight: 340, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
    <Table size="small" stickyHeader>
      <TableHead>
        <TableRow>
          <TableCell>Row</TableCell>
          <TableCell>Record</TableCell>
          <TableCell>Change</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {changes.map((change) => (
          <TableRow key={change.row}>
            <TableCell sx={{ verticalAlign: "top" }}>{change.row}</TableCell>
            <TableCell sx={{ verticalAlign: "top", fontWeight: 600 }}>
              {change.item} {change.kind === "new" && <Chip size="small" color="success" label="New" sx={{ ml: 0.5 }} />}
            </TableCell>
            <TableCell>{change.details.map((detail) => <Box key={detail}>{detail}</Box>)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </TableContainer>
);

// Bulk upload of an admin set-up page: download the current data as Excel,
// check the edited file, look at the changes, then save.
const SetupImportDialog = ({ type, onClose, onSaved }) => {
  const info = SETUP_IMPORT_INFO[type];
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [check, setCheck] = useState(null);
  const [saved, setSaved] = useState(null);

  const run = async (busyText, action, fallback) => {
    setBusy(busyText);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setMessage(error.response?.data?.message || fallback);
    } finally {
      setBusy("");
    }
  };

  const handleDownload = () =>
    run(BUSY.DOWNLOAD, async () => {
      const response = await downloadSetupTemplate(type);
      triggerBlobDownload(response.data, info.fileName);
    }, "Failed to download the Excel.");

  const checkFile = (selected) =>
    run(BUSY.CHECK, async () => setCheck(await uploadSetupFile(type, selected, SETUP_IMPORT_MODES.CHECK)), "Failed to check the file. Choose it again.");

  const handleFileSelect = (event) => {
    const selected = event.target.files[0];
    // Lets the same file be chosen again after it was corrected.
    event.target.value = "";
    if (!selected) return;
    setCheck(null);
    setSaved(null);
    setFile(selected);
    const violation = findUploadRuleViolation(selected, UPLOAD_RULES.BULK_UPLOAD);
    if (violation) setMessage(violation);
    else checkFile(selected);
  };

  const handleSave = () =>
    run(BUSY.SAVE, async () => {
      const result = await uploadSetupFile(type, file, SETUP_IMPORT_MODES.SAVE);
      setCheck(null);
      setSaved(result);
      if (result.savedCount) onSaved?.();
    }, "The save did not finish. Choose the file again to see what is still to be saved.");

  const canSave = Boolean(check && !check.errors.length && check.changes.length) && !busy;
  const inputId = `setup-import-${type}`;

  return (
    <Dialog open onClose={busy ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 700, pb: 1 }}>Bulk Upload - {info.label}</DialogTitle>
      <Divider />
      <DialogContent sx={{ py: 3 }}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{info.hint}</Typography>
        <Button variant="outlined" size="small" startIcon={<Download />} disabled={Boolean(busy)} onClick={handleDownload} sx={{ mb: 2, textTransform: "none", fontWeight: 600 }}>
          Download Excel with current data
        </Button>

        <Box sx={{ border: "2px dashed #CBD5E1", borderRadius: 1.5, p: 2.5, textAlign: "center", background: "#F8FAFC" }}>
          <input type="file" id={inputId} accept={UPLOAD_RULES.BULK_UPLOAD.accept} disabled={Boolean(busy)} onChange={handleFileSelect} style={{ display: "none" }} />
          <label htmlFor={inputId} style={{ cursor: busy ? "default" : "pointer" }}>
            <CloudUpload color="primary" sx={{ fontSize: 40 }} />
            <Typography variant="subtitle1" fontWeight={600}>{file ? file.name : "Click to select the Excel file"}</Typography>
            <UploadRequirementsHint rule={UPLOAD_RULES.BULK_UPLOAD} sx={{ fontSize: "0.75rem" }} />
          </label>
        </Box>

        {busy && <Box sx={{ mt: 2 }}><LinearProgress /><Typography variant="caption">{busy}</Typography></Box>}
        {message && <Alert severity="error" sx={{ mt: 2 }}>{message}</Alert>}

        {check?.warnings.map((warning) => <Alert key={warning} severity="warning" sx={{ mt: 1 }}>{warning}</Alert>)}
        {check?.errors.length > 0 && <ErrorList title="Nothing will be saved until these are corrected in the Excel:" errors={check.errors} />}
        {check && !check.errors.length && (
          <Alert severity="info" sx={{ mt: 2 }}>
            {check.changes.length
              ? `${check.rowCount} rows read, ${check.changes.length} will change. Nothing is saved yet - check the list and press Save.`
              : `${check.rowCount} rows read. Everything is already the same, there is nothing to save.`}
          </Alert>
        )}
        {check?.changes.length > 0 && <ChangeTable changes={check.changes} />}

        {saved?.savedCount > 0 && <Alert severity="success" sx={{ mt: 2 }}>{saved.savedCount} row(s) saved.</Alert>}
        {saved?.errors.length > 0 && <ErrorList title="These rows were not saved:" errors={saved.errors} />}
        {saved && !saved.savedCount && !saved.errors.length && <Alert severity="info" sx={{ mt: 2 }}>There was nothing left to save.</Alert>}
      </DialogContent>
      <Divider />
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} color="inherit" disabled={Boolean(busy)} sx={{ textTransform: "none", fontWeight: 600 }}>{saved ? "Close" : "Cancel"}</Button>
        <Button variant="contained" color="success" onClick={handleSave} disabled={!canSave} sx={{ textTransform: "none", fontWeight: 600 }}>
          Save{canSave ? ` ${check.changes.length} change(s)` : ""}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default SetupImportDialog;
