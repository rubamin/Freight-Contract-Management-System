// Main Admin > Email Templates. Lists every email the system sends (fixed
// list, see services/emailTemplates/definitions.js) and lets the Admin
// edit the subject / heading / body / button of each, stop / start it, and
// change the logo, header, footer and line colours every email shares.
// Templates cannot be created or deleted; "Restore default" brings back
// the built-in text.
const { sendMail } = require("../services/mailer.service");
const { writeAuditLog } = require("../services/crud.service");
const templates = require("../services/emailTemplates");

const SUBJECT_MAX = 300;
const HEADING_MAX = 300;
const BUTTON_LABEL_MAX = 60;
const HTML_MAX = 200000;
// AuditLogs.ActionType is VARCHAR(20).
const AUDIT = Object.freeze({
  UPDATED: "EMAIL_TPL_UPDATE",
  RESET: "EMAIL_TPL_RESET",
  STOPPED: "EMAIL_TPL_STOP",
  STARTED: "EMAIL_TPL_START",
  LAYOUT: "EMAIL_LAYOUT",
});

const audit = (req, actionType, key, newData = null) =>
  writeAuditLog({ req, tableName: "EmailTemplates", recordId: null, actionType, newData: { key, ...(newData || {}) } }).catch(() => {});

const describe = (definition) => ({
  key: definition.key,
  name: definition.name,
  group: definition.group,
  trigger: definition.trigger,
  recipient: definition.recipient,
});

const statusFields = (current) => ({
  isEnabled: current.isEnabled,
  canDisable: current.canDisable,
  statusChangedAt: current.statusChangedAt,
  statusChangedByName: current.statusChangedByName,
});

const findDefinitionOr404 = (req, res) => {
  const definition = templates.getDefinition(req.params.key);
  if (!definition) res.status(404).json({ success: false, message: "No such email template." });
  return definition;
};

const templateInput = (body) => ({
  subject: String(body?.subject || "").trim(),
  heading: String(body?.heading || "").trim(),
  bodyHtml: String(body?.bodyHtml || ""),
  buttonLabel: String(body?.buttonLabel || "").trim(),
  showButton: body?.showButton !== false,
});

const templateInputError = ({ subject, heading, bodyHtml, buttonLabel }) => {
  if (!subject) return "Subject is required.";
  if (subject.length > SUBJECT_MAX) return `Subject can be at most ${SUBJECT_MAX} characters.`;
  if (heading.length > HEADING_MAX) return `Heading can be at most ${HEADING_MAX} characters.`;
  if (!bodyHtml.replace(/<[^>]*>/g, "").trim()) return "The mail body cannot be empty.";
  if (bodyHtml.length > HTML_MAX) return "The mail body is too long.";
  if (buttonLabel.length > BUTTON_LABEL_MAX) return `Button text can be at most ${BUTTON_LABEL_MAX} characters.`;
  return null;
};

const layoutInput = (body) => ({
  showLogo: body?.showLogo !== false,
  headerHtml: String(body?.headerHtml ?? ""),
  footerHtml: String(body?.footerHtml ?? ""),
  accountLineColor: String(body?.accountLineColor || ""),
  lineColor: String(body?.lineColor || ""),
});

const sendServerError = (res, error, what) => {
  console.error(`Email templates: failed to ${what}:`, error);
  const tablesMissing = /Invalid object name '(dbo\.)?Email(Templates|Layout|TemplateStatus)'/i.test(error?.message || "");
  return res.status(500).json({
    success: false,
    message: tablesMissing
      ? "Email templates are not set up in the database yet: run database/migration_v21.sql."
      : `Server error while trying to ${what}.`,
  });
};

/** GET /api/admin/email-templates */
const listTemplates = async (req, res) => {
  try {
    const rows = await Promise.all(templates.DEFINITIONS.map(async (definition) => {
      const current = await templates.getTemplate(definition.key);
      return {
        ...describe(definition),
        subject: current.subject,
        isCustomized: current.isCustomized,
        updatedAt: current.updatedAt,
        updatedByName: current.updatedByName,
        ...statusFields(current),
      };
    }));
    return res.json({ success: true, data: rows });
  } catch (error) {
    return sendServerError(res, error, "load the email templates");
  }
};

