const express = require("express");
const multer = require("multer");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const { requireAdmin } = require("../middleware/permissionMiddleware");
const controller = require("../controllers/emailTemplateController");

const LOGO_MAX_BYTES = 1024 * 1024;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/gif"];
const logoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LOGO_MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) =>
    LOGO_TYPES.includes(file.mimetype) ? cb(null, true) : cb(new Error("The logo must be a PNG, JPG or GIF image.")),
}).single("logo");

// Admin only. Templates are a fixed list: no create / delete routes.
router.use(authMiddleware, requireAdmin);

// Logo / header / footer shared by every email (before /:key).
router.get("/layout", controller.getLayoutSettings);
router.put("/layout", controller.updateLayout);
router.post(
  "/layout/logo",
  (req, res, next) => logoUpload(req, res, (err) => (err
    ? res.status(400).json({ success: false, message: err.code === "LIMIT_FILE_SIZE" ? "The logo can be at most 1 MB." : err.message })
    : next())),
  controller.uploadLogo
);
router.delete("/layout/logo", controller.removeLogo);
router.post("/layout/reset", controller.restoreLayoutDefault);

router.get("/", controller.listTemplates);
router.get("/:key", controller.getTemplateDetails);
router.put("/:key", controller.updateTemplate);
router.post("/:key/reset", controller.restoreTemplateDefault);
// Stop / start (never delete) an email.
router.put("/:key/enabled", controller.setEnabled);
router.post("/:key/preview", controller.previewTemplate);
router.post("/:key/test", controller.sendTestEmail);

module.exports = router;
