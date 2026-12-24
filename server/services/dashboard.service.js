const { Op, fn, col, literal } = require("sequelize");
const {
  InvoiceHeader,
  InvoiceVerification,
  Vendor,
  ContractMaster,
} = require("../models");
const { VERIFICATION_STATUS_DISCREPANCY } = require("../constants/invoiceStatus");
const { CONTRACT_STATUS } = require("../constants/contractStatus");
const { APPROVAL_STATUS } = require("../constants/approvalWorkflow");
const { getInvoiceAccessWhere } = require("../utils/invoiceAccess");

const TOP_VENDOR_LIMIT = 8;
const TOP_DISCREPANCY_LIMIT = 6;
// Invoices with no ApprovalStatus yet (never submitted into the workflow).
const NOT_SUBMITTED = "NOT_SUBMITTED";

const toNumber = (value) => Number(value || 0);

const buildDateRangeWhere = (from, to) => {
  if (!from && !to) return {};
  const range = {};
  if (from) range[Op.gte] = from;
  if (to) range[Op.lte] = to;
  return { InvoiceDate: range };
};

const combineWhere = (dateWhere, accessWhere) =>
  accessWhere ? { [Op.and]: [dateWhere, accessWhere] } : dateWhere;

// Invoice count + billed amount in the period.
const getInvoiceTotals = async (where) => {
  const [row] = await InvoiceHeader.findAll({
    attributes: [
      [fn("COUNT", col("InvoiceID")), "totalInvoices"],
      [fn("SUM", col("TotalInvoiceAmount")), "totalBilledAmount"],
    ],
    where,
    raw: true,
  });
  return {
    totalInvoices: toNumber(row?.totalInvoices),
    totalBilledAmount: toNumber(row?.totalBilledAmount),
  };
};

// Discrepancy count + net difference amount (billed - contract).
const getDiscrepancyTotals = async (where) => {
  const [row] = await InvoiceVerification.findAll({
    attributes: [
      [fn("COUNT", col("VerificationID")), "discrepancyCount"],
      [fn("SUM", col("DifferenceAmount")), "discrepancyAmount"],
    ],
    where: { VerificationStatus: VERIFICATION_STATUS_DISCREPANCY },
    include: [{ model: InvoiceHeader, as: "invoice", attributes: [], where, required: true }],
    raw: true,
  });
  return {
    discrepancyCount: toNumber(row?.discrepancyCount),
    discrepancyAmount: toNumber(row?.discrepancyAmount),
  };
};

const getActiveContractCount = () =>
  ContractMaster.count({ where: { Status: CONTRACT_STATUS.ACTIVE } });

// Count + amount per approval status. Every status is always returned (zero
// when empty) so the chart legend and KPI cards stay stable.
const getApprovalBreakdown = async (where) => {
  const rows = await InvoiceHeader.findAll({
    attributes: [
      "ApprovalStatus",
      [fn("COUNT", col("InvoiceID")), "count"],
      [fn("SUM", col("TotalInvoiceAmount")), "amount"],
    ],
    where,
    group: ["ApprovalStatus"],
    raw: true,
  });

  const order = [
    APPROVAL_STATUS.PENDING_APPROVAL,
    APPROVAL_STATUS.APPROVED,
    APPROVAL_STATUS.PRE_APPROVED,
    APPROVAL_STATUS.REJECTED,
    NOT_SUBMITTED,
  ];
  const byStatus = Object.fromEntries(order.map((status) => [status, { status, count: 0, amount: 0 }]));
  rows.forEach((row) => {
    const status = row.ApprovalStatus || NOT_SUBMITTED;
    const bucket = byStatus[status] || (byStatus[status] = { status, count: 0, amount: 0 });
    bucket.count += toNumber(row.count);
    bucket.amount += toNumber(row.amount);
  });
  return order.map((status) => byStatus[status]);
};

