const fs = require("fs");
const path = require("path");
const { QueryTypes } = require("sequelize");
const sequelize = require("../config/database");
const { sendTemplatedEmail } = require("./emailTemplates");
const { CLIENT_URL } = require("../constants/email");

// Kinds of workflow mails. A workflow action only collects notices; they
// are delivered after the transaction commits, so a mail is never sent
// for a change that was rolled back.
const NOTICE_KINDS = {
  UPLOADER_SUBMITTED: "UPLOADER_SUBMITTED",
  ACTION_REQUIRED: "ACTION_REQUIRED",
  FOR_INFORMATION: "FOR_INFORMATION",
  FINAL_APPROVED: "FINAL_APPROVED",
  REJECTED: "REJECTED",
  REMINDER: "REMINDER",
  SUMMARY: "SUMMARY",
};

// Uploader mails go out first: the user who entered the data hears about
// the discrepancy before the approver does.
const KIND_ORDER = Object.values(NOTICE_KINDS);

const APPROVALS_PATH = "/approvals";
const INVOICES_PATH = "/invoices";
const UPLOADS_DIR = path.resolve(__dirname, "../uploads");

const AUDIT_LABELS = {
  PRE_APPROVED: "Pre-Approved",
  APPROVED: "Approved",
  DISCREPANCY: "Discrepancy",
};

const escapeHtml = (value) =>
  String(value ?? "-").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);

const formatMoney = (value) => `&#8377; ${(Number.parseFloat(value) || 0).toFixed(2)}`;

const formatDate = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? escapeHtml(value) : date.toISOString().slice(0, 10);
};

// Notice kind -> editable Email Template (Main Admin > Email Templates)
// and the page its button opens.
const describeKind = (notice) => {
  switch (notice.kind) {
    case NOTICE_KINDS.UPLOADER_SUBMITTED:
      return notice.sentTo
        ? { templateKey: "invoice_discrepancy_submitted", linkPath: INVOICES_PATH }
        : { templateKey: "invoice_discrepancy_no_workflow", linkPath: INVOICES_PATH };
    case NOTICE_KINDS.ACTION_REQUIRED:
      return { templateKey: "invoice_action_required", linkPath: APPROVALS_PATH };
    case NOTICE_KINDS.FOR_INFORMATION:
      return { templateKey: "invoice_shared_for_information", linkPath: INVOICES_PATH };
    case NOTICE_KINDS.FINAL_APPROVED:
      return { templateKey: "invoice_approved", linkPath: INVOICES_PATH };
    case NOTICE_KINDS.REJECTED:
      return { templateKey: "invoice_rejected", linkPath: INVOICES_PATH };
    case NOTICE_KINDS.REMINDER:
      return { templateKey: "invoice_reminder", linkPath: APPROVALS_PATH };
    default:
      return { templateKey: "invoice_summary", linkPath: INVOICES_PATH };
  }
};

const MAX_NUMBERS_IN_SUBJECT = 3;
const describeInvoiceNumbers = (invoices) => {
  const numbers = invoices.map((invoice) => invoice.InvoiceNumber).filter(Boolean);
  const extra = numbers.length - MAX_NUMBERS_IN_SUBJECT;
  return `${numbers.slice(0, MAX_NUMBERS_IN_SUBJECT).join(", ")}${extra > 0 ? ` +${extra}` : ""}`;
};

const buildRowsHtml = (invoices) => invoices.map((invoice, index) => `
  <tr>
    <td style="border:1px solid #ddd;padding:6px;">${index + 1}</td>
    <td style="border:1px solid #ddd;padding:6px;">${escapeHtml(invoice.InvoiceNumber)}</td>
    <td style="border:1px solid #ddd;padding:6px;">${formatDate(invoice.InvoiceDate)}</td>
    <td style="border:1px solid #ddd;padding:6px;">${escapeHtml(invoice.VendorName)}</td>
    <td style="border:1px solid #ddd;padding:6px;">${escapeHtml(invoice.LocationName)}</td>
    <td style="border:1px solid #ddd;padding:6px;">${escapeHtml(invoice.FromStation)} &rarr; ${escapeHtml(invoice.ToStation)}</td>
    <td style="border:1px solid #ddd;padding:6px;">${escapeHtml(invoice.LRNumber)}</td>
    <td style="border:1px solid #ddd;padding:6px;">${formatMoney(invoice.TotalInvoiceAmount)}</td>
    <td style="border:1px solid #ddd;padding:6px;">${formatMoney(invoice.ExpectedAmount)}</td>
    <td style="border:1px solid #ddd;padding:6px;">${escapeHtml(AUDIT_LABELS[invoice.VerificationStatus] || invoice.VerificationStatus)}</td>
    <td style="border:1px solid #ddd;padding:6px;">${escapeHtml(invoice.Remarks)}</td>
  </tr>`).join("");

