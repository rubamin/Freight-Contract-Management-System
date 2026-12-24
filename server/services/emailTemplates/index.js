// Editable email templates: loading, rendering and sending.
//
// Every system email goes through sendTemplatedEmail(key, ...). The text
// comes from the Main Admin's saved version (EmailTemplates) when there is
// one, otherwise from the built-in default in ./definitions.js. The logo,
// header, footer and line colours come from EmailLayout (or the defaults).
// The Main Admin can STOP an email (EmailTemplateStatus): a stopped email
// is not sent. The emails needed to sign in can't be stopped.
//
// Saved rows are cached for CACHE_MS and the cache is cleared on every
// save, so a change is used by the next email. If the tables don't exist
// yet (database/migration_v21.sql not run), the built-in text is used and
// emails keep working.
const fs = require("fs");
const path = require("path");
const { QueryTypes } = require("sequelize");
const sequelize = require("../../config/database");
const { sendMail } = require("../mailer.service");
const { CLIENT_URL } = require("../../constants/email");
const { fillTemplate } = require("../../utils/templateText");
const { buildEmailHtml, buttonHtml, escapeHtml, LOGO_CID, FONT_STACK, HEX_COLOR } = require("./layout");
const { APP_NAME, SAMPLE_SITE, GROUPS, DEFINITIONS, DEFAULT_LAYOUT, getDefinition, canDisable } = require("./definitions");

const CACHE_MS = 60 * 1000;
const DEFAULT_LOGO = Object.freeze({
  path: path.join(__dirname, "..", "..", "assets", "email", "rubamin-logo.png"),
  mime: "image/png",
  name: "rubamin-logo.png",
});
const PREHEADER_LENGTH = 110;
const BUTTON_MARK = "%%FI_BUTTON%%";

let cache = null; // { at, overrides: Map, statuses: Map, layout }
let warnedMissingTables = false;

class UnknownTemplateError extends Error {}

const invalidateCache = () => {
  cache = null;
};

const select = (sql, replacements = {}) => sequelize.query(sql, { type: QueryTypes.SELECT, replacements });
const execute = (sql, replacements = {}) => sequelize.query(sql, { replacements });

const readDefaultLogo = () => {
  try {
    return { data: fs.readFileSync(DEFAULT_LOGO.path), mime: DEFAULT_LOGO.mime, name: DEFAULT_LOGO.name, isDefault: true };
  } catch {
    return null;
  }
};

const loadFromDb = async () => {
  const [templates, statuses, layoutRows] = await Promise.all([
    select(`SELECT t.TemplateKey, t.Subject, t.Heading, t.BodyHtml, t.ButtonLabel, t.ShowButton, t.UpdatedAt, u.FullName AS UpdatedByName
            FROM EmailTemplates t LEFT JOIN Users u ON u.UserID = t.UpdatedBy`),
    select(`SELECT s.TemplateKey, s.IsEnabled, s.UpdatedAt, u.FullName AS UpdatedByName
            FROM EmailTemplateStatus s LEFT JOIN Users u ON u.UserID = s.UpdatedBy`),
    select(`SELECT l.ShowLogo, l.HeaderHtml, l.FooterHtml, l.LogoData, l.LogoMime, l.LogoName, l.AccountLineColor, l.LineColor,
                   l.UpdatedAt, u.FullName AS UpdatedByName
            FROM EmailLayout l LEFT JOIN Users u ON u.UserID = l.UpdatedBy WHERE l.ID = 1`),
  ]);
  return {
    overrides: new Map(templates.map((row) => [row.TemplateKey, row])),
    statuses: new Map(statuses.map((row) => [row.TemplateKey, row])),
    layoutRow: layoutRows[0] || null,
  };
};

/** A #rrggbb colour, or null (anything else could break the email's style). */
const validColor = (value) => {
  const text = String(value || "").trim();
  return HEX_COLOR.test(text) ? text.toLowerCase() : null;
};

