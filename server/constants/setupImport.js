// Bulk upload of the admin set-up pages (users, permissions, hierarchy and
// approvals). The type keys are used in the URL - keep in sync with
// client/src/constants/setupImport.js.
const SETUP_IMPORT_TYPES = {
  USERS: "users",
  MODULE_PERMISSIONS: "module-permissions",
  LOCATION_ACCESS: "location-access",
  HIERARCHY: "hierarchy",
  APPROVAL_MATRIX: "approval-matrix",
  PROFIT_CENTER_ACCOUNTS: "profit-center-accounts",
  MASTER_APPROVAL: "master-approval",
};

// check: validate and list the changes, save nothing. save: apply them.
const SETUP_IMPORT_MODES = { CHECK: "check", SAVE: "save" };

const CHANGE_KINDS = { NEW: "new", UPDATE: "update" };

// Access words used in the permission sheets.
const ACCESS_LEVELS = [
  { label: "None", flags: { canView: false, canAdd: false, canEdit: false }, aliases: ["no", "n"] },
  { label: "View", flags: { canView: true, canAdd: false, canEdit: false }, aliases: ["v", "viewonly"] },
  { label: "View+Add", flags: { canView: true, canAdd: true, canEdit: false }, aliases: ["va", "add"] },
  { label: "View+Edit", flags: { canView: true, canAdd: false, canEdit: true }, aliases: ["ve", "edit"] },
  { label: "Full", flags: { canView: true, canAdd: true, canEdit: true }, aliases: ["vae", "viewaddedit", "addedit", "all"] },
];

const SETUP_IMPORT_AUDIT_ACTION = "BULK_UPLOAD";

module.exports = { SETUP_IMPORT_TYPES, SETUP_IMPORT_MODES, CHANGE_KINDS, ACCESS_LEVELS, SETUP_IMPORT_AUDIT_ACTION };
