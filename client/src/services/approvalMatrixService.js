import api from "./api";

const unwrap = (response) => response.data?.data;

// Approval Matrix page (admin only).
export const getApprovalMatrix = () => api.get("/approval-matrix").then(unwrap);

// rows: [{ sbuId, section, processingMode, processorIds, approver1Ids, approver2Ids }]
export const saveApprovalMatrix = (rows) => api.put("/approval-matrix/matrix", { rows });

// profitCenters: [{ locationId, userIds }]
export const saveProfitCenterAccounts = (profitCenters) =>
  api.put("/approval-matrix/profit-center-accounts", { profitCenters });

// mappings: [{ contractType, section }]
export const saveContractTypeSections = (mappings) =>
  api.put("/approval-matrix/contract-type-sections", { mappings });

export const syncApprovalMatrixAccess = () => api.post("/approval-matrix/sync-access");

// Matrix / Accounts roles of one user (User Master).
export const getUserApprovalRoles = (userId) => api.get(`/approval-matrix/users/${userId}`).then(unwrap);
