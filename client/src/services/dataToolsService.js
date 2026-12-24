import api from "./api";

// Admin > Data Tools (server/routes/dataToolsRoutes.js).
const BASE_PATH = "/admin/data-tools";

export const getDataToolsOverview = () => api.get(BASE_PATH).then((response) => response.data);

export const backupModule = (moduleKey) => api.post(`${BASE_PATH}/${moduleKey}/backup`).then((response) => response.data);

export const clearModule = (moduleKey, { confirm, backupFirst, resetIds }) =>
  api.post(`${BASE_PATH}/${moduleKey}/clear`, { confirm, backupFirst, resetIds }).then((response) => response.data);

export const clearTable = (moduleKey, table, { confirm, resetIds }) =>
  api
    .post(`${BASE_PATH}/${moduleKey}/tables/${encodeURIComponent(table)}/clear`, { confirm, resetIds })
    .then((response) => response.data);

export const restoreModule = (moduleKey, { confirm }) =>
  api.post(`${BASE_PATH}/${moduleKey}/restore`, { confirm }).then((response) => response.data);
