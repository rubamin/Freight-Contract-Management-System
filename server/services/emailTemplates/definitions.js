// The FIXED list of emails the system sends. The Main Admin can edit the
// subject, heading, body and button of each one (Email Templates screen)
// and stop / start it, but cannot add or delete templates: the list lives
// here, in code.
//
// Each definition:
//   key          - stable id, stored in EmailTemplates.TemplateKey
//   name, group  - shown in the admin list
//   trigger      - when the system sends it
//   recipient    - who gets it
//   canDisable   - false for the emails people need to sign in (new
//                  account, admin reset, forgot-password code)
//   placeholders - {{key}} values the subject / heading / body can use.
//                  sample = what the preview shows. html: true = the value
//                  is ready-made HTML (a table) and is not escaped.
//   defaults     - the built-in subject / heading / body
//   cta(values)  - optional button, built from the values
//
// Ordinary placeholder values are HTML-escaped when put into the body, so
// a name like "A & B" can never break the layout.

const APP_NAME = "Freight Invoice Management System";
const SAMPLE_SITE = "https://freight.example.com";

const GROUPS = Object.freeze({
  ACCOUNT: "Account & password",
  INVOICE: "Invoice approval workflow",
  DRAFT: "Invoice drafts",
  MASTER: "Master approvals",
});

const P = (html) => `<p>${html}</p>`;

// Grey "details" card (login ID, password, request details...). Table
// based, so it looks the same in Outlook, Gmail and on phones. mono = the
// values in a typewriter font (passwords, codes).
const MONO_VALUE = "font-family:Consolas, 'Courier New', monospace; font-size:15px; ";
const detailsCard = (title, rows, { mono = true } = {}) =>
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px; background:#f8fafc; border:1px solid #e2e8f0; border-left:4px solid #1e3a8a; border-radius:8px;">' +
  (title ? `<tr><td colspan="2" style="padding:12px 16px 4px; font-size:12px; font-weight:700; letter-spacing:.6px; text-transform:uppercase; color:#1e3a8a;">${title}</td></tr>` : "") +
  rows.map(([label, value], i) =>
    `<tr><td style="padding:8px 16px; ${i ? "border-top:1px solid #e2e8f0; " : ""}width:40%; color:#64748b;">${label}</td>` +
    `<td style="padding:8px 16px; ${i ? "border-top:1px solid #e2e8f0; " : ""}${mono ? MONO_VALUE : ""}font-weight:700; color:#111827; word-break:break-all;">${value}</td></tr>`
  ).join("") +
  "</table>";

// Coloured note box. tone: info (blue) or warning (amber).
const TONES = { info: ["#eff6ff", "#2563eb"], warning: ["#fffbeb", "#d97706"] };
const noteBox = (html, tone = "info") =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;"><tr><td style="padding:12px 16px; background:${TONES[tone][0]}; border-left:4px solid ${TONES[tone][1]}; border-radius:6px; color:#374151;">${html}</td></tr></table>`;

const codeBox = (codeKey, minutesKey) =>
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px;"><tr><td align="center" style="padding:18px; background:#f8fafc; border:2px dashed #2563eb; border-radius:10px;">' +
  `<div style="font-family:Consolas, 'Courier New', monospace; font-size:34px; line-height:42px; font-weight:700; letter-spacing:8px; color:#111827;">{{${codeKey}}}</div>` +
  `</td></tr><tr><td align="center" style="padding:8px 0 0; color:#64748b;">Valid for <strong>{{${minutesKey}}} minutes</strong>, one use only.</td></tr></table>`;

const signature = "<p>Regards,<br/><strong>{{appName}} Team</strong></p>";

const signInCta = (values) => ({ label: "Sign in", url: values.signInUrl });
const linkCta = (label) => (values) => ({ label, url: values.link });

