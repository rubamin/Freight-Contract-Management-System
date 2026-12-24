const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/permissionMiddleware");
const controller = require("../controllers/approvalMatrix.controller");

// Approval Matrix (Division x Section), Accounts by Profit Center and
// Section by Contract Type - all admin only.
router.use(authMiddleware, requireAdmin);

router.get("/", controller.getConfig);
router.put("/matrix", controller.saveMatrix);
router.put("/profit-center-accounts", controller.saveProfitCenterAccounts);
router.put("/contract-type-sections", controller.saveContractTypeSections);
router.post("/sync-access", controller.syncAccess);
router.get("/users/:userId", controller.getUserRoles);

module.exports = router;
