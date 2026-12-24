const { literal } = require("sequelize");
const { Notification, User, Role } = require("../models");
const { ADMIN_ROLE_NAME } = require("../constants/roles");

const NOTIFICATION_FETCH_LIMIT = 50;

const uniqueRecipientIds = (userIds = []) =>
  [...new Set(userIds.filter((id) => id != null).map(Number))];

/**
 * Creates one notification row per recipient. This is the single reusable
 * entry point every part of the app should call instead of writing to the
 * Notification model directly.
 *
 * @param {object} params
 * @param {string} params.type - One of the NOTIFICATION_TYPE_* constants.
 * @param {string} params.message - Human-readable notification text.
 * @param {number|null} [params.relatedInvoiceId] - Optional InvoiceID this notification refers to.
 * @param {number[]} params.userIds - Users who should receive this notification.
 * @param {import("sequelize").Transaction} [transaction] - Optional active transaction.
 */
const notify = async ({ type, message, relatedInvoiceId = null, userIds = [] }, transaction) => {
  const created = [];
  for (const userId of uniqueRecipientIds(userIds)) {
    created.push(
      await Notification.create(
        {
          Type: type,
          Message: message,
          RelatedInvoiceID: relatedInvoiceId,
          UserID: userId,
          // Generated server-side so a DATETIME column never receives an
          // ISO string with a timezone offset.
          CreatedAt: literal("GETDATE()"),
        },
        { transaction }
      )
    );
  }
  return created;
};

// Every active admin (UserID, FullName, Email).
const getActiveAdmins = (transaction) =>
  User.findAll({
    where: { IsActive: true },
    include: [{ model: Role, as: "role", where: { RoleName: ADMIN_ROLE_NAME }, attributes: [] }],
    attributes: ["UserID", "FullName", "Email"],
    transaction,
  });

const getActiveAdminUserIds = async (transaction) => {
  const admins = await getActiveAdmins(transaction);
  return admins.map(({ UserID }) => UserID);
};

// Sends a notification to every active admin (e.g. access requests).
const notifyAdmins = async ({ type, message, relatedInvoiceId = null }, transaction) => {
  const userIds = await getActiveAdminUserIds(transaction);
  return notify({ type, message, relatedInvoiceId, userIds }, transaction);
};

// Every user - admins included - sees only the notifications addressed to
// them (Notifications.UserID = logged-in user). No cross-user view.
const getNotificationsForUser = async ({ user }) =>
  Notification.findAll({
    where: { UserID: user.UserID },
    order: [["CreatedAt", "DESC"]],
    limit: NOTIFICATION_FETCH_LIMIT,
  });

// A user can delete only their own notifications.
const deleteNotification = async ({ user, notificationId }) =>
  Notification.destroy({ where: { NotificationID: notificationId, UserID: user.UserID } });

const clearNotifications = async ({ user }) => {
  return await Notification.destroy({ where: { UserID: user.UserID } });
};

module.exports = {
  notify,
  notifyAdmins,
  getActiveAdmins,
  getNotificationsForUser,
  deleteNotification,
  clearNotifications,
};
