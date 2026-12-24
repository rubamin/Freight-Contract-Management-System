// "Created by ... / Last updated by ..." system remarks of masters, vendors
// and contracts. The wording comes from the editable System Remarks
// (record_created / record_updated, Main Admin > System Remarks).
const {
  REMARK_MAX_LENGTH,
  SYSTEM_REMARK_SEPARATOR,
  UPDATED_REMARK_PREFIX,
} = require("../constants/remarks");
const { remark } = require("../services/systemRemarks");

const formatTimestamp = (date = new Date()) =>
  date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

const describeUser = (user) => user?.Email || (user?.UserID ? `User #${user.UserID}` : "system");

const limitLength = (text) => text.slice(0, REMARK_MAX_LENGTH);

const stamp = (key, user, detail) =>
  remark(key, { user: describeUser(user), dateTime: formatTimestamp(), detail: detail || "" });

// e.g. "Created by a@b.com on 14 Oct 2026, 10:30" (+ optional detail).
const buildCreatedRemark = (user, detail = "") => limitLength(stamp("record_created", user, detail));

// The fixed start of the current "updated" wording (text before the first
// placeholder), used to recognise an earlier "updated" part.
const updatedPrefixes = () => {
  const sample = remark("record_updated", { user: "\u0000", dateTime: "\u0000", detail: "" });
  const current = sample.split("\u0000")[0].trim();
  return [UPDATED_REMARK_PREFIX, current].filter(Boolean);
};

// Keeps the "created" part of the previous remark and replaces any earlier
// "updated" part with the current one.
const buildUpdatedRemark = (previousRemark, user, detail = "") => {
  const prefixes = updatedPrefixes();
  const createdPart = String(previousRemark || "")
    .split(SYSTEM_REMARK_SEPARATOR)
    .filter((part) => part && !prefixes.some((prefix) => part.startsWith(prefix)))
    .join(SYSTEM_REMARK_SEPARATOR);
  return limitLength([createdPart, stamp("record_updated", user, detail)].filter(Boolean).join(SYSTEM_REMARK_SEPARATOR));
};

// Trims the user's own remark; blank becomes null.
const normalizeUserRemark = (value) => {
  const trimmed = String(value ?? "").trim();
  return trimmed ? limitLength(trimmed) : null;
};

module.exports = { formatTimestamp, buildCreatedRemark, buildUpdatedRemark, normalizeUserRemark };
