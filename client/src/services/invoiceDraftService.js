import api from "./api";
import { UPLOAD_TIMEOUT_MS } from "../constants/addInvoice";
import { SERVER_ORIGIN } from "../constants/appConfig";
import { getStoredToken } from "../utils/storage";

const DRAFTS_PATH = "/invoices/drafts";

const multipartConfig = { headers: { "Content-Type": "multipart/form-data" }, timeout: UPLOAD_TIMEOUT_MS };

// files: [{ key, file }] - sent as file_<key> next to the draft JSON.
const toMultipart = (draft, files) => {
  const formData = new FormData();
  formData.append("draft", JSON.stringify(draft));
  files.forEach(({ key, file }) => formData.append(`file_${key}`, file));
  return formData;
};

export const listInvoiceDrafts = async () => (await api.get(DRAFTS_PATH)).data?.data || [];

export const getInvoiceDraft = async (draftId) => (await api.get(`${DRAFTS_PATH}/${draftId}`)).data?.data;

// Creates a draft, or replaces it when draftId is given.
export const saveInvoiceDraft = async ({ draftId = null, draft, files }) => {
  const body = toMultipart(draft, files);
  const response = draftId
    ? await api.put(`${DRAFTS_PATH}/${draftId}`, body, multipartConfig)
    : await api.post(DRAFTS_PATH, body, multipartConfig);
  return response.data?.data;
};

// Browsers send a keepalive request after the page is gone only while its
// body stays under 64 KB.
export const KEEPALIVE_BODY_LIMIT = 60 * 1024;

const draftUrl = (draftId) => `${SERVER_ORIGIN}/api${DRAFTS_PATH}${draftId ? `/${draftId}` : ""}`;

/**
 * JSON-only save (no file uploads; draft.retainFileKeys keeps the files
 * already stored). With keepalive it is the save sent while the tab or
 * window closes or the page is hidden: fetch keeps it going after the page
 * is gone. Errors carry error.response = { status, data } like axios.
 */
export const saveInvoiceDraftJson = async ({ draftId = null, draft, keepalive = false }) => {
  const body = JSON.stringify({ draft });
  const token = getStoredToken();
  const response = await fetch(draftUrl(draftId), {
    method: draftId ? "PUT" : "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body,
    keepalive: keepalive && new TextEncoder().encode(body).length <= KEEPALIVE_BODY_LIMIT,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.message || `Draft save failed (${response.status}).`);
    error.response = { status: response.status, data };
    throw error;
  }
  return data?.data;
};

export const deleteInvoiceDraft = (draftId) => api.delete(`${DRAFTS_PATH}/${draftId}`);

export const downloadInvoiceDraftFile = async (draftId, fileKey) =>
  (await api.get(`${DRAFTS_PATH}/${draftId}/files/${fileKey}`, { responseType: "blob", timeout: UPLOAD_TIMEOUT_MS })).data;

// Active users who can access the draft's location(s), except you and the owner.
export const getDraftShareCandidates = async (draftId) =>
  (await api.get(`${DRAFTS_PATH}/${draftId}/share-candidates`)).data?.data || [];

// Shares the draft; each user gets an in-app notification and a mail with the comment.
export const shareInvoiceDraft = (draftId, { userIds, comment }) =>
  api.post(`${DRAFTS_PATH}/${draftId}/share`, { userIds, comment });