/** GET /api/admin/email-templates/:key */
const getTemplateDetails = async (req, res) => {
  const definition = findDefinitionOr404(req, res);
  if (!definition) return undefined;
  try {
    const current = await templates.getTemplate(definition.key);
    const sampleCta = definition.cta ? definition.cta(templates.sampleValues(definition.key)) : null;
    return res.json({
      success: true,
      data: {
        ...describe(definition),
        placeholders: definition.placeholders.map(({ key, label, sample, html }) => ({
          key, label, html: Boolean(html), sample: html ? "(table)" : sample,
        })),
        hasButton: Boolean(definition.cta),
        defaultButtonLabel: sampleCta?.label || null,
        buttonLabel: current.buttonLabel || "",
        showButton: current.showButton,
        subject: current.subject,
        heading: current.heading || "",
        bodyHtml: current.bodyHtml,
        isCustomized: current.isCustomized,
        updatedAt: current.updatedAt,
        updatedByName: current.updatedByName,
        ...statusFields(current),
      },
    });
  } catch (error) {
    return sendServerError(res, error, "load the email template");
  }
};

/** PUT /api/admin/email-templates/:key */
const updateTemplate = async (req, res) => {
  const definition = findDefinitionOr404(req, res);
  if (!definition) return undefined;
  const input = templateInput(req.body);
  const inputError = templateInputError(input);
  if (inputError) return res.status(400).json({ success: false, message: inputError });
  try {
    await templates.saveTemplate(definition.key, input, req.user.UserID);
    await audit(req, AUDIT.UPDATED, definition.key);
    return res.json({ success: true, message: `"${definition.name}" saved. The next email uses the new text.` });
  } catch (error) {
    return sendServerError(res, error, "save the email template");
  }
};

/** POST /api/admin/email-templates/:key/reset */
const restoreTemplateDefault = async (req, res) => {
  const definition = findDefinitionOr404(req, res);
  if (!definition) return undefined;
  try {
    await templates.resetTemplate(definition.key);
    await audit(req, AUDIT.RESET, definition.key);
    return res.json({ success: true, message: `"${definition.name}" is back to the default text.` });
  } catch (error) {
    return sendServerError(res, error, "restore the default text");
  }
};

/** PUT /api/admin/email-templates/:key/enabled  Body: { enabled } */
const setEnabled = async (req, res) => {
  const definition = findDefinitionOr404(req, res);
  if (!definition) return undefined;
  const enabled = req.body?.enabled !== false;
  try {
    await templates.setTemplateEnabled(definition.key, enabled, req.user.UserID);
  } catch (error) {
    if (/cannot be stopped/.test(error.message)) return res.status(400).json({ success: false, message: error.message });
    return sendServerError(res, error, "switch the email on / off");
  }
  await audit(req, enabled ? AUDIT.STARTED : AUDIT.STOPPED, definition.key);
  return res.json({
    success: true,
    message: enabled
      ? `"${definition.name}" is ON again: the system sends it.`
      : `"${definition.name}" is STOPPED: the system will not send it until you start it again.`,
  });
};

/**
 * POST /api/admin/email-templates/:key/preview
 * Body: unsaved { subject, heading, bodyHtml, buttonLabel, showButton } and/or { layout }.
 */
const previewTemplate = async (req, res) => {
  const definition = findDefinitionOr404(req, res);
  if (!definition) return undefined;
  try {
    const rendered = await templates.renderTemplate(definition.key, templates.sampleValues(definition.key), {
      template: req.body?.bodyHtml !== undefined ? templateInput(req.body) : undefined,
      layout: req.body?.layout ? layoutInput(req.body.layout) : undefined,
      forPreview: true,
    });
    return res.json({ success: true, data: { subject: rendered.subject, html: rendered.html } });
  } catch (error) {
    return sendServerError(res, error, "build the preview");
  }
};

