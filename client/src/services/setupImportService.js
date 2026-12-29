import api from "./api";
import { SETUP_IMPORT_TIMEOUT_MS } from "../constants/setupImport";

export const downloadSetupTemplate = (type) =>
  api.get(`/setup-import/${type}/template`, { responseType: "blob", timeout: SETUP_IMPORT_TIMEOUT_MS });

// mode: check (list the changes) | save (apply them)
export const uploadSetupFile = (type, file, mode) => {
  const formData = new FormData();
  formData.append("file", file);
  return api
    .post(`/setup-import/${type}`, formData, {
      params: { mode },
      headers: { "Content-Type": "multipart/form-data" },
      timeout: SETUP_IMPORT_TIMEOUT_MS,
    })
    .then((response) => response.data.data);
};
