const { HttpError } = require("./httpError");

// Mobile numbers are stored as exactly 10 digits. Blank is allowed.
const MOBILE_NUMBER_LENGTH = 10;
const MOBILE_NUMBER_REGEX = /^\d{10}$/;
const MOBILE_NUMBER_ERROR = `Mobile number must be exactly ${MOBILE_NUMBER_LENGTH} digits.`;

const isValidMobileNumber = (value) => {
  const text = String(value ?? "").trim();
  return !text || MOBILE_NUMBER_REGEX.test(text);
};

const assertValidMobileNumber = (value) => {
  if (!isValidMobileNumber(value)) throw new HttpError(400, MOBILE_NUMBER_ERROR);
};

module.exports = { MOBILE_NUMBER_LENGTH, MOBILE_NUMBER_REGEX, MOBILE_NUMBER_ERROR, isValidMobileNumber, assertValidMobileNumber };
