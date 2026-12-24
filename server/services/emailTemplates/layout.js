// Branded HTML shell shared by every email: logo + header, a white card
// with a coloured line on top, an optional button, and the footer. Table
// based with inline styles, so it looks the same in Outlook, Gmail and on
// phones. The logo, header, footer and line colours come from the Email
// Templates screen (see ./index.js).

const TEXT_COLOR = "#1f2937";
const MUTED_COLOR = "#64748b";
const BORDER_COLOR = "#e2e8f0";
const HEADING_COLOR = "#111827";
// Set on every cell, not only <body>: Outlook and Gmail ignore the body's
// font, and table text then falls back to Times New Roman.
const FONT_STACK = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
// Content-ID of the inline logo attachment.
const LOGO_CID = "rubamin-logo";
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * Solid button with slightly rounded corners. The padding sits on the
 * table cell (Outlook ignores padding on links). A plain copy of the link
 * follows for mail clients that block buttons.
 */
const buttonHtml = (cta, color, marginTop = 16) => {
  const safeColor = HEX_COLOR.test(String(color || "")) ? color : "#2563eb";
  const url = escapeHtml(cta.url);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:${marginTop}px 0 0; border-collapse:collapse;">
  <tr>
    <td align="center" bgcolor="${safeColor}" style="background-color:${safeColor}; border-radius:6px; padding:11px 24px;">
      <a href="${url}" target="_blank" rel="noopener" style="color:#ffffff; font-family:${FONT_STACK}; font-size:14px; font-weight:600; line-height:18px; text-decoration:none;">${escapeHtml(cta.label)}</a>
    </td>
  </tr>
</table>
<div style="margin:8px 0 0; font-family:${FONT_STACK}; font-size:12px; line-height:1.5; color:${MUTED_COLOR};">If the button does not open, copy this link into your browser:<br/><a href="${url}" style="color:${safeColor}; word-break:break-all;">${url}</a></div>`;
};

/**
 * @param {Object} params
 * @param {string} params.preheader   hidden inbox preview line
 * @param {string} params.heading     title inside the card (plain text)
 * @param {string} params.bodyHtml    safe HTML body
 * @param {{label, url}} [params.cta] button under the body
 * @param {string} params.accentColor line on top of the card and button colour
 * @param {string|null} params.logoSrc cid: or data: src; null hides the logo
 * @param {string} params.headerHtml  safe HTML next to the logo
 * @param {string} params.footerHtml  safe HTML under the card
 * @param {string} params.title       <title> of the document
 */
const buildEmailHtml = ({ preheader = "", heading, bodyHtml, cta, accentColor, logoSrc, headerHtml, footerHtml, title }) => {
  const logoCell = logoSrc
    ? `<td style="vertical-align:middle; width:1%; white-space:nowrap; padding-right:16px;"><img src="${logoSrc}" alt="RUBAMIN" height="36" style="display:block; height:36px; width:auto; border:0;" /></td>`
    : "";
  const headerAlign = logoSrc ? "right" : "left";

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0; padding:0; background-color:#f1f5f9; font-family:${FONT_STACK};">
    ${preheader ? `<div style="display:none; max-height:0; overflow:hidden; opacity:0;">${escapeHtml(preheader)}</div>` : ""}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9; padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;">
            <tr>
              <td style="padding:0 4px 16px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    ${logoCell}
                    <td style="vertical-align:middle; text-align:${headerAlign}; font-family:${FONT_STACK}; font-size:13px; color:${TEXT_COLOR};">${headerHtml || ""}</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="background-color:#ffffff; border:1px solid ${BORDER_COLOR}; border-top:4px solid ${accentColor}; border-radius:8px; padding:28px; font-family:${FONT_STACK};">
                ${heading ? `<h1 style="margin:0 0 16px; font-family:${FONT_STACK}; font-size:20px; line-height:1.3; color:${HEADING_COLOR};">${escapeHtml(heading)}</h1>` : ""}
                <div style="font-family:${FONT_STACK}; font-size:14px; line-height:1.6; color:${TEXT_COLOR};">${bodyHtml}</div>
                ${cta ? buttonHtml(cta, accentColor, 22) : ""}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 8px 0; text-align:center; font-family:${FONT_STACK}; font-size:11px; line-height:1.6; color:${MUTED_COLOR};">${footerHtml || ""}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
};

module.exports = { buildEmailHtml, buttonHtml, escapeHtml, LOGO_CID, FONT_STACK, HEX_COLOR };
