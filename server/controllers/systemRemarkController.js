// Main Admin > System Remarks: the wording of every remark the system
// writes by itself (invoice audit and deviation remarks, approval timeline,
// created / updated history). Fixed list (services/systemRemarks/
// definitions.js): remarks can be reworded or restored, never added or
// deleted. A change applies to remarks written from now on.
const { writeAuditLog } = require("../services/crud.service");
const systemRemarks = require("../services/systemRemarks");
const { placeholdersIn } = require("../utils/templateText");

const findDefinitionOr404 = (req, res) => {
  const definition = systemRemarks.getDefinition(req.params.key);
  if (!definition) res.status(404).json({ success: false, message: "No such system remark." });
  return definition;
};

const textError = (definition, text) => {
  if (!text.trim()) return "The remark text cannot be empty.";
  if (text.length > systemRemarks.TEXT_MAX) return `The remark can be at most ${systemRemarks.TEXT_MAX} characters.`;
  const allowed = new Set(definition.placeholders.map((p) => p.key));
  const unknown = placeholdersIn(text).filter((key) => !allowed.has(key));
  if (unknown.length) return `Unknown value(s): ${unknown.map((k) => `{{${k}}}`).join(", ")}. Use the values listed for this remark.`;
  if ((text.match(/\[\[/g) || []).length !== (text.match(/\]\]/g) || []).length) return "Every [[ needs a matching ]].";
  return null;
};

const audit = (req, actionType, key) =>
  writeAuditLog({ req, tableName: "SystemRemarkTemplates", recordId: null, actionType, newData: { key } }).catch(() => {});

const sendServerError = (res, error, what) => {
  console.error(`System remarks: failed to ${what}:`, error);
  const tableMissing = /Invalid object name '(dbo\.)?SystemRemarkTemplates'/i.test(error?.message || "");
  return res.status(500).json({
    success: false,
    message: tableMissing ? "System remarks are not set up in the database yet: run database/migration_v21.sql." : `Server error while trying to ${what}.`,
  });
};

/** GET /api/admin/system-remarks */
const listRemarks = async (req, res) => {
  try {
    await systemRemarks.reload();
    return res.json({ success: true, data: systemRemarks.listRemarks() });
  } catch (error) {
    return sendServerError(res, error, "load the system remarks");
  }
};

/** POST /api/admin/system-remarks/:key/preview  Body: { text } */
const previewRemark = (req, res) => {
  const definition = findDefinitionOr404(req, res);
  if (!definition) return undefined;
  const text = String(req.body?.text ?? "");
  return res.json({
    success: true,
    data: { preview: systemRemarks.previewRemark(definition.key, text), problem: textError(definition, text) },
  });
};

/** PUT /api/admin/system-remarks/:key  Body: { text } */
const updateRemark = async (req, res) => {
  const definition = findDefinitionOr404(req, res);
  if (!definition) return undefined;
  const text = String(req.body?.text ?? "");
  const problem = textError(definition, text);
  if (problem) return res.status(400).json({ success: false, message: problem });
  try {
    await systemRemarks.saveRemark(definition.key, text.trim(), req.user.UserID);
    await audit(req, "SYS_REMARK_UPDATE", definition.key);
    return res.json({ success: true, message: `"${definition.name}" saved. Remarks written from now on use the new text.` });
  } catch (error) {
    return sendServerError(res, error, "save the remark");
  }
};

/** POST /api/admin/system-remarks/:key/reset */
const resetRemark = async (req, res) => {
  const definition = findDefinitionOr404(req, res);
  if (!definition) return undefined;
  try {
    await systemRemarks.resetRemark(definition.key);
    await audit(req, "SYS_REMARK_RESET", definition.key);
    return res.json({ success: true, message: `"${definition.name}" is back to the default text.` });
  } catch (error) {
    return sendServerError(res, error, "restore the default text");
  }
};

module.exports = { listRemarks, previewRemark, updateRemark, resetRemark };
