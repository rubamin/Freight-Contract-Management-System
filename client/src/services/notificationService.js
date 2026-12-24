import api from "./api";

// Returns only the logged-in user's own notifications.
export const getRecentNotifications = () => api.get("/notifications");

export const deleteNotification = (notificationId) => api.delete(`/notifications/${notificationId}`);

export const clearNotifications = () => api.delete("/notifications");
