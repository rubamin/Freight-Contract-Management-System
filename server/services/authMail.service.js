// Account and password emails: new account details, admin password reset,
// forgot-password code, "password changed" and account-locked notices.
// The text of each one is an editable Email Template (Main Admin > Email
// Templates, keys below); see services/emailTemplates/definitions.js.
const { sendTemplatedEmail } = require("./emailTemplates");
const { CLIENT_URL } = require("../constants/email");
const { OTP_VALID_MINUTES, MAX_FAILED_LOGINS, LOCKOUT_MINUTES } = require("../constants/password");

const SIGN_IN_URL = `${CLIENT_URL}/login`;

// Thrown when an account email could not be delivered.
class EmailDeliveryError extends Error {}

const deliver = async (key, to, vars) => {
  try {
    await sendTemplatedEmail(key, { to, vars: { signInUrl: SIGN_IN_URL, ...vars } });
  } catch (error) {
    throw new EmailDeliveryError(error.message);
  }
};

const displayName = (name) => name || "User";

// Welcome email sent when an administrator creates a user account.
const sendNewAccountEmail = ({ name, email, tempPassword }) =>
  deliver("new_account", email, { name: displayName(name), loginId: email, tempPassword });

// Sent when an administrator resets a user's password ("E-mail new password").
const sendAdminResetEmail = ({ name, email, tempPassword }) =>
  deliver("admin_password_reset", email, { name: displayName(name), loginId: email, tempPassword });

// Forgot-password verification code.
const sendPasswordOtpEmail = ({ name, email, code }) =>
  deliver("password_otp", email, { name: displayName(name), code, validMinutes: OTP_VALID_MINUTES });

// Sent after a user changes their password.
const sendPasswordChangedEmail = ({ name, email }) =>
  deliver("password_changed", email, { name: displayName(name) });

const lockVars = ({ name, email, lockedUntil }) => ({
  name: name || email,
  loginId: email,
  lockedUntil,
  maxAttempts: MAX_FAILED_LOGINS,
  lockMinutes: LOCKOUT_MINUTES,
});

const sendAccountLockedAdminEmail = ({ to, ip, ...details }) =>
  deliver("account_locked_admin", to, { ...lockVars(details), ipAddress: ip || "-" });

const sendAccountLockedUserEmail = (details) =>
  deliver("account_locked_user", details.email, lockVars(details));

module.exports = {
  EmailDeliveryError,
  sendAccountLockedAdminEmail,
  sendAccountLockedUserEmail,
  sendNewAccountEmail,
  sendAdminResetEmail,
  sendPasswordOtpEmail,
  sendPasswordChangedEmail,
};
