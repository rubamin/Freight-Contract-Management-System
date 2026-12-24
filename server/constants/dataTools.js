const { ADMIN_ROLE_NAME } = require("./roles");

// Tables owned by a user row. Cleared before the user itself is removed by
// a single-user hard delete (services/userService.js).
const USER_CHILD_TABLES = [
  "UserModulePermission",
  "UserLocationPermission",
  "UserPreferences",
  "AccessRequest",
  "Notifications",
  "ApprovalWorkflowStepUsers",
  "ApprovalMatrixUsers",
  "ProfitCenterAccounts",
  "MasterApprovalApprovers",
  // Shares first (drafts shared with the user), then the user's own drafts;
  // shares of those drafts are removed by ON DELETE CASCADE.
  "InvoiceDraftShares",
  "InvoiceDrafts",
  "PasswordHistories",
  "PasswordOtps",
];

// Typed words the Admin must enter before data is deleted / replaced.
const DATA_TOOLS_CONFIRM_WORDS = Object.freeze({ clear: "DELETE", restore: "RESTORE" });

// AuditLogs.ActionType is VARCHAR(20), so these must stay short.
const DATA_TOOLS_AUDIT_ACTIONS = Object.freeze({
  backup: "DATA_BACKUP",
  clear: "DATA_CLEAR",
  clearTable: "DATA_TABLE_CLEAR",
  restore: "DATA_RESTORE",
});

const escapeSqlString = (value) => String(value).replace(/'/g, "''");

// Users with the Admin role are never deleted (and so neither are the rows
// that must point at them, e.g. their permissions and password history).
const KEEP_ADMIN_USERS =
  "[Users].[RoleID] NOT IN (SELECT ar.[RoleID] FROM [Roles] ar " +
  `WHERE LOWER(ar.[RoleName]) = LOWER('${escapeSqlString(ADMIN_ROLE_NAME)}'))`;

// Every table belongs to exactly one module. The order of the tables inside
// a module does not matter: the delete order comes from the database's own
// foreign keys. Every table name here is a fixed server-side constant and
// the only table names ever put into Data Tools SQL.
//
//   filters   - { table: sql } rows of that table that a clear deletes
//               (everything else is kept).
//   dangerous - shown with a warning in the UI.
//   readOnly  - shown with row counts only; no backup / clear / restore.
const DATA_TOOLS_MODULES = [
  {
    key: "invoices",
    name: "Invoices & approvals",
    description:
      "Invoices with their items, item charges, verification, approval tasks, approval history and workflow timeline. Invoice notifications keep their text but lose the invoice link (clear Notifications separately).",
    tables: [
      "InvoiceHeader",
      "InvoiceItems",
      "InvoiceItemCharges",
      "InvoiceVerification",
      "InvoiceApprovalTasks",
      "InvoiceApprovalHistory",
      "InvoiceWorkflowEvents",
    ],
  },
  {
    key: "drafts",
    name: "Invoice drafts",
    description: "Saved invoice drafts and the drafts shared with other users.",
    tables: ["InvoiceDrafts", "InvoiceDraftShares"],
  },
  {
    key: "contracts",
    name: "Contracts",
    description:
      "Contract Master with rate matrix, charges, zone rates and tariff rates / zones / charges. Invoices keep their rows but lose the contract link.",
    tables: [
      "ContractMaster",
      "ContractRateMatrix",
      "ContractCharges",
      "ContractZoneRates",
      "ContractTariffRates",
      "ContractTariffZones",
      "ContractTariffCharges",
    ],
  },
  {
    key: "vendors",
    name: "Vendors",
    description: "Vendor Master with vendor GST numbers. Invoices need their vendor, so clear Invoices first.",
    tables: ["Vendors", "VendorGST"],
  },
  { key: "destinations", name: "Destination Master", description: "Destinations used by contracts and invoice items.", tables: ["DestinationMaster"] },
  { key: "weights", name: "Weight Master", description: "Weight slabs used by contracts and invoice items.", tables: ["WeightMaster"] },
  { key: "vehicleTypes", name: "Vehicle Type Master", description: "Vehicle types used by contracts and invoices.", tables: ["VehicleTypes"] },
  { key: "customers", name: "Customer Master", description: "Customer Master.", tables: ["CustomerMaster"] },
  {
    key: "approvals",
    name: "Approval matrix & workflows",
    description:
      "Division x Section approval matrix and its users, contract type sections, profit center accounts, approval config and the per-location approval workflow (settings, steps, step users).",
    tables: [
      "ApprovalMatrix",
      "ApprovalMatrixUsers",
      "ContractTypeSections",
      "ProfitCenterAccounts",
      "ApprovalConfig",
      "ApprovalWorkflowSettings",
      "ApprovalWorkflowSteps",
      "ApprovalWorkflowStepUsers",
    ],
  },
  {
    key: "masterApprovals",
    name: "Master approvals",
    description: "Master approval settings, their approvers and the pending / decided master change requests.",
    tables: ["MasterApprovalSettings", "MasterApprovalApprovers", "MasterChangeRequests"],
  },
  {
    key: "users",
    name: "Users (Admins kept)",
    description:
      "User Master with module / location permissions, preferences, access requests, password history and reset codes. Users with the Admin role (and their rows) are always KEPT.",
    tables: [
      "Users",
      "UserModulePermission",
      "UserLocationPermission",
      "UserPreferences",
      "AccessRequest",
      "PasswordHistories",
      "PasswordOtps",
    ],
    filters: { Users: KEEP_ADMIN_USERS },
  },
  {
    key: "notifications",
    name: "Notifications",
    description: "In-app notification history of every user.",
    tables: ["Notifications"],
  },
  {
    key: "audit",
    name: "Audit log",
    description: "History of who changed what. The Data Tools action itself is logged again afterwards.",
    tables: ["AuditLogs"],
  },
  {
    key: "org",
    name: "Org hierarchy",
    description:
      "Companies, SBUs (divisions), plant hierarchy, plant locations and plants. Almost everything else points at these: users lose their location rights and invoices / contracts lose their location or plant.",
    tables: ["Companies", "SBUs", "PlantsHierarchy", "PlantLocations", "Plants"],
    dangerous: true,
  },
  {
    key: "emailTemplates",
    name: "Email templates & system remarks",
    description:
      "Edited e-mail text, e-mail logo / header / footer, stopped e-mails and system remark templates (back to the built-in text when cleared).",
    tables: ["EmailTemplates", "EmailTemplateStatus", "EmailLayout", "SystemRemarkTemplates"],
  },
  {
    key: "reference",
    name: "Reference data (read only)",
    description: "Roles and invoice / contract statuses. The app needs these, so they cannot be cleared here.",
    tables: ["Roles", "StatusMaster"],
    readOnly: true,
  },
];

module.exports = {
  USER_CHILD_TABLES,
  DATA_TOOLS_CONFIRM_WORDS,
  DATA_TOOLS_AUDIT_ACTIONS,
  DATA_TOOLS_MODULES,
};