const buildLayout = (row) => {
  const uploadedLogo = row?.LogoData
    ? { data: row.LogoData, mime: row.LogoMime || DEFAULT_LOGO.mime, name: row.LogoName || "logo", isDefault: false }
    : null;
  return {
    showLogo: row ? Boolean(row.ShowLogo) : DEFAULT_LAYOUT.showLogo,
    headerHtml: row?.HeaderHtml ?? DEFAULT_LAYOUT.headerHtml,
    footerHtml: row?.FooterHtml ?? DEFAULT_LAYOUT.footerHtml,
    logo: uploadedLogo || readDefaultLogo(),
    accountLineColor: validColor(row?.AccountLineColor) || DEFAULT_LAYOUT.accountLineColor,
    lineColor: validColor(row?.LineColor) || DEFAULT_LAYOUT.lineColor,
    isCustomized: Boolean(row),
    updatedAt: row?.UpdatedAt || null,
    updatedByName: row?.UpdatedByName || null,
  };
};

const loadCache = async () => {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;
  let loaded = { overrides: new Map(), statuses: new Map(), layoutRow: null };
  try {
    loaded = await loadFromDb();
  } catch (error) {
    if (!warnedMissingTables) {
      console.warn("[email templates] Using the built-in email text (run database/migration_v21.sql):", error.message);
      warnedMissingTables = true;
    }
  }
  cache = { at: Date.now(), overrides: loaded.overrides, statuses: loaded.statuses, layout: buildLayout(loaded.layoutRow) };
  return cache;
};

const requireDefinition = (key) => {
  const definition = getDefinition(key);
  if (!definition) throw new UnknownTemplateError(`Unknown email template: ${key}`);
  return definition;
};

/** The template as it is now: the admin's saved text, or the default. */
const getTemplate = async (key) => {
  const definition = requireDefinition(key);
  const { overrides, statuses } = await loadCache();
  const saved = overrides.get(key);
  const status = statuses.get(key);
  const stoppable = canDisable(definition);
  return {
    // Sign-in emails are always on, whatever is stored.
    isEnabled: !stoppable || !status || Boolean(status.IsEnabled),
    canDisable: stoppable,
    statusChangedAt: status?.UpdatedAt || null,
    statusChangedByName: status?.UpdatedByName || null,
    subject: saved?.Subject ?? definition.defaults.subject,
    heading: saved?.Heading ?? definition.defaults.heading,
    bodyHtml: saved?.BodyHtml ?? definition.defaults.bodyHtml,
    buttonLabel: saved?.ButtonLabel || null,
    showButton: saved?.ShowButton === undefined || saved?.ShowButton === null ? true : Boolean(saved.ShowButton),
    isCustomized: Boolean(saved),
    updatedAt: saved?.UpdatedAt || null,
    updatedByName: saved?.UpdatedByName || null,
  };
};

const getLayout = async () => (await loadCache()).layout;

// ---- rendering helpers ------------------------------------------------

