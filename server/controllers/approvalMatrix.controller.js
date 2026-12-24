const approvalMatrixService = require("../services/approvalMatrix.service");

const sendError = (res, error) =>
  res.status(error.statusCode || 500).json({ success: false, message: error.message || "Request failed." });

const getConfig = async (req, res) => {
  try {
    return res.status(200).json({ success: true, data: await approvalMatrixService.getMatrixConfig() });
  } catch (error) {
    return sendError(res, error);
  }
};

const saveMatrix = async (req, res) => {
  try {
    const result = await approvalMatrixService.saveMatrix(req.body || {}, req.user.UserID);
    return res.status(200).json({
      success: true,
      message: `Approval Matrix saved (${result.rowCount} rows). Invoice access updated for ${result.accessUserCount} users.`,
      data: result,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

const saveProfitCenterAccounts = async (req, res) => {
  try {
    const result = await approvalMatrixService.saveProfitCenterAccounts(req.body || {}, req.user.UserID);
    return res.status(200).json({ success: true, message: "Accounts by profit center saved.", data: result });
  } catch (error) {
    return sendError(res, error);
  }
};

const saveContractTypeSections = async (req, res) => {
  try {
    const result = await approvalMatrixService.saveContractTypeSections(req.body || {}, req.user.UserID);
    return res.status(200).json({ success: true, message: "Sections by contract type saved.", data: result });
  } catch (error) {
    return sendError(res, error);
  }
};

const syncAccess = async (req, res) => {
  try {
    const result = await approvalMatrixService.syncMatrixAccess();
    return res.status(200).json({ success: true, message: `Invoice access re-applied for ${result.accessUserCount} users.`, data: result });
  } catch (error) {
    return sendError(res, error);
  }
};

// Matrix roles of one user (User Master view).
const getUserRoles = async (req, res) => {
  try {
    return res.status(200).json({ success: true, data: await approvalMatrixService.getUserMatrixRoles(Number(req.params.userId)) });
  } catch (error) {
    return sendError(res, error);
  }
};

module.exports = { getConfig, saveMatrix, saveProfitCenterAccounts, saveContractTypeSections, syncAccess, getUserRoles };
