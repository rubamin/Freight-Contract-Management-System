const { SETUP_IMPORT_TYPES, SETUP_IMPORT_MODES, SETUP_IMPORT_AUDIT_ACTION } = require("../../constants/setupImport");
const { HttpError } = require("../../utils/httpError");
const { describeSequelizeError } = require("../../utils/dbErrorHelper");
const { writeAuditLog } = require("../crud.service");
const { buildTemplateWorkbook, readDataRows } = require("./workbook");
const { usersImporter, modulePermissionsImporter, locationAccessImporter } = require("./peopleImporters");
const { approvalMatrixImporter, profitCenterAccountsImporter, masterApprovalImporter } = require("./approvalImporters");
const { hierarchyImporter } = require("./hierarchyImporter");

// Each importer has: load() -> ctx, columns(ctx), currentRows(ctx),
// plan(rows, ctx, actor) -> { errors, changes, warnings }, and either
// applyEach(change) - rows saved one by one - or applyAll(changes) - all
// rows in one transaction.
const IMPORTERS = {
  [SETUP_IMPORT_TYPES.USERS]: usersImporter,
  [SETUP_IMPORT_TYPES.MODULE_PERMISSIONS]: modulePermissionsImporter,
  [SETUP_IMPORT_TYPES.LOCATION_ACCESS]: locationAccessImporter,
  [SETUP_IMPORT_TYPES.HIERARCHY]: hierarchyImporter,
  [SETUP_IMPORT_TYPES.APPROVAL_MATRIX]: approvalMatrixImporter,
  [SETUP_IMPORT_TYPES.PROFIT_CENTER_ACCOUNTS]: profitCenterAccountsImporter,
  [SETUP_IMPORT_TYPES.MASTER_APPROVAL]: masterApprovalImporter,
};

const getImporter = (type) => {
  if (!Object.hasOwn(IMPORTERS, type)) throw new HttpError(404, "Bulk upload is not available for this page.");
  return IMPORTERS[type];
};

// The Excel of a page, already filled with what is saved now.
const buildTemplate = async (type) => {
  const importer = getImporter(type);
  const ctx = await importer.load();
  const workbook = buildTemplateWorkbook({
    sheetName: importer.sheetName,
    title: importer.title,
    instructions: importer.instructions,
    columns: importer.columns(ctx),
    rows: importer.currentRows(ctx),
    userList: ctx.userList,
  });
  return { workbook, fileName: `${importer.fileName}.xlsx` };
};

const applyChanges = async (importer, changes, context) => {
  if (importer.applyAll) {
    await importer.applyAll(changes, context);
    return { saved: changes, errors: [] };
  }
  const saved = [];
  const errors = [];
  for (const change of changes) {
    try {
      await importer.applyEach(change, context);
      saved.push(change);
    } catch (error) {
      errors.push({ row: change.row, message: `${change.item} was NOT saved: ${describeSequelizeError(error)}` });
    }
  }
  return { saved, errors };
};

const toPublicChange = ({ row, item, kind, details }) => ({ row, item, kind, details });

/**
 * Checks an uploaded file, and in save mode applies it. When any row has an
 * error nothing at all is saved.
 */
const runImport = async ({ type, mode, buffer, user, ip }) => {
  const importer = getImporter(type);
  const ctx = await importer.load();
  const rows = readDataRows(buffer, {
    sheetName: importer.sheetName, columns: importer.columns(ctx), strictHeaders: importer.strictHeaders,
  });
  if (!rows.length) throw new HttpError(400, "The file has no data rows.");

  const plan = importer.plan(rows, ctx, user);
  const result = { rowCount: rows.length, errors: plan.errors, warnings: plan.warnings, changes: plan.changes.map(toPublicChange), savedCount: 0 };
  if (mode !== SETUP_IMPORT_MODES.SAVE || plan.errors.length || !plan.changes.length) return result;

  const { saved, errors } = await applyChanges(importer, plan.changes, { ctx, actor: user, ip });
  if (saved.length) {
    await writeAuditLog({
      req: { user, ip }, tableName: importer.tableName, recordId: null,
      actionType: SETUP_IMPORT_AUDIT_ACTION, newData: saved.map(toPublicChange),
    });
  }
  return { ...result, errors, changes: saved.map(toPublicChange), savedCount: saved.length };
};

module.exports = { buildTemplate, runImport };