/** POST /api/admin/email-templates/:key/test  - unsaved text, sample values, to the signed-in Admin. */
const sendTestEmail = async (req, res) => {
  const definition = findDefinitionOr404(req, res);
  if (!definition) return undefined;
  const input = templateInput(req.body);
  const inputError = templateInputError(input);
  if (inputError) return res.status(400).json({ success: false, message: inputError });
  const to = req.user?.Email;
  if (!to) return res.status(400).json({ success: false, message: "Your account has no email to send the test to." });
  try {
    const rendered = await templates.renderTemplate(definition.key, templates.sampleValues(definition.key), { template: input });
    await sendMail({ to, ...rendered, subject: `[TEST] ${rendered.subject}` });
    return res.json({ success: true, message: `Test email sent to ${to} (with sample values).` });
  } catch (error) {
    console.error("Email templates: test email failed:", error);
    return res.status(502).json({ success: false, message: `Test email could not be sent: ${error.message}` });
  }
};

// ---- layout: logo / header / footer / line colours ----------------------

const layoutResponse = async () => {
  const layout = await templates.getLayout();
  return {
    showLogo: layout.showLogo,
    headerHtml: layout.headerHtml,
    footerHtml: layout.footerHtml,
    logoUrl: layout.logo ? templates.logoDataUri(layout.logo) : null,
    logoName: layout.logo?.name || null,
    isDefaultLogo: !layout.logo || Boolean(layout.logo.isDefault),
    accountLineColor: layout.accountLineColor,
    lineColor: layout.lineColor,
    isCustomized: layout.isCustomized,
    updatedAt: layout.updatedAt,
    updatedByName: layout.updatedByName,
    defaults: templates.DEFAULT_LAYOUT,
  };
};

/** GET /api/admin/email-templates/layout */
const getLayoutSettings = async (req, res) => {
  try {
    return res.json({ success: true, data: await layoutResponse() });
  } catch (error) {
    return sendServerError(res, error, "load the email layout");
  }
};

/** PUT /api/admin/email-templates/layout */
const updateLayout = async (req, res) => {
  const input = layoutInput(req.body);
  if (input.headerHtml.length > HTML_MAX || input.footerHtml.length > HTML_MAX) {
    return res.status(400).json({ success: false, message: "The header or footer is too long." });
  }
  if (["accountLineColor", "lineColor"].some((k) => input[k] && !templates.validColor(input[k]))) {
    return res.status(400).json({ success: false, message: "Choose the line colours with the colour picker (format #rrggbb)." });
  }
  try {
    await templates.saveLayout(input, req.user.UserID);
    await audit(req, AUDIT.LAYOUT, "layout");
    return res.json({ success: true, message: "Header, footer and line colours saved. Every email uses them from now on.", data: await layoutResponse() });
  } catch (error) {
    return sendServerError(res, error, "save the header and footer");
  }
};

/** POST /api/admin/email-templates/layout/logo  (multipart, field "logo") */
const uploadLogo = async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: "Choose a logo image (PNG, JPG or GIF, max 1 MB)." });
  try {
    await templates.saveLogo(req.file, req.user.UserID);
    await audit(req, AUDIT.LAYOUT, "logo", { file: req.file.originalname });
    return res.json({ success: true, message: "Logo uploaded. Every email uses it from now on.", data: await layoutResponse() });
  } catch (error) {
    return sendServerError(res, error, "save the logo");
  }
};

/** DELETE /api/admin/email-templates/layout/logo  (back to the built-in logo) */
const removeLogo = async (req, res) => {
  try {
    await templates.saveLogo(null, req.user.UserID);
    await audit(req, AUDIT.LAYOUT, "logo", { file: "default" });
    return res.json({ success: true, message: "The built-in Rubamin logo is used again.", data: await layoutResponse() });
  } catch (error) {
    return sendServerError(res, error, "remove the logo");
  }
};

/** POST /api/admin/email-templates/layout/reset */
const restoreLayoutDefault = async (req, res) => {
  try {
    await templates.resetLayout();
    await audit(req, AUDIT.LAYOUT, "layout-reset");
    return res.json({ success: true, message: "Logo, header, footer and line colours are back to the defaults.", data: await layoutResponse() });
  } catch (error) {
    return sendServerError(res, error, "restore the default layout");
  }
};

module.exports = {
  listTemplates,
  getTemplateDetails,
  updateTemplate,
  restoreTemplateDefault,
  setEnabled,
  previewTemplate,
  sendTestEmail,
  getLayoutSettings,
  updateLayout,
  uploadLogo,
  removeLogo,
  restoreLayoutDefault,
};
