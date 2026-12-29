const { ACCESS_LEVELS } = require("../../constants/setupImport");

const cellText = (value) => String(value ?? "").trim();
// "Import- Transport" and "IMPORT_TRANSPORT" compare equal.
const compact = (value) => cellText(value).toLowerCase().replace(/[^a-z0-9]/g, "");
const sameText = (a, b) => cellText(a).toLowerCase() === cellText(b).toLowerCase();

const accessLabel = (flags) => {
  const canAdd = Boolean(flags?.canAdd);
  const canEdit = Boolean(flags?.canEdit);
  const canView = Boolean(flags?.canView) || canAdd || canEdit;
  return ACCESS_LEVELS.find(({ flags: level }) =>
    level.canView === canView && level.canAdd === canAdd && level.canEdit === canEdit).label;
};

// Returns the flags of an access word, or null when it is not one.
const parseAccess = (value) => {
  if (cellText(value) === "-") return ACCESS_LEVELS[0].flags;
  const word = compact(value);
  return ACCESS_LEVELS.find((level) => compact(level.label) === word || level.aliases.includes(word))?.flags || null;
};

const parseChoice = (value, choices) => {
  const word = compact(value);
  return choices.find((choice) => [choice.label, ...(choice.aliases || [])].some((name) => compact(name) === word)) || null;
};

const YES_NO = [
  { label: "Yes", value: true, aliases: ["y", "1", "true", "on"] },
  { label: "No", value: false, aliases: ["n", "0", "false", "off"] },
];

// Finds users by e-mail or full name. A name shared by two users must be
// written as the e-mail instead.
const createUserDirectory = (users) => {
  const byName = new Map();
  users.forEach((user) => {
    const key = cellText(user.FullName).toLowerCase();
    if (key) byName.set(key, [...(byName.get(key) || []), user]);
  });

  const findByEmail = (email) => users.find((user) => sameText(user.Email, email));

  const resolve = (text) => {
    const written = cellText(text);
    const email = written.match(/[^\s<>()]+@[^\s<>()]+/)?.[0];
    if (email) {
      const user = findByEmail(email);
      return user ? { user } : { error: `no active user has the e-mail "${email}"` };
    }
    const matches = byName.get(written.toLowerCase()) || [];
    if (matches.length === 1) return { user: matches[0] };
    if (matches.length > 1) return { error: `${matches.length} users are named "${written}" - write the e-mail instead` };
    return { error: `no active user is named "${written}"` };
  };

  const labelOf = (user) =>
    ((byName.get(cellText(user.FullName).toLowerCase()) || []).length === 1 ? cellText(user.FullName) : user.Email);

  // "Vikram Kumar, Vrund Patel" -> { users, errors }
  const parseList = (value) => {
    const found = new Map();
    const errors = [];
    cellText(value).split(/[,;/\n]+/).map(cellText).filter((name) => name && name !== "-").forEach((name) => {
      const { user, error } = resolve(name);
      if (error) errors.push(error);
      else found.set(Number(user.UserID), user);
    });
    return { users: [...found.values()], errors };
  };

  const formatList = (list) => (list || []).map(labelOf).join(", ");

  return { findByEmail, parseList, formatList };
};

const idsOf = (users) => (users || []).map((user) => Number(user.UserID));
const sameIds = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

module.exports = {
  cellText, compact, sameText, accessLabel, parseAccess, parseChoice, YES_NO, createUserDirectory, idsOf, sameIds,
};