// Shared placeholders -------------------------------------------------
const appNameP = { key: "appName", label: "Application name", sample: APP_NAME };
const nameP = { key: "name", label: "User name", sample: "Ravi Patel" };
const loginIdP = { key: "loginId", label: "Login ID (e-mail)", sample: "ravi.patel@rubamin.com" };
const tempPasswordP = { key: "tempPassword", label: "Temporary password", sample: "Xy7#kP2m@Qa9L" };
const signInUrlP = { key: "signInUrl", label: "Sign-in link", sample: `${SAMPLE_SITE}/login` };
const lockedUntilP = { key: "lockedUntil", label: "Locked until", sample: "01 Dec 2026, 14:35" };
const maxAttemptsP = { key: "maxAttempts", label: "Wrong passwords before lock", sample: "5" };
const lockMinutesP = { key: "lockMinutes", label: "Lock time (minutes)", sample: "15" };

const SAMPLE_INVOICE_TABLE =
  '<table style="border-collapse:collapse; width:100%; font-size:12px;"><thead><tr style="background:#f2f2f2;">' +
  ["#", "Invoice No", "Vendor", "Route", "Billed", "Contract", "Audit", "System Remarks"].map((h) => `<th style="border:1px solid #ddd; padding:6px; text-align:left;">${h}</th>`).join("") +
  "</tr></thead><tbody><tr>" +
  ["1", "INV-2041", "EKTA Transport", "Vadodara &rarr; Mumbai", "&#8377; 12,500.00", "&#8377; 12,000.00", "Discrepancy", "Discrepancy detected! Expected rate: Rs 12000.00, Billed: Rs 12500.00, Variance: Rs 500.00. Deviation: Rs 500.00 (4.17%) above contract."]
    .map((c) => `<td style="border:1px solid #ddd; padding:6px;">${c}</td>`).join("") +
  "</tr></tbody></table>";

const invoiceP = [
  { key: "invoiceNumbers", label: "Invoice numbers (first 3, +N more)", sample: "INV-2041" },
  { key: "invoiceCount", label: "Number of invoices", sample: "1" },
  { key: "invoiceTable", label: "Invoice table (number, vendor, route, amounts, audit, system remarks)", sample: SAMPLE_INVOICE_TABLE, html: true },
  { key: "link", label: "Link to the page", sample: `${SAMPLE_SITE}/approvals` },
  appNameP,
];
const stepNameP = { key: "stepName", label: "Approval step", sample: "Approver 1" };
const actorNameP = { key: "actorName", label: "Who acted (approver / sender)", sample: "Payal Chokshi" };

const SAMPLE_MASTER_TABLE = detailsCard("", [
  ["Request #", "42"], ["Master", "Vendor Master"], ["Action", "Add"], ["Record", "EKTA Transport"], ["Requested by", "Ravi Patel"],
], { mono: false });
const masterP = [
  { key: "requestId", label: "Request number", sample: "42" },
  { key: "masterName", label: "Master", sample: "Vendor Master" },
  { key: "action", label: "Action (Add / Edit / ...)", sample: "Add" },
  { key: "recordLabel", label: "Record", sample: "EKTA Transport" },
  { key: "detailsTable", label: "Request details table", sample: SAMPLE_MASTER_TABLE, html: true },
  { key: "link", label: "Link to Master Approvals", sample: `${SAMPLE_SITE}/master-approvals` },
  appNameP,
];

