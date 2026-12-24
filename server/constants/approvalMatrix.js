// Approval Matrix constants - keep in sync with
// client/src/constants/approvalMatrix.js. Database CHECK constraints
// (migration_v20.sql) use the same literal values.

const SECTIONS = {
  IMPORT_TRANSPORT: "IMPORT_TRANSPORT",
  EXPORT_TRANSPORT: "EXPORT_TRANSPORT",
  DOMESTIC_INBOUND: "DOMESTIC_INBOUND",
  DOMESTIC_OUTBOUND: "DOMESTIC_OUTBOUND",
};

const SECTION_LABELS = {
  [SECTIONS.IMPORT_TRANSPORT]: "Import - Transport",
  [SECTIONS.EXPORT_TRANSPORT]: "Export - Transport",
  [SECTIONS.DOMESTIC_INBOUND]: "Domestic - Inbound",
  [SECTIONS.DOMESTIC_OUTBOUND]: "Domestic - Outbound",
};

// Section used when a contract type has no ContractTypeSections row.
const DEFAULT_SECTION = SECTIONS.DOMESTIC_OUTBOUND;

// ApprovalMatrixUsers.MatrixRole values.
//   PROCESSOR  - parks / processes the bills (enters invoices)
//   APPROVER_1 - first approval of extra-expense invoices
//   APPROVER_2 - second approval of extra-expense invoices
const MATRIX_ROLES = {
  PROCESSOR: "PROCESSOR",
  APPROVER_1: "APPROVER_1",
  APPROVER_2: "APPROVER_2",
};

// ApprovalMatrix.ProcessingMode values (sheet "Remark").
const PROCESSING_MODES = {
  MANUAL: "MANUAL",
  P2P: "P2P",
};

// Fixed step orders of every invoice workflow. Orders never shift, so an
// invoice already in flight keeps pointing at the right step even when a
// level has no users (that level is simply skipped).
const MATRIX_STEPS = {
  APPROVER_1: { StepOrder: 1, StepName: "Approver 1" },
  APPROVER_2: { StepOrder: 2, StepName: "Approver 2" },
  ACCOUNTS: { StepOrder: 3, StepName: "Accounts" },
};

module.exports = {
  SECTIONS,
  SECTION_LABELS,
  DEFAULT_SECTION,
  MATRIX_ROLES,
  PROCESSING_MODES,
  MATRIX_STEPS,
};
