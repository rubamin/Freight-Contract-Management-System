// Mobile numbers are stored as exactly 10 digits (no +91 / spaces / dashes).
export const MOBILE_NUMBER_LENGTH = 10;

export const MOBILE_NUMBER_ERROR = `Mobile number must be exactly ${MOBILE_NUMBER_LENGTH} digits.`;

// Keeps only digits, cut to 10 - so typing or pasting can never exceed it.
export const sanitizeMobileNumber = (value) =>
  String(value ?? "").replace(/\D/g, "").slice(0, MOBILE_NUMBER_LENGTH);

// Blank is allowed (the field is optional); otherwise it must be 10 digits.
export const getMobileNumberError = (value) => {
  const text = String(value ?? "").trim();
  if (!text) return "";
  return new RegExp(`^\\d{${MOBILE_NUMBER_LENGTH}}$`).test(text) ? "" : MOBILE_NUMBER_ERROR;
};

// htmlInput props for a mobile number TextField.
export const MOBILE_INPUT_PROPS = { maxLength: MOBILE_NUMBER_LENGTH, inputMode: "numeric", pattern: "[0-9]*" };
