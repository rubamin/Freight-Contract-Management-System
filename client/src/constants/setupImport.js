// Bulk upload of the admin set-up pages. The type keys are used in the URL -
// keep in sync with server/constants/setupImport.js.
export const SETUP_IMPORT_TYPES = {
  USERS: "users",
  MODULE_PERMISSIONS: "module-permissions",
  LOCATION_ACCESS: "location-access",
  HIERARCHY: "hierarchy",
  APPROVAL_MATRIX: "approval-matrix",
  PROFIT_CENTER_ACCOUNTS: "profit-center-accounts",
  MASTER_APPROVAL: "master-approval",
};

export const SETUP_IMPORT_MODES = { CHECK: "check", SAVE: "save" };

export const SETUP_IMPORT_INFO = {
  [SETUP_IMPORT_TYPES.USERS]: {
    label: "Users",
    fileName: "Users.xlsx",
    hint: "Matched by Email: a new e-mail creates a user and sends the login e-mail, an existing one is updated.",
  },
  [SETUP_IMPORT_TYPES.MODULE_PERMISSIONS]: {
    label: "Module permissions",
    fileName: "Module_Permissions.xlsx",
    hint: "One row per user, one column per module: None, View, View+Add, View+Edit or Full. A blank cell keeps the saved access.",
  },
  [SETUP_IMPORT_TYPES.LOCATION_ACCESS]: {
    label: "Location access",
    fileName: "Location_Access.xlsx",
    hint: "One row per user, one column per profit center: None, View, View+Add, View+Edit or Full. A blank cell keeps the saved access.",
  },
  [SETUP_IMPORT_TYPES.HIERARCHY]: {
    label: "Hierarchy & Profit Centers",
    fileName: "Hierarchy_Profit_Centers.xlsx",
    hint: "One row per location with its Company, SBU and Plant. Names that do not exist yet are added; nothing is deleted.",
  },
  [SETUP_IMPORT_TYPES.APPROVAL_MATRIX]: {
    label: "Approval Matrix",
    fileName: "Approval_Matrix.xlsx",
    hint: "One row per Division and Section. Write people by full name, separated by commas. The row replaces the saved one.",
  },
  [SETUP_IMPORT_TYPES.PROFIT_CENTER_ACCOUNTS]: {
    label: "Accounts by Profit Center",
    fileName: "Accounts_by_Profit_Center.xlsx",
    hint: "One row per profit center with its Accounts users. Blank = nobody.",
  },
  [SETUP_IMPORT_TYPES.MASTER_APPROVAL]: {
    label: "Master Approval",
    fileName: "Master_Approval.xlsx",
    hint: "One row per master: whether Add and Edit need approval, and who approves.",
  },
};

// Saving users sends one e-mail per new user, which can take minutes.
export const SETUP_IMPORT_TIMEOUT_MS = 10 * 60 * 1000;