// Month-wise invoices, discrepancies and billed amount in one series.
const getMonthlyTrend = async (where) => {
  const monthExpr = "FORMAT([InvoiceHeader].[InvoiceDate], 'yyyy-MM')";
  const invoiceRows = await InvoiceHeader.findAll({
    attributes: [
      [literal(monthExpr), "month"],
      [fn("COUNT", col("InvoiceHeader.InvoiceID")), "invoices"],
      [fn("SUM", col("InvoiceHeader.TotalInvoiceAmount")), "amount"],
    ],
    where,
    group: [literal(monthExpr)],
    raw: true,
  });

  const discrepancyMonthExpr = "FORMAT([invoice].[InvoiceDate], 'yyyy-MM')";
  const discrepancyRows = await InvoiceVerification.findAll({
    attributes: [
      [literal(discrepancyMonthExpr), "month"],
      [fn("COUNT", col("VerificationID")), "discrepancies"],
    ],
    where: { VerificationStatus: VERIFICATION_STATUS_DISCREPANCY },
    include: [{ model: InvoiceHeader, as: "invoice", attributes: [], where, required: true }],
    group: [literal(discrepancyMonthExpr)],
    raw: true,
    subQuery: false,
  });

  const map = {};
  const ensure = (month) =>
    (map[month] = map[month] || { month, invoices: 0, discrepancies: 0, amount: 0 });
  invoiceRows.forEach((row) => {
    if (!row.month) return;
    const entry = ensure(row.month);
    entry.invoices = toNumber(row.invoices);
    entry.amount = toNumber(row.amount);
  });
  discrepancyRows.forEach((row) => {
    if (!row.month) return;
    ensure(row.month).discrepancies = toNumber(row.discrepancies);
  });

  return Object.values(map).sort((a, b) => a.month.localeCompare(b.month));
};

// Top vendors by billed amount (with invoice count).
const getTopVendors = async (where) => {
  const rows = await InvoiceHeader.findAll({
    attributes: [
      [col("InvoiceHeader.VendorID"), "VendorID"],
      [fn("COUNT", col("InvoiceHeader.InvoiceID")), "count"],
      [fn("SUM", col("InvoiceHeader.TotalInvoiceAmount")), "amount"],
    ],
    where,
    include: [{ model: Vendor, as: "vendor", attributes: ["VendorName"] }],
    group: ["InvoiceHeader.VendorID", "vendor.VendorID", "vendor.VendorName"],
    order: [[literal("amount"), "DESC"]],
    subQuery: false,
    raw: true,
  });

  return rows.slice(0, TOP_VENDOR_LIMIT).map((row) => ({
    vendorId: row.VendorID,
    vendorName: row["vendor.VendorName"] || "Unknown",
    count: toNumber(row.count),
    amount: toNumber(row.amount),
  }));
};

// Largest discrepancies (by absolute difference) for the review list.
const getTopDiscrepancies = async (where) => {
  const rows = await InvoiceVerification.findAll({
    attributes: ["InvoiceID", "ExpectedAmount", "InvoiceAmount", "DifferenceAmount"],
    where: { VerificationStatus: VERIFICATION_STATUS_DISCREPANCY },
    include: [
      {
        model: InvoiceHeader,
        as: "invoice",
        attributes: ["InvoiceNumber", "InvoiceDate", "ApprovalStatus"],
        where,
        required: true,
        include: [{ model: Vendor, as: "vendor", attributes: ["VendorName"] }],
      },
    ],
    order: [[literal("ABS([InvoiceVerification].[DifferenceAmount])"), "DESC"]],
    limit: TOP_DISCREPANCY_LIMIT,
    subQuery: false,
    raw: true,
  });

  return rows.map((row) => ({
    invoiceId: row.InvoiceID,
    invoiceNumber: row["invoice.InvoiceNumber"],
    invoiceDate: row["invoice.InvoiceDate"],
    approvalStatus: row["invoice.ApprovalStatus"] || NOT_SUBMITTED,
    vendorName: row["invoice.vendor.VendorName"] || "Unknown",
    expectedAmount: toNumber(row.ExpectedAmount),
    invoiceAmount: toNumber(row.InvoiceAmount),
    differenceAmount: toNumber(row.DifferenceAmount),
  }));
};

const getDashboardSummary = async ({ from, to, user }) => {
  const accessWhere = await getInvoiceAccessWhere(user);
  const where = combineWhere(buildDateRangeWhere(from, to), accessWhere);

  const [
    invoiceTotals,
    discrepancyTotals,
    activeContractCount,
    approvalBreakdown,
    monthlyTrend,
    topVendors,
    topDiscrepancies,
  ] = await Promise.all([
    getInvoiceTotals(where),
    getDiscrepancyTotals(where),
    getActiveContractCount(),
    getApprovalBreakdown(where),
    getMonthlyTrend(where),
    getTopVendors(where),
    getTopDiscrepancies(where),
  ]);

  return {
    ...invoiceTotals,
    ...discrepancyTotals,
    activeContractCount,
    approvalBreakdown,
    monthlyTrend,
    topVendors,
    topDiscrepancies,
  };
};

module.exports = { getDashboardSummary };
