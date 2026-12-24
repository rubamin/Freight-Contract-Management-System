// Approval Matrix constants - keep in sync with
// server/constants/approvalMatrix.js.

export const APPROVAL_MATRIX_PATH = "/admin/approval-matrix";

export const SECTIONS = {
  IMPORT_TRANSPORT: "IMPORT_TRANSPORT",
  EXPORT_TRANSPORT: "EXPORT_TRANSPORT",
  DOMESTIC_INBOUND: "DOMESTIC_INBOUND",
  DOMESTIC_OUTBOUND: "DOMESTIC_OUTBOUND",
};

export const SECTION_LABELS = {
  [SECTIONS.IMPORT_TRANSPORT]: "Import - Transport",
  [SECTIONS.EXPORT_TRANSPORT]: "Export - Transport",
  [SECTIONS.DOMESTIC_INBOUND]: "Domestic - Inbound",
  [SECTIONS.DOMESTIC_OUTBOUND]: "Domestic - Outbound",
};

export const SECTION_ORDER = [
  SECTIONS.IMPORT_TRANSPORT,
  SECTIONS.EXPORT_TRANSPORT,
  SECTIONS.DOMESTIC_INBOUND,
  SECTIONS.DOMESTIC_OUTBOUND,
];

export const PROCESSING_MODE_OPTIONS = [
  { value: "", label: "-" },
  { value: "MANUAL", label: "Manual" },
  { value: "P2P", label: "P2P System" },
];

export const MATRIX_ROLE_LABELS = {
  PROCESSOR: "Processor",
  APPROVER_1: "Approver 1",
  APPROVER_2: "Approver 2",
};

// "1001 · Metal Halol 1001" - how a location / profit center is shown.
export const formatProfitCenter = (location) => {
  const code = location?.ProfitCenterCode ?? location?.profitCenterCode;
  const name = location?.LocationName ?? location?.locationName ?? "";
  return code ? `${code} · ${name}` : name;
};
