const express = require("express");
const dataToolsController = require("../controllers/dataToolsController");
const authMiddleware = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/permissionMiddleware");

const router = express.Router();

// Admin only. Clear / restore need a typed confirmation word.
router.use(authMiddleware, requireAdmin);

router.get("/", dataToolsController.getOverview);
router.post("/:module/backup", dataToolsController.backup);
router.post("/:module/clear", dataToolsController.clear);
router.post("/:module/tables/:table/clear", dataToolsController.clearOneTable);
router.post("/:module/restore", dataToolsController.restore);

module.exports = router;
