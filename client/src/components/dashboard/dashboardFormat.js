// Shared number formatting for dashboard cards, charts and tables.
const LOCALE = "en-IN";

export const formatCount = (value) => Number(value || 0).toLocaleString(LOCALE);

export const formatAmount = (value) =>
  `₹${Number(value || 0).toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Short Indian-style amount for card values and chart axes: ₹1.25 Cr, ₹4.3 L, ₹12.5 K.
export const formatCompactAmount = (value) => {
  const amount = Number(value || 0);
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  const fmt = (n) => n.toLocaleString(LOCALE, { maximumFractionDigits: 2 });
  if (abs >= 1e7) return `${sign}₹${fmt(abs / 1e7)} Cr`;
  if (abs >= 1e5) return `${sign}₹${fmt(abs / 1e5)} L`;
  if (abs >= 1e3) return `${sign}₹${fmt(abs / 1e3)} K`;
  return `${sign}₹${fmt(abs)}`;
};

// "2026-03" -> "Mar 26"
export const formatMonth = (value) => {
  if (!value) return "";
  const [year, month] = String(value).split("-").map(Number);
  if (!year || !month) return value;
  return new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
};
