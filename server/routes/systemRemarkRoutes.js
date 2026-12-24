const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/permissionMiddleware");
const controller = require("../controllers/systemRemarkController");

// Admin only. Remarks are a fixed list: no create / delete routes.
router.use(authMiddleware, requireAdmin);

router.get("/", controller.listRemarks);
router.post("/:key/preview", controller.previewRemark);
router.put("/:key", controller.updateRemark);
router.post("/:key/reset", controller.resetRemark);

module.exports = router;