const HEADER_CELLS = ["#", "Invoice No", "Invoice Date", "Vendor", "Location", "Route", "LR No", "Billed Amount", "Contract Price", "Audit", "System Remarks"];

// The {{invoiceTable}} placeholder of the invoice workflow templates.
const buildInvoiceTableHtml = (invoices) => `
    <table style="border-collapse:collapse;width:100%;font-size:12px;">
      <thead>
        <tr style="background:#f2f2f2;">
          ${HEADER_CELLS.map((cell) => `<th style="border:1px solid #ddd;padding:6px;text-align:left;">${cell}</th>`).join("")}
        </tr>
      </thead>
      <tbody>${buildRowsHtml(invoices)}</tbody>
    </table>`;

// Stored invoice documents (uploads/<file>) attached to the mail, limited
// to the uploads directory.
const collectAttachments = (invoices) => {
  const seen = new Set();
  return invoices
    .flatMap((invoice) => [invoice.Doc1Path, invoice.Doc2Path, invoice.Doc3Path])
    .filter(Boolean)
    .map((docPath) => {
      const fileName = String(docPath).replace(/\\/g, "/").split("/").pop();
      const absolutePath = path.resolve(UPLOADS_DIR, fileName);
      if (seen.has(absolutePath) || !absolutePath.startsWith(`${UPLOADS_DIR}${path.sep}`) || !fs.existsSync(absolutePath)) {
        return null;
      }
      seen.add(absolutePath);
      return { filename: fileName, path: absolutePath };
    })
    .filter(Boolean);
};

const getRecipientEmails = async (userIds) => {
  const ids = [...new Set(userIds.filter((id) => id != null).map(Number))];
  if (!ids.length) return new Map();
  const users = await sequelize.query(
    "SELECT UserID, Email FROM Users WHERE UserID IN (:ids) AND Email IS NOT NULL",
    { replacements: { ids }, type: QueryTypes.SELECT }
  );
  return new Map(users.map((user) => [Number(user.UserID), user.Email]));
};

const groupKey = (notice) => [
  notice.kind,
  notice.stepName || "",
  notice.actorName || "",
  notice.remarks || "",
  notice.sentTo || "",
  [...new Set(notice.recipientUserIds.map(Number))].sort().join(","),
].join("|");

// One mail per kind + recipients, listing every invoice of that group, so
// an invoice with several trips (one row each) is not mailed row by row.
const groupNotices = (notices) => {
  const groups = new Map();
  notices
    .filter((notice) => notice.recipientUserIds.length)
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
    .forEach((notice) => {
      const key = groupKey(notice);
      const group = groups.get(key) || { notice, invoices: [] };
      group.invoices.push(notice.invoice);
      groups.set(key, group);
    });
  return [...groups.values()];
};

// Sends every collected notice. Never throws: the workflow change is
// already committed, so failures are returned for the caller to report.
const deliverNotices = async (notices) => {
  const failures = [];
  if (!notices.length) return { failures };

  const emails = await getRecipientEmails(notices.flatMap((notice) => notice.recipientUserIds));
  for (const { notice, invoices } of groupNotices(notices)) {
    const to = [...new Set(notice.recipientUserIds.map((id) => emails.get(Number(id))).filter(Boolean))];
    if (!to.length) continue;
    const { templateKey, linkPath } = describeKind(notice);
    try {
      await sendTemplatedEmail(templateKey, {
        to,
        vars: {
          invoiceNumbers: describeInvoiceNumbers(invoices),
          invoiceCount: invoices.length,
          invoiceTable: buildInvoiceTableHtml(invoices),
          link: `${CLIENT_URL}${linkPath}`,
          stepName: notice.stepName || "",
          actorName: notice.actorName || "",
          sentTo: notice.sentTo || "",
          remarks: notice.remarks || "",
        },
        attachments: collectAttachments(invoices),
      });
    } catch (error) {
      console.error("Workflow mail failed:", error);
      failures.push(`${templateKey} mail to ${to.join(", ")}: ${error.message}`);
    }
  }
  return { failures };
};

// Mail failures do not undo a committed workflow change; they are added to
// the API response so the user knows a mail did not go out.
const withMailWarnings = (message, failures) =>
  failures.length ? `${message} Some emails could not be sent: ${failures.join("; ")}` : message;

module.exports = {
  NOTICE_KINDS,
  deliverNotices,
  withMailWarnings,
};
