// Placeholder filling shared by the editable Email Templates and System
// Remarks (Main Admin).
//
//   {{name}}         replaced with the value. A name the caller did not
//                    pass stays as typed, so a typo is visible.
//   [[ ... ]]        an optional part: left out completely when any
//                    placeholder inside it is empty, e.g.
//                    "Created by {{user}}[[. {{detail}}]]" gives
//                    "Created by Ravi" when there is no detail.

const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;
const OPTIONAL_PART = /\[\[([\s\S]*?)\]\]/g;

const hasValue = (values, key) =>
  Object.prototype.hasOwnProperty.call(values, key) && values[key] !== null && values[key] !== undefined && String(values[key]) !== "";

/**
 * @param {string} template
 * @param {Object} values
 * @param {(text: string) => string} [encode] - applied to each value (e.g. HTML escaping)
 */
const fillTemplate = (template, values = {}, encode = (text) => text) => {
  const fill = (text) =>
    text.replace(PLACEHOLDER, (match, key) => {
      if (!Object.prototype.hasOwnProperty.call(values, key)) return match;
      return hasValue(values, key) ? encode(String(values[key])) : "";
    });

  const withOptionalParts = String(template || "").replace(OPTIONAL_PART, (match, inner) => {
    const keys = [...inner.matchAll(PLACEHOLDER)].map((m) => m[1]);
    return keys.every((key) => hasValue(values, key)) ? inner : "";
  });
  return fill(withOptionalParts);
};

// The {{keys}} a template uses (for "unknown placeholder" warnings).
const placeholdersIn = (template) => [...new Set([...String(template || "").matchAll(PLACEHOLDER)].map((m) => m[1]))];

module.exports = { fillTemplate, placeholdersIn };
