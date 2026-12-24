import api from "./api";

// Main Admin > Email Templates and System Remarks.
const EMAIL_PATH = "/admin/email-templates";
const REMARKS_PATH = "/admin/system-remarks";

export const listEmailTemplates = () => api.get(EMAIL_PATH);
export const getEmailTemplate = (key) => api.get(`${EMAIL_PATH}/${key}`);
export const saveEmailTemplate = (key, form) => api.put(`${EMAIL_PATH}/${key}`, form);
export const resetEmailTemplate = (key) => api.post(`${EMAIL_PATH}/${key}/reset`);
export const setEmailTemplateEnabled = (key, enabled) => api.put(`${EMAIL_PATH}/${key}/enabled`, { enabled });
export const previewEmailTemplate = (key, payload) => api.post(`${EMAIL_PATH}/${key}/preview`, payload);
export const sendTestEmail = (key, form) => api.post(`${EMAIL_PATH}/${key}/test`, form, { timeout: 60000 });

export const getEmailLayout = () => api.get(`${EMAIL_PATH}/layout`);
export const saveEmailLayout = (form) => api.put(`${EMAIL_PATH}/layout`, form);
export const uploadEmailLogo = (file) => {
  const data = new FormData();
  data.append("logo", file);
  return api.post(`${EMAIL_PATH}/layout/logo`, data, { headers: { "Content-Type": "multipart/form-data" } });
};
export const removeEmailLogo = () => api.delete(`${EMAIL_PATH}/layout/logo`);
export const resetEmailLayout = () => api.post(`${EMAIL_PATH}/layout/reset`);

export const listSystemRemarks = () => api.get(REMARKS_PATH);
export const previewSystemRemark = (key, text) => api.post(`${REMARKS_PATH}/${key}/preview`, { text });
export const saveSystemRemark = (key, text) => api.put(`${REMARKS_PATH}/${key}`, { text });
export const resetSystemRemark = (key) => api.post(`${REMARKS_PATH}/${key}/reset`);
