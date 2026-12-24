// ==========================================================
// Admin > Data Tools (services/dataTools.service.js): per module copy to a
// backup, move to backup & clear, delete all, empty one table, restore from
// the backup, and start IDs from 1. Clearing / restoring needs the typed
// confirmation word, and every action is written to the audit log.
// ==========================================================
const dataTools = require("../services/dataTools.service");
const { writeAuditLog } = require("../services/crud.service");
const logger = require("../utils/logger");
const { DATA_TOOLS_CONFIRM_WORDS, DATA_TOOLS_AUDIT_ACTIONS } = require("../constants/dataTools");

const { total } = dataTools;

function sendError(res, error, what) {
  if (error instanceof dataTools.DataToolError) {
    return res.status(error.statusCode || 409).json({ success: false, message: error.message });
  }
  // Sequelize wraps SQL errors (e.g. "Validation error"); the database text is more useful.
  const detail = error.original?.message || error.message;
  logger.error(`Data tools: failed to ${what}`, { message: detail });
  return res.status(500).json({
    success: false,
    message: `Server error while trying to ${what}: ${detail}. Nothing was changed.`,
  });
}

const audit = (req, key, actionType, newData) =>
  writeAuditLog({
    req,
    tableName: `Data Tools: ${dataTools.moduleName(key)}`.slice(0, 100),
    recordId: null,
    actionType,
    newData: { module: key, ...newData },
  });

const confirmed = (req, res, word) => {
  if (String(req.body?.confirm || "").trim() === word) return true;
  res.status(400).json({ success: false, message: `Type ${word} to confirm.` });
  return false;
};

const unlinkedText = (unlinked) => (unlinked?.length ? `links cleared in ${unlinked.join(", ")}` : null);

/** GET /api/admin/data-tools */
const getOverview = async (req, res) => {
  try {
    return res.json({ success: true, modules: await dataTools.overview(), confirmWords: DATA_TOOLS_CONFIRM_WORDS });
  } catch (error) {
    return sendError(res, error, "load the modules");
  }
};

/** POST /api/admin/data-tools/:module/backup - copy only, nothing deleted. */
const backup = async (req, res) => {
  const key = req.params.module;
  try {
    const copied = await dataTools.backupModule(key, req.user.UserID);
    await audit(req, key, DATA_TOOLS_AUDIT_ACTIONS.backup, { copied, totalRows: total(copied) });
    return res.json({
      success: true,
      message: `${dataTools.moduleName(key)}: ${total(copied)} row(s) copied to the backup. Nothing was deleted.`,
    });
  } catch (error) {
    return sendError(res, error, "copy the data to the backup");
  }
};

/** POST /api/admin/data-tools/:module/clear  Body: { confirm: 'DELETE', backupFirst, resetIds } */
const clear = async (req, res) => {
  if (!confirmed(req, res, DATA_TOOLS_CONFIRM_WORDS.clear)) return undefined;
  const key = req.params.module;
  const backupFirst = Boolean(req.body.backupFirst);
  const resetIds = Boolean(req.body.resetIds);
  try {
    const result = await dataTools.clearModule(key, { backupFirst, resetIds }, req.user.UserID);
    const deleted = total(result.deleted);
    await audit(req, key, DATA_TOOLS_AUDIT_ACTIONS.clear, { backupFirst, resetIds, deleted: result.deleted, unlinked: result.unlinked });
    const parts = [`${dataTools.moduleName(key)}: ${deleted} row(s) deleted`];
    if (result.backedUp) parts.push(`${total(result.backedUp)} row(s) copied to the backup first`);
    if (resetIds) parts.push("new IDs start from 1");
    const links = unlinkedText(result.unlinked);
    if (links) parts.push(links);
    return res.json({ success: true, message: `${parts.join("; ")}.`, result });
  } catch (error) {
    return sendError(res, error, "clear the module");
  }
};

/** POST /api/admin/data-tools/:module/tables/:table/clear  Body: { confirm: 'DELETE', resetIds } (no backup) */
const clearOneTable = async (req, res) => {
  if (!confirmed(req, res, DATA_TOOLS_CONFIRM_WORDS.clear)) return undefined;
  const { module: key, table } = req.params;
  const resetIds = Boolean(req.body.resetIds);
  try {
    const result = await dataTools.clearTable(key, table, { resetIds });
    const deleted = total(result.deleted);
    await audit(req, key, DATA_TOOLS_AUDIT_ACTIONS.clearTable, { table, resetIds, deleted: result.deleted, unlinked: result.unlinked });
    const parts = [`${table}: ${deleted} row(s) deleted`];
    if (result.tables.length > 1) parts.push(`also emptied ${result.tables.filter((t) => t !== table).join(", ")}`);
    if (resetIds) parts.push("new IDs start from 1");
    const links = unlinkedText(result.unlinked);
    if (links) parts.push(links);
    return res.json({ success: true, message: `${parts.join("; ")}.`, result });
  } catch (error) {
    return sendError(res, error, "clear the table");
  }
};

/** POST /api/admin/data-tools/:module/restore  Body: { confirm: 'RESTORE' } */
const restore = async (req, res) => {
  if (!confirmed(req, res, DATA_TOOLS_CONFIRM_WORDS.restore)) return undefined;
  const key = req.params.module;
  try {
    const result = await dataTools.restoreModule(key);
    const restored = total(result.restored);
    await audit(req, key, DATA_TOOLS_AUDIT_ACTIONS.restore, { restored: result.restored, unlinked: result.unlinked });
    const parts = [`${dataTools.moduleName(key)}: replaced with the backup (${restored} row(s) restored)`];
    const links = unlinkedText(result.unlinked);
    if (links) parts.push(links);
    return res.json({ success: true, message: `${parts.join("; ")}.`, result });
  } catch (error) {
    return sendError(res, error, "restore the backup");
  }
};

module.exports = { getOverview, backup, clear, clearOneTable, restore };
