const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const vendorRoutes = require("./routes/vendor.routes");
const authRoutes = require("./routes/authRoutes");
const masterRoutes = require("./routes/masterRoutes");
const contractRoutes = require("./routes/contractRoutes");
const invoiceRoutes = require("./routes/invoiceRoutes");
const userRoutes = require("./routes/userRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const reportsRoutes = require("./routes/reportsRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const errorMiddleware = require("./middleware/errorMiddelware");
const settingRoutes = require('./routes/settingRoutes');
const permissionRoutes = require('./routes/permissionRoutes');
const accessRequestRoutes = require('./routes/accessRequestRoutes');
const approvalWorkflowRoutes = require('./routes/approvalWorkflowRoutes');
const masterApprovalRoutes = require('./routes/masterApprovalRoutes');
const approvalMatrixRoutes = require('./routes/approvalMatrixRoutes');
const setupImportRoutes = require('./routes/setupImportRoutes');
const emailTemplateRoutes = require('./routes/emailTemplateRoutes');
const systemRemarkRoutes = require('./routes/systemRemarkRoutes');
const dataToolsRoutes = require('./routes/dataToolsRoutes');
const path = require("path");

const app = express();

app.use(cors());

app.use(helmet());

app.use(morgan("dev"));

app.use(express.json());

app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
    res.json({
        success: true,
        message: "Freight Invoice Management API Running"
    });
});


app.use("/api/auth", authRoutes);
app.use("/api/vendors", vendorRoutes);
app.use("/api/masters", masterRoutes);
app.use("/api/contracts", contractRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/users", userRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/reports", reportsRoutes);
app.use("/api/notifications", notificationRoutes);
app.use('/api/settings', settingRoutes);
app.use('/api/permissions', permissionRoutes);
app.use('/api/access-requests', accessRequestRoutes);
app.use('/api/approval-workflow', approvalWorkflowRoutes);
app.use('/api/master-approvals', masterApprovalRoutes);
app.use('/api/approval-matrix', approvalMatrixRoutes);
app.use('/api/setup-import', setupImportRoutes);
// Main Admin tools
app.use('/api/admin/email-templates', emailTemplateRoutes);
app.use('/api/admin/system-remarks', systemRemarkRoutes);
app.use('/api/admin/data-tools', dataToolsRoutes);
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// Optional local-only UAT kit (server/uat/ is not in git). Not present on
// the live server, so /api/uat simply does not exist there.
try {
    app.use('/api/uat', require('./uat/uatRoutes'));
    console.log('[uat] UAT testing API enabled at /api/uat (local kit).');
} catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND' || !String(error.message).includes('uatRoutes')) throw error;
}

app.use(errorMiddleware);
module.exports = app;
