const { QueryTypes } = require("sequelize");
const sequelize = require("../config/database");
const { sendTemplatedEmail } = require("./emailTemplates");
const { detailsCard } = require("./emailTemplates/definitions");
const { escapeHtml } = require("./emailTemplates/layout");
const { CLIENT_URL } = require("../constants/email");
const logger = require("../utils/logger");

const MASTER_APPROVALS_PATH = "/master-approvals";

const getEmails = async (userIds) => {
  const ids = [...new Set(userIds.filter((id) => id != null).map(Number))];
  if (!ids.length) return [];
  const users = await sequelize.query(
    "SELECT Email FROM Users WHERE UserID IN (:ids) AND IsActive = 1 AND Email IS NOT NULL",
    { replacements: { ids }, type: QueryTypes.SELECT }
  );
  return users.map(({ Email }) => Email);
};

// Mails one master change request notice through its editable Email
// Template (master_approval_required / master_request_approved /
// master_request_rejected). Never throws: the request is already saved,
// and the in-app notification still reaches the user.
// `rows` ([label, value] pairs) become the {{detailsTable}} placeholder.
const sendMasterRequestMail = async ({ templateKey, userIds, vars = {}, rows = [] }) => {
  try {
    const to = await getEmails(userIds);
    if (!to.length) return;
    await sendTemplatedEmail(templateKey, {
      to,
      vars: {
        ...vars,
        detailsTable: detailsCard("", rows.map(([label, value]) => [escapeHtml(label), escapeHtml(value ?? "-")]), { mono: false }),
        link: `${CLIENT_URL}${MASTER_APPROVALS_PATH}`,
      },
    });
  } catch (error) {
    logger.error("Master approval mail failed.", { templateKey, message: error.message });
  }
};

module.exports = { sendMasterRequestMail };
