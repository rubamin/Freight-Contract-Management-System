// Editable system-generated remarks (Main Admin > System Remarks).
//
// remark(key, values) returns the text the system writes: the Main Admin's
// saved wording (SystemRemarkTemplates) when there is one, otherwise the
// built-in default from ./definitions.js. It is synchronous, so it can be
// used anywhere a remark is built: the saved wordings are kept in memory,
// loaded when the server starts, reloaded after every save and refreshed
// every REFRESH_MS. Until migration_v21.sql is run the defaults are used.
const { QueryTypes } = require("sequelize");
const sequelize = require("../../config/database");
const { fillTemplate } = require("../../utils/templateText");
const { GROUPS, DEFINITIONS, getDefinition } = require("./definitions");

const REFRESH_MS = 60 * 1000;
const TEXT_MAX = 1000;

let saved = new Map(); // TemplateKey -> { TemplateText, UpdatedAt, UpdatedByName }
let warned = false;

const reload = async () => {
  try {
    const rows = await sequelize.query(
      `SELECT t.TemplateKey, t.TemplateText, t.UpdatedAt, u.FullName AS UpdatedByName
       FROM SystemRemarkTemplates t LEFT JOIN Users u ON u.UserID = t.UpdatedBy`,
      { type: QueryTypes.SELECT }
    );
    saved = new Map(rows.map((row) => [row.TemplateKey, row]));
  } catch (error) {
    if (!warned) {
      console.warn("[system remarks] Using the built-in remark text (run database/migration_v21.sql):", error.message);
      warned = true;
    }
  }
};

// Load at start-up and keep fresh; never keeps the process alive.
reload();
setInterval(reload, REFRESH_MS).unref();

const textFor = (key) => {
  const definition = getDefinition(key);
  if (!definition) throw new Error(`Unknown system remark: ${key}`);
  return saved.get(key)?.TemplateText ?? definition.defaultText;
};

// Removes the gaps an empty value leaves ("by  on", " .", trailing " |").
const tidy = (text) =>
  text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,:;])/g, "$1")
    // A value ending in "." followed by the template's own "." ("OK..")
    .replace(/([.!?])\.(?=\s|$)/g, "$1")
    .replace(/(\|\s*)+$/g, "")
    .trim();

/** The system remark `key` filled with `values`. */
const remark = (key, values = {}, template = textFor(key)) => tidy(fillTemplate(template, values));

/** Every remark with its current text, for the admin screen. */
const listRemarks = () =>
  DEFINITIONS.map((definition) => {
    const row = saved.get(definition.key);
    return {
      key: definition.key,
      name: definition.name,
      group: definition.group,
      usedIn: definition.usedIn,
      placeholders: definition.placeholders,
      defaultText: definition.defaultText,
      text: row?.TemplateText ?? definition.defaultText,
      isCustomized: Boolean(row),
      updatedAt: row?.UpdatedAt || null,
      updatedByName: row?.UpdatedByName || null,
      preview: remark(definition.key, sampleValues(definition)),
    };
  });

const sampleValues = (definition) => Object.fromEntries(definition.placeholders.map((p) => [p.key, p.sample]));

/** Preview of unsaved text with the sample values. */
const previewRemark = (key, text) => {
  const definition = getDefinition(key);
  if (!definition) throw new Error(`Unknown system remark: ${key}`);
  return remark(key, sampleValues(definition), text);
};

const saveRemark = async (key, text, userId) => {
  await sequelize.query(
    `MERGE SystemRemarkTemplates AS t
     USING (SELECT :key AS TemplateKey) AS s ON t.TemplateKey = s.TemplateKey
     WHEN MATCHED THEN UPDATE SET TemplateText = :text, UpdatedBy = :userId, UpdatedAt = SYSDATETIME()
     WHEN NOT MATCHED THEN INSERT (TemplateKey, TemplateText, UpdatedBy) VALUES (:key, :text, :userId);`,
    { replacements: { key, text, userId } }
  );
  await reload();
};

const resetRemark = async (key) => {
  await sequelize.query("DELETE FROM SystemRemarkTemplates WHERE TemplateKey = :key", { replacements: { key } });
  await reload();
};

module.exports = { GROUPS, TEXT_MAX, getDefinition, remark, listRemarks, previewRemark, saveRemark, resetRemark, reload };
