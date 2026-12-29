const setupImportService = require("../services/setupImport");
const { SETUP_IMPORT_MODES } = require("../constants/setupImport");

const XLSX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const sendError = (res, error) =>
  res.status(error.status || error.statusCode || 500).json({ success: false, message: error.message || "Request failed." });

const downloadTemplate = async (req, res) => {
  try {
    const { workbook, fileName } = await setupImportService.buildTemplate(req.params.type);
    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader("Content-Type", XLSX_MIME_TYPE);
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    return res.send(Buffer.from(buffer));
  } catch (error) {
    return sendError(res, error);
  }
};

const upload = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: "Choose an Excel file first." });
    const mode = req.query.mode === SETUP_IMPORT_MODES.SAVE ? SETUP_IMPORT_MODES.SAVE : SETUP_IMPORT_MODES.CHECK;
    const data = await setupImportService.runImport({
      type: req.params.type, mode, buffer: req.file.buffer, user: req.user, ip: req.ip,
    });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
};

module.exports = { downloadTemplate, upload };