// ---------------------------------------------------------------------
const DEFINITIONS = [
  // ---------------- Account & password ----------------
  {
    key: "new_account",
    name: "New account details",
    group: GROUPS.ACCOUNT,
    canDisable: false,
    trigger: "User Master: the Admin adds a new user.",
    recipient: "The new user",
    placeholders: [nameP, loginIdP, tempPasswordP, signInUrlP, appNameP],
    defaults: {
      subject: "{{appName}} - Welcome! Your Account Login Details",
      heading: "Welcome to the {{appName}}",
      bodyHtml:
        P("Dear <strong>{{name}}</strong>,") +
        P("Welcome to the <strong>{{appName}}</strong>! An account has been created for you. Your login details are:") +
        detailsCard("Login Details", [["Login ID", "{{loginId}}"], ["Temporary Password", "{{tempPassword}}"]]) +
        noteBox("<strong>Important:</strong> on your first sign-in you will be asked to set your own password before you can continue.", "warning") +
        "{{button}}" +
        P("For security reasons, please do not share your login details with anyone. If you cannot sign in, contact the system administrator.") +
        signature,
    },
    cta: signInCta,
  },
  {
    key: "admin_password_reset",
    name: "Password reset by admin",
    group: GROUPS.ACCOUNT,
    canDisable: false,
    trigger: "User Master: the Admin clicks \"E-mail new password\".",
    recipient: "The user",
    placeholders: [nameP, loginIdP, tempPasswordP, signInUrlP, appNameP],
    defaults: {
      subject: "Your {{appName}} Password Has Been Reset",
      heading: "Your Password Has Been Reset",
      bodyHtml:
        P("Hi <strong>{{name}}</strong>,") +
        P("Your password for the <strong>{{appName}}</strong> has been reset by the system administrator. Your previous password no longer works. Your new login details are:") +
        detailsCard("Your Login Credentials", [["Login ID", "{{loginId}}"], ["Temporary Password", "{{tempPassword}}"]]) +
        noteBox("Sign in with the temporary password. You will be asked to set a new password before you can use the system. Do not share your login details with anyone.") +
        P("If you did not expect this reset, contact your system administrator.") +
        signature,
    },
    cta: signInCta,
  },
  {
    key: "password_otp",
    name: "Forgot password code",
    group: GROUPS.ACCOUNT,
    canDisable: false,
    trigger: "Sign-in page: the user uses \"Forgot password\".",
    recipient: "The user",
    placeholders: [nameP, { key: "code", label: "6-digit code", sample: "482915" }, { key: "validMinutes", label: "Minutes the code is valid", sample: "10" }, appNameP],
    defaults: {
      subject: "Your {{appName}} Password Reset Code",
      heading: "Password Reset Request",
      bodyHtml:
        P("Hi <strong>{{name}}</strong>,") +
        P("We received a request to reset the password of your <strong>{{appName}}</strong> account. Enter this code on the <strong>Forgot Password</strong> page:") +
        codeBox("code", "validMinutes") +
        noteBox("Do not share this code with anyone. If you did not ask for a reset, ignore this email - your password stays the same.") +
        signature,
    },
    cta: null,
  },
  {
    key: "password_changed",
    name: "Password changed",
    group: GROUPS.ACCOUNT,
    trigger: "A user sets a new password (first sign-in, Forgot Password or My Profile).",
    recipient: "The user",
    placeholders: [nameP, signInUrlP, appNameP],
    defaults: {
      subject: "Your {{appName}} Password Has Been Changed",
      heading: "Your Password Has Been Changed",
      bodyHtml:
        P("Hi <strong>{{name}}</strong>,") +
        P("The password of your <strong>{{appName}}</strong> account was <strong style=\"color:#16a34a;\">changed successfully</strong>. If you made this change, no action is needed.") +
        noteBox("<strong>Didn't change your password?</strong> Use <strong>Forgot Password</strong> on the sign-in page straight away, or contact your system administrator.", "warning") +
        signature,
    },
    cta: signInCta,
  },
  {
    key: "account_locked_user",
    name: "Account locked (to the user)",
    group: GROUPS.ACCOUNT,
    trigger: "A wrong password is entered too many times in a row.",
    recipient: "The user whose account is locked",
    placeholders: [nameP, loginIdP, lockedUntilP, maxAttemptsP, lockMinutesP, appNameP],
    defaults: {
      subject: "{{appName}} - Your account is locked",
      heading: "Your account is locked",
      bodyHtml:
        P("Hi {{name}},") +
        P("A wrong password was entered {{maxAttempts}} times in a row for your account, so it is locked for {{lockMinutes}} minutes.") +
        detailsCard("", [["Locked until", "{{lockedUntil}}"]]) +
        P("Wait until then and sign in again, or contact the IT department, who can reset your password straight away. If this was not you, contact the IT department."),
    },
    cta: null,
  },
  {
    key: "account_locked_admin",
    name: "Account locked (to the admins)",
    group: GROUPS.ACCOUNT,
    trigger: "A user's account is locked after too many wrong passwords.",
    recipient: "Every active Admin",
    placeholders: [nameP, loginIdP, lockedUntilP, { key: "ipAddress", label: "IP address", sample: "10.10.4.21" }, maxAttemptsP, lockMinutesP, signInUrlP, appNameP],
    defaults: {
      subject: "{{appName}} - Account locked: {{loginId}}",
      heading: "A user account was locked",
      bodyHtml:
        P("{{name}} entered a wrong password {{maxAttempts}} times in a row, so the account is locked for {{lockMinutes}} minutes.") +
        detailsCard("", [["User", "{{name}}"], ["Login ID", "{{loginId}}"], ["Locked until", "{{lockedUntil}}"], ["From IP address", "{{ipAddress}}"]]) +
        P("It unlocks by itself when the time is up. To unlock it now, open User Master and use \"E-mail new password\" for this user.") +
        P("If the user did not try to sign in, someone else may be guessing the password."),
    },
    cta: signInCta,
  },

  // ---------------- Invoice approval workflow ----------------
  {
    key: "invoice_discrepancy_submitted",
    name: "Discrepancy - sent for approval (to uploader)",
    group: GROUPS.INVOICE,
    trigger: "An invoice is saved and the audit finds a discrepancy; it goes to the first approver.",
    recipient: "The user who entered the invoice",
    placeholders: [...invoiceP, stepNameP, { key: "sentTo", label: "Sent to (approver names)", sample: "Payal Chokshi" }],
    defaults: {
      subject: "Invoice discrepancy - sent for approval - {{invoiceNumbers}}",
      heading: "Freight Invoice Approval",
      bodyHtml: P("The audit found a discrepancy on the invoice(s) you entered. They have been sent to <strong>{{sentTo}}</strong> ({{stepName}}) for approval.") + "{{invoiceTable}}",
    },
    cta: linkCta("Open in Freight Invoice"),
  },
  {
    key: "invoice_discrepancy_no_workflow",
    name: "Discrepancy - no approver set (to uploader)",
    group: GROUPS.INVOICE,
    trigger: "An invoice has a discrepancy but no approver is set in the Approval Matrix.",
    recipient: "The user who entered the invoice",
    placeholders: invoiceP,
    defaults: {
      subject: "Invoice discrepancy - no approver set - {{invoiceNumbers}}",
      heading: "Freight Invoice Approval",
      bodyHtml: P("The audit found a discrepancy on the invoice(s) you entered, but no approval workflow is set for this location. Please contact the administrator.") + "{{invoiceTable}}",
    },
    cta: linkCta("Open in Freight Invoice"),
  },
  {
    key: "invoice_action_required",
    name: "Approval required (to approver)",
    group: GROUPS.INVOICE,
    trigger: "An invoice reaches an approval step.",
    recipient: "The approvers of that step",
    placeholders: [...invoiceP, stepNameP],
    defaults: {
      subject: "Action required: invoice approval ({{stepName}}) - {{invoiceNumbers}}",
      heading: "Freight Invoice Approval",
      bodyHtml: P("The invoice(s) below are waiting for your approval at step <strong>{{stepName}}</strong>.") + "{{invoiceTable}}",
    },
    cta: linkCta("Open My Approvals"),
  },
  {
    key: "invoice_shared_for_information",
    name: "Shared for information (to Accounts / info step)",
    group: GROUPS.INVOICE,
    trigger: "An invoice is approved (or needs no approval) and reaches an information step such as Accounts.",
    recipient: "The users of that step",
    placeholders: [...invoiceP, stepNameP, actorNameP],
    defaults: {
      subject: "Invoice shared with you ({{stepName}}) - {{invoiceNumbers}}",
      heading: "Freight Invoice Approval",
      bodyHtml: P("The invoice(s) below[[ were approved by <strong>{{actorName}}</strong> and]] are shared with you ({{stepName}}) for further processing.") + "{{invoiceTable}}",
    },
    cta: linkCta("Open in Freight Invoice"),
  },
  {
    key: "invoice_approved",
    name: "Invoice approved (to uploader)",
    group: GROUPS.INVOICE,
    trigger: "The last approver approves an invoice.",
    recipient: "The user who entered the invoice",
    placeholders: [...invoiceP, actorNameP],
    defaults: {
      subject: "Invoice approved - {{invoiceNumbers}}",
      heading: "Freight Invoice Approval",
      bodyHtml: P("Your invoice(s) below have been approved by <strong>{{actorName}}</strong>.") + "{{invoiceTable}}",
    },
    cta: linkCta("Open in Freight Invoice"),
  },
  {
    key: "invoice_rejected",
    name: "Invoice rejected (to uploader)",
    group: GROUPS.INVOICE,
    trigger: "An approver rejects an invoice.",
    recipient: "The user who entered the invoice",
    placeholders: [...invoiceP, stepNameP, actorNameP, { key: "remarks", label: "Rejection reason", sample: "Freight is above the contract rate." }],
    defaults: {
      subject: "Invoice rejected - {{invoiceNumbers}}",
      heading: "Freight Invoice Approval",
      bodyHtml:
        P("Your invoice(s) below were rejected by <strong>{{actorName}}</strong> at step <strong>{{stepName}}</strong>.") +
        noteBox("<strong>Reason:</strong> <em>{{remarks}}</em>", "warning") +
        P("Edit and save the invoice to send it for approval again.") +
        "{{invoiceTable}}",
    },
    cta: linkCta("Open in Freight Invoice"),
  },
  {
    key: "invoice_reminder",
    name: "Approval reminder (to approver)",
    group: GROUPS.INVOICE,
    trigger: "Invoice List: a user selects invoices and sends a reminder to the pending approvers.",
    recipient: "The approvers who have not acted yet",
    placeholders: [...invoiceP, stepNameP, actorNameP],
    defaults: {
      subject: "Reminder: invoice approval pending ({{stepName}}) - {{invoiceNumbers}}",
      heading: "Freight Invoice Approval",
      bodyHtml: P("Reminder from <strong>{{actorName}}</strong>: the invoice(s) below are still waiting for your approval at step <strong>{{stepName}}</strong>.") + "{{invoiceTable}}",
    },
    cta: linkCta("Open My Approvals"),
  },
  {
    key: "invoice_summary",
    name: "Selected invoices summary",
    group: GROUPS.INVOICE,
    trigger: "Invoice List: a user selects invoices and sends them by mail.",
    recipient: "The users the sender picks",
    placeholders: [...invoiceP, actorNameP],
    defaults: {
      subject: "Selected invoices summary - {{invoiceNumbers}}",
      heading: "Freight Invoice Approval",
      bodyHtml: P("Summary of the selected invoices, sent by <strong>{{actorName}}</strong>.") + "{{invoiceTable}}",
    },
    cta: linkCta("Open in Freight Invoice"),
  },

  // ---------------- Drafts ----------------
  {
    key: "draft_shared",
    name: "Invoice draft shared",
    group: GROUPS.DRAFT,
    trigger: "Add / Edit Invoice: a user shares a draft with other users.",
    recipient: "The users the draft is shared with",
    placeholders: [
      { key: "sharedByName", label: "Shared by", sample: "Ravi Patel" },
      { key: "draftTitle", label: "Draft title", sample: "FTL Outbound - 3 invoices" },
      { key: "draftKind", label: "What the draft holds", sample: "new invoice(s)" },
      { key: "comment", label: "Comment (may be blank)", sample: "Please add the LR copies and submit." },
      { key: "link", label: "Link to the draft", sample: `${SAMPLE_SITE}/invoices/add?draftId=12` },
      appNameP,
    ],
    defaults: {
      subject: "Invoice draft shared with you - {{draftTitle}}",
      heading: "Invoice draft shared with you",
      bodyHtml:
        P("<strong>{{sharedByName}}</strong> shared a draft of {{draftKind}} with you: <strong>{{draftTitle}}</strong>.") +
        "[[" + noteBox("{{comment}}") + "]]" +
        P("You can open the draft, edit it, save it again or submit it."),
    },
    cta: linkCta("Open the draft"),
  },

  // ---------------- Master approvals ----------------
  {
    key: "master_approval_required",
    name: "Master change - approval required",
    group: GROUPS.MASTER,
    trigger: "A user adds or edits a master that needs approval (Master Approval Workflow).",
    recipient: "The approvers of that master",
    placeholders: [...masterP, { key: "requestedBy", label: "Requested by", sample: "Ravi Patel" }],
    defaults: {
      subject: "Approval required: {{action}} {{masterName}}",
      heading: "Master change waiting for your approval",
      bodyHtml: P("<strong>{{requestedBy}}</strong> sent the change below for your approval. It is saved only after it is approved.") + "{{detailsTable}}",
    },
    cta: linkCta("Open Master Approvals"),
  },
  {
    key: "master_request_approved",
    name: "Master change approved",
    group: GROUPS.MASTER,
    trigger: "An approver approves a master change.",
    recipient: "The user who asked for the change",
    placeholders: [...masterP, actorNameP, { key: "remarks", label: "Approver's remarks", sample: "OK" }],
    defaults: {
      subject: "Your master change was approved",
      heading: "Master change approved",
      bodyHtml: P("<strong>{{actorName}}</strong> approved your change. It is now saved.") + "{{detailsTable}}",
    },
    cta: linkCta("Open Master Approvals"),
  },
  {
    key: "master_request_rejected",
    name: "Master change rejected",
    group: GROUPS.MASTER,
    trigger: "An approver rejects a master change.",
    recipient: "The user who asked for the change",
    placeholders: [...masterP, actorNameP, { key: "remarks", label: "Rejection reason", sample: "GST number does not match the PAN." }],
    defaults: {
      subject: "Your master change was rejected",
      heading: "Master change rejected",
      bodyHtml: P("<strong>{{actorName}}</strong> rejected your change. Nothing was saved.") + "{{detailsTable}}",
    },
    cta: linkCta("Open Master Approvals"),
  },
];

const BY_KEY = new Map(DEFINITIONS.map((definition) => [definition.key, definition]));

// Built-in header / footer shared by every email ({{year}} and
// {{appName}} work in both) and the built-in line colours.
const DEFAULT_LAYOUT = Object.freeze({
  showLogo: true,
  headerHtml: '<span style="font-weight:700; letter-spacing:1.2px; text-transform:uppercase; color:#1e3a8a;">Freight Invoice</span>',
  footerHtml: "This is an automated message from the {{appName}}. Please do not reply to this email.<br/>&copy; {{year}} Rubamin. All rights reserved.",
  accountLineColor: "#1e3a8a",
  lineColor: "#2563eb",
});

const getDefinition = (key) => BY_KEY.get(key) || null;
const canDisable = (definition) => definition.canDisable !== false;

module.exports = { APP_NAME, SAMPLE_SITE, GROUPS, DEFINITIONS, DEFAULT_LAYOUT, getDefinition, canDisable, detailsCard };