/** Light clean-up of admin-written HTML: emails never need scripts, frames, forms or event handlers. */
const sanitizeHtml = (html) =>
  String(html || "")
    .replace(/<\s*(script|iframe|object|embed|form|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*\/?\s*(script|iframe|object|embed|form|style|meta|link|base)\b[^>]*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["']?)\s*javascript:[^"'\s>]*\2/gi, '$1="#"');

// Bare <p>, <ul>, <ol> get inline spacing and the email font: many mail
// clients ignore <style> and the font set on outer elements.
const addInlineSpacing = (html) =>
  html
    .replace(/<p>/gi, `<p style="margin:0 0 12px; font-family:${FONT_STACK};">`)
    .replace(/<(ul|ol)>/gi, `<$1 style="margin:0 0 12px; padding-left:22px; font-family:${FONT_STACK};">`);

// Text typed or pasted into the editor often carries the screen's own font
// (e.g. <span style="font-family: system-ui; font-size: 16px">), which made
// sent emails look different from the preview. Drops font family / size /
// background from inline text tags only - the built-in cards and boxes
// (tables) keep their look. Monospace (login details, codes) is kept.
const TEXT_TAGS = /<(span|font|p|div|li|b|strong|em|i|u)\b([^>]*)>/gi;
const stripEditorFonts = (html) =>
  String(html || "")
    .replace(TEXT_TAGS, (tag, name, attrs) => {
      const cleaned = attrs
        .replace(/\sstyle\s*=\s*(["'])([\s\S]*?)\1/i, (m, quote, cssIn) => {
          const css = cssIn.replace(/&quot;|&#39;/g, "'");
          const mono = /monospace|consolas|menlo|courier/i.test(css);
          const kept = css.split(";").map((d) => d.trim()).filter((d) => {
            if (!d) return false;
            const prop = d.split(":")[0].trim().toLowerCase();
            if (prop === "font-family" || prop === "font-size") return mono;
            return !["background-color", "background", "font", "white-space"].includes(prop);
          });
          return kept.length ? ` style=${quote}${kept.join("; ")};${quote}` : "";
        })
        .replace(/\s(?:face|size)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (m) => (name.toLowerCase() === "font" ? "" : m));
      return `<${name}${cleaned}>`;
    })
    .replace(/<span>([\s\S]*?)<\/span>/gi, "$1");

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&copy;": "(c)", "&rarr;": "->", "&#8377;": "Rs" };

/** Plain-text version of an HTML body (for mail clients without HTML). */
const htmlToText = (html) =>
  String(html || "")
    .replace(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (m, href, label) => {
      const text = label.replace(/<[^>]+>/g, "").trim();
      return text && text !== href ? `${text} (${href})` : href;
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "- ")
    .replace(/<\/(p|div|h[1-6]|ul|ol|table)>/gi, "\n\n")
    .replace(/<\/(li|tr)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, "  ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp|copy|rarr|#8377);/g, (m) => ENTITIES[m])
    .split("\n").map((line) => line.replace(/[ \t]+/g, " ").trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const logoDataUri = (logo) => (logo ? `data:${logo.mime};base64,${Buffer.from(logo.data).toString("base64")}` : "");

// Values for the body: escaped (line breaks as <br/>) except the
// ready-made HTML placeholders (invoice table, details table).
const encodeForHtml = (definition, values) => {
  const htmlKeys = new Set(definition.placeholders.filter((p) => p.html).map((p) => p.key));
  return Object.fromEntries(Object.entries(values).map(([key, value]) => {
    if (value === null || value === undefined) return [key, value];
    return [key, htmlKeys.has(key) ? String(value) : escapeHtml(value).replace(/\r?\n/g, "<br/>")];
  }));
};

// Values for the subject / heading (plain text): HTML placeholders become
// their text so a table never lands in a subject line.
const encodeForText = (definition, values) => {
  const htmlKeys = new Set(definition.placeholders.filter((p) => p.html).map((p) => p.key));
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, htmlKeys.has(key) && value ? htmlToText(value) : value]));
};

/**
 * Renders one email.
 * @param {string} key - template key from definitions.js
 * @param {Object} vars - placeholder values
 * @param {Object} [options]
 * @param {Object} [options.template] - unsaved subject / heading / body / button (preview, test)
 * @param {Object} [options.layout] - unsaved layout fields (preview)
 * @param {boolean} [options.forPreview] - logo as a data: URI instead of an attachment
 * @returns {Promise<{subject, html, text, attachments}>}
 */
const renderTemplate = async (key, vars = {}, options = {}) => {
  const definition = requireDefinition(key);
  const savedTemplate = await getTemplate(key);
  const edits = Object.fromEntries(Object.entries(options.template || {}).filter(([, value]) => value !== undefined));
  const template = { ...savedTemplate, ...edits };
  const unsavedLayout = { ...(options.layout || {}) };
  ["accountLineColor", "lineColor"].forEach((k) => {
    if (!validColor(unsavedLayout[k])) delete unsavedLayout[k];
  });
  const layout = { ...(await getLayout()), ...unsavedLayout };

  const values = { year: new Date().getFullYear(), appName: APP_NAME, ...vars };
  const textValues = encodeForText(definition, values);
  const htmlValues = encodeForHtml(definition, values);
  const subject = fillTemplate(template.subject, textValues).replace(/\s+/g, " ").trim();
  const heading = fillTemplate(template.heading, textValues).trim();

  const cta = definition.cta ? definition.cta(values) : null;
  const label = String(template.buttonLabel || "").trim();
  const validCta = cta && cta.url && template.showButton !== false ? { ...cta, label: label || cta.label } : null;
  const accentColor = definition.group === GROUPS.ACCOUNT ? layout.accountLineColor : layout.lineColor;

  // {{button}} in the body = the button goes exactly there; no {{button}} =
  // the button goes under the body.
  const rawBody = String(template.bodyHtml || "")
    .replace(/<p[^>]*>\s*\{\{\s*button\s*\}\}\s*<\/p>/gi, BUTTON_MARK)
    .replace(/\{\{\s*button\s*\}\}/gi, BUTTON_MARK);
  const placedInBody = rawBody.includes(BUTTON_MARK);
  const bodyHtml = addInlineSpacing(stripEditorFonts(sanitizeHtml(fillTemplate(rawBody, htmlValues))))
    .split(BUTTON_MARK)
    .join(validCta ? `${buttonHtml(validCta, accentColor, 4)}<div style="height:14px; line-height:14px;">&nbsp;</div>` : "");

  const showLogo = Boolean(layout.showLogo && layout.logo);
  const bodyText = htmlToText(bodyHtml);
  const html = buildEmailHtml({
    preheader: bodyText.replace(/\s+/g, " ").slice(0, PREHEADER_LENGTH),
    heading,
    bodyHtml,
    cta: placedInBody ? null : validCta,
    accentColor,
    logoSrc: showLogo ? (options.forPreview ? logoDataUri(layout.logo) : `cid:${LOGO_CID}`) : null,
    headerHtml: addInlineSpacing(sanitizeHtml(fillTemplate(layout.headerHtml, encodeForHtml(definition, values)))),
    footerHtml: addInlineSpacing(sanitizeHtml(fillTemplate(layout.footerHtml, encodeForHtml(definition, values)))),
    title: subject,
  });

  const text = [heading, bodyText, validCta && !placedInBody ? `${validCta.label}: ${validCta.url}` : null, htmlToText(fillTemplate(layout.footerHtml, values))]
    .filter(Boolean)
    .join("\n\n");
  const attachments = showLogo && !options.forPreview
    ? [{ filename: layout.logo.name || "logo.png", content: Buffer.from(layout.logo.data), contentType: layout.logo.mime, cid: LOGO_CID }]
    : [];

  // Preview: links open in a new tab, not inside the preview frame.
  const finalHtml = options.forPreview ? html.replace("<head>", '<head>\n    <base target="_blank" />') : html;
  return { subject, html: finalHtml, text, attachments };
};

/**
 * Sample values for the preview and the test email. Sample links point at
 * this app (APP_URL), not the made-up example address.
 */
const sampleValues = (key) => {
  const definition = requireDefinition(key);
  return Object.fromEntries(definition.placeholders.map((p) => [
    p.key,
    typeof p.sample === "string" ? p.sample.split(SAMPLE_SITE).join(CLIENT_URL) : p.sample,
  ]));
};

/**
 * Renders and sends a template. Throws when it can't be sent (like
 * mailer.sendMail). A template the Main Admin stopped is not sent and
 * returns { stopped: true }.
 * @param {string} key
 * @param {{to: string|string[], vars?: Object, attachments?: Object[]}} mail
 */
const sendTemplatedEmail = async (key, { to, vars = {}, attachments = [] }) => {
  const current = await getTemplate(key);
  if (!current.isEnabled) {
    console.log(`[email templates] "${key}" is stopped by the Main Admin - not sent to ${to}.`);
    return { stopped: true };
  }
  const rendered = await renderTemplate(key, vars);
  await sendMail({
    to: Array.isArray(to) ? to.join(",") : to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    attachments: [...rendered.attachments, ...attachments],
  });
  return { stopped: false };
};

// ---- saving (Main Admin) --------------------------------------------

const setTemplateEnabled = async (key, enabled, userId) => {
  const definition = requireDefinition(key);
  if (!enabled && !canDisable(definition)) {
    throw new Error(`"${definition.name}" is needed to sign in and cannot be stopped.`);
  }
  await execute(
    `MERGE EmailTemplateStatus AS t
     USING (SELECT :key AS TemplateKey) AS s ON t.TemplateKey = s.TemplateKey
     WHEN MATCHED THEN UPDATE SET IsEnabled = :enabled, UpdatedBy = :userId, UpdatedAt = SYSDATETIME()
     WHEN NOT MATCHED THEN INSERT (TemplateKey, IsEnabled, UpdatedBy) VALUES (:key, :enabled, :userId);`,
    { key, enabled: enabled ? 1 : 0, userId }
  );
  invalidateCache();
};

const saveTemplate = async (key, { subject, heading, bodyHtml, buttonLabel, showButton }, userId) => {
  requireDefinition(key);
  await execute(
    `MERGE EmailTemplates AS t
     USING (SELECT :key AS TemplateKey) AS s ON t.TemplateKey = s.TemplateKey
     WHEN MATCHED THEN UPDATE SET Subject = :subject, Heading = :heading, BodyHtml = :body,
       ButtonLabel = :buttonLabel, ShowButton = :showButton, UpdatedBy = :userId, UpdatedAt = SYSDATETIME()
     WHEN NOT MATCHED THEN INSERT (TemplateKey, Subject, Heading, BodyHtml, ButtonLabel, ShowButton, UpdatedBy)
       VALUES (:key, :subject, :heading, :body, :buttonLabel, :showButton, :userId);`,
    {
      key,
      subject,
      heading: heading || null,
      body: sanitizeHtml(bodyHtml),
      buttonLabel: String(buttonLabel || "").trim() || null,
      showButton: showButton === false ? 0 : 1,
      userId,
    }
  );
  invalidateCache();
};

const resetTemplate = async (key) => {
  requireDefinition(key);
  await execute("DELETE FROM EmailTemplates WHERE TemplateKey = :key", { key });
  invalidateCache();
};

// Makes sure the single layout row exists (with the defaults) before an update.
const ENSURE_LAYOUT_ROW_SQL = `
  IF NOT EXISTS (SELECT 1 FROM EmailLayout WHERE ID = 1)
    INSERT INTO EmailLayout (ID, ShowLogo, HeaderHtml, FooterHtml) VALUES (1, :defShowLogo, :defHeader, :defFooter);`;
const layoutDefaults = () => ({
  defShowLogo: DEFAULT_LAYOUT.showLogo ? 1 : 0,
  defHeader: DEFAULT_LAYOUT.headerHtml,
  defFooter: DEFAULT_LAYOUT.footerHtml,
});

const saveLayout = async ({ showLogo, headerHtml, footerHtml, accountLineColor, lineColor }, userId) => {
  await execute(
    `${ENSURE_LAYOUT_ROW_SQL}
     UPDATE EmailLayout SET ShowLogo = :showLogo, HeaderHtml = :header, FooterHtml = :footer,
       AccountLineColor = :accountLine, LineColor = :line, UpdatedBy = :userId, UpdatedAt = SYSDATETIME()
     WHERE ID = 1;`,
    {
      ...layoutDefaults(),
      showLogo: showLogo ? 1 : 0,
      header: sanitizeHtml(headerHtml),
      footer: sanitizeHtml(footerHtml),
      accountLine: validColor(accountLineColor),
      line: validColor(lineColor),
      userId,
    }
  );
  invalidateCache();
};

/** Uploaded logo; pass null to go back to the built-in logo. */
const saveLogo = async (file, userId) => {
  await execute(
    `${ENSURE_LAYOUT_ROW_SQL}
     UPDATE EmailLayout SET LogoData = :data, LogoMime = :mime, LogoName = :name, UpdatedBy = :userId, UpdatedAt = SYSDATETIME()
     WHERE ID = 1;`,
    {
      ...layoutDefaults(),
      // A Buffer becomes VARBINARY; null clears it (CONVERT keeps the type for NULL).
      data: file ? file.buffer : null,
      mime: file ? file.mimetype : null,
      name: file ? file.originalname : null,
      userId,
    }
  );
  invalidateCache();
};

const resetLayout = async () => {
  await execute("DELETE FROM EmailLayout WHERE ID = 1");
  invalidateCache();
};

module.exports = {
  DEFINITIONS,
  DEFAULT_LAYOUT,
  UnknownTemplateError,
  getDefinition,
  canDisable,
  getTemplate,
  getLayout,
  renderTemplate,
  sampleValues,
  sendTemplatedEmail,
  setTemplateEnabled,
  saveTemplate,
  resetTemplate,
  saveLayout,
  saveLogo,
  resetLayout,
  logoDataUri,
  validColor,
};
