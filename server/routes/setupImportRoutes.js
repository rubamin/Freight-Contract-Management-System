const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/permissionMiddleware");
const upload = require("../middleware/uploadMiddelware");
const controller = require("../controllers/setupImport.controller");

// Bulk upload of users, permissions, hierarchy and approvals - admin only.
router.use(authMiddleware, requireAdmin);

router.get("/:type/template", controller.downloadTemplate);
// ?mode=check (default) lists the changes, ?mode=save applies them.
router.post("/:type", upload.setupExcel, controller.upload);

module.exports = router;
