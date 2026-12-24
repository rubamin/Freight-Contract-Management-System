import React, { Suspense, lazy } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";

import {
  Box,
  Button,
  CircularProgress,
  Container,
  Typography,
} from "@mui/material";

import AuthLayout from "../layouts/AuthLayout";
import DashboardLayout from "../layouts/DashboardLayout";

import ProtectedRoute from "./ProtectedRoute";
import PublicRoute from "./PublicRoute";

// Auth
import Login from "../pages/Auth/Login";
import ForgotPassword from "../pages/Auth/ForgotPassword";
import ResetPassword from "../pages/Auth/ResetPassword";
import SetPassword from "../pages/Auth/SetPassword";

// Dashboard
import Dashboard from "../pages/Dashboard/Dashboard";

// Reports
import Reports from "../pages/Reports/Reports";

// Vendor
import VendorList from "../pages/vendor/VendorList";
import AddVendor from "../pages/vendor/AddVendor";
import EditVendor from "../pages/vendor/EditVendor";
import ViewVendor from "../pages/vendor/ViewVendor";

// Masters
import ModuleList from "../pages/modules/ModuleList";
import ModuleForm from "../pages/modules/ModuleForm";
import { moduleConfigs } from "../constants/moduleConfigs";

// Contracts
import ContractList from "../pages/Contracts/ContractList";
import AddContract from "../pages/Contracts/AddContract";
import ViewContract from "../pages/Contracts/ViewContract";
import EditContract from "../pages/Contracts/EditContract";

// Invoice
import InvoiceList from "../pages/Invoices/InvoiceList";
import AddInvoice from "../pages/Invoices/AddInvoice";
import EditInvoice from "../pages/Invoices/EditInvoice";
import MyApprovals from "../pages/Approvals/MyApprovals";
import MasterApprovals from "../pages/MasterApprovals/MasterApprovals";
import MasterApprovalSettings from "../pages/Setting/MasterApprovalSettings";
import { MASTER_APPROVALS_PATH, MASTER_APPROVAL_SETTINGS_PATH } from "../constants/masterApproval";

// Settings (Added AdminSetting import from pages folder)
import AdminSettings from "../pages/Setting/AdminSettings";
import ApprovalMatrix from "../pages/Setting/ApprovalMatrix";
import { APPROVAL_MATRIX_PATH } from "../constants/approvalMatrix";
import AccessRequestsList from "../pages/Setting/AccessRequestsList";
import UserSettings from "../pages/Setting/UserSettings";

// Users (User Master, task item 4)
import UserList from "../pages/Users/UserList";
import UserForm from "../pages/Users/UserForm";

// Main Admin tools
import EmailTemplates from "../pages/Admin/EmailTemplates";
import SystemRemarks from "../pages/Admin/SystemRemarks";
import DataTools from "../pages/Admin/DataTools";

// Profile
import Profile from "../pages/Profile/Profile";

// Optional local-only UAT kit and Software Tour (client/src/uat and
// client/src/tour are not in git). Where the folder is missing - on the
// live server - the route is simply not added.
const uatLoader = import.meta.glob("../uat/UatTesting.jsx")["../uat/UatTesting.jsx"];
const UatTesting = uatLoader ? lazy(uatLoader) : null;
const tourLoader = import.meta.glob("../tour/SoftwareTour.jsx")["../tour/SoftwareTour.jsx"];
const SoftwareTour = tourLoader ? lazy(tourLoader) : null;

const PageLoader = () => (
  <Box
    display="flex"
    justifyContent="center"
    alignItems="center"
    minHeight="100vh"
  >
    <CircularProgress />
  </Box>
);

const NotFound = () => (
  <Container maxWidth="sm">
    <Box
      minHeight="100vh"
      display="flex"
      flexDirection="column"
      justifyContent="center"
      alignItems="center"
      textAlign="center"
      gap={2}
    >
      <Typography
        variant="h1"
        color="primary"
        fontWeight={700}
      >
        404
      </Typography>

      <Typography variant="h5" fontWeight={600}>
        Page Not Found
      </Typography>

      <Typography color="text.secondary">
        The page you are trying to access doesn't exist.
      </Typography>

      <Button
        variant="contained"
        onClick={() => (window.location.href = "/dashboard")}
      >
        Go to Dashboard
      </Button>
    </Box>
  </Container>
);

const AppRoutes = () => {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route
            path="/"
            element={<Navigate to="/dashboard" replace />}
          />

          <Route element={<PublicRoute />}>
            <Route element={<AuthLayout />}>
              <Route
                path="/login"
                element={<Login />}
              />
              <Route
                path="/forgot-password"
                element={<ForgotPassword />}
              />
              <Route
                path="/reset-password"
                element={<ResetPassword />}
              />
            </Route>
          </Route>

          {/* First sign-in: the page checks the session itself */}
          <Route element={<AuthLayout />}>
            <Route
              path="/set-password"
              element={<SetPassword />}
            />
          </Route>

          {/* Users are created by an Admin only */}
          <Route
            path="/register"
            element={<Navigate to="/login" replace />}
          />

          <Route element={<ProtectedRoute />}>
            <Route element={<DashboardLayout />}>
              {/* Dashboard */}
              <Route path="/dashboard" element={<Dashboard />} />

              {/* Reports */}
              <Route path="/reports" element={<Reports />} />

              {/* Vendor */}
              <Route path="/vendors" element={<VendorList />} />
              <Route path="/vendors/add" element={<AddVendor />} />
              <Route path="/vendors/edit/:id" element={<EditVendor />} />
              <Route path="/vendors/view/:id" element={<ViewVendor />} />

              {/* Masters */}
              <Route
                path="/masters/vehicle-types"
                element={<ModuleList configKey="vehicleTypes" />}
              />
              <Route
                path="/masters/vehicle-types/add"
                element={<ModuleForm configKey="vehicleTypes" config={moduleConfigs.vehicleTypes} />}
              />
              <Route
                path="/masters/vehicle-types/edit/:id"
                element={<ModuleForm configKey="vehicleTypes" config={moduleConfigs.vehicleTypes} />}
              />

              <Route
                path="/masters/weights"
                element={<ModuleList configKey="weights" />}
              />
              <Route
                path="/masters/weights/add"
                element={<ModuleForm configKey="weights" config={moduleConfigs.weights} />}
              />
              <Route
                path="/masters/weights/edit/:id"
                element={<ModuleForm configKey="weights" config={moduleConfigs.weights} />}
              />

              <Route
                path="/masters/destinations"
                element={<ModuleList configKey="destinations" />}
              />
              <Route
                path="/masters/destinations/add"
                element={<ModuleForm configKey="destinations" config={moduleConfigs.destinations} />}
              />
              <Route
                path="/masters/destinations/edit/:id"
                element={<ModuleForm configKey="destinations" config={moduleConfigs.destinations} />}
              />

              <Route
                path="/masters/customers"
                element={<ModuleList configKey="customers" />}
              />
              <Route
                path="/masters/customers/add"
                element={<ModuleForm configKey="customers" config={moduleConfigs.customers} />}
              />
              <Route
                path="/masters/customers/edit/:id"
                element={<ModuleForm configKey="customers" config={moduleConfigs.customers} />}
              />

              {/* Contracts */}
              <Route
                path="/contracts"
                element={<ContractList />}
              />

              <Route
                path="/contracts/add"
                element={<AddContract />}
              />

              {/* Core Contract Sub-Paths */}
              <Route 
                path="/contracts/view/:id" 
                element={<ViewContract />} 
              />
              <Route 
                path="/contracts/edit/:id" 
                element={<EditContract />} 
              />

              {/* Invoice */}
              <Route
                path="/invoices"
                element={<InvoiceList />}
              />

              <Route
                path="/invoices/add"
                element={<AddInvoice />}
              />

              <Route
                path="/invoices/edit"
                element={<EditInvoice />}
              />

              {/* Invoices waiting for the logged-in user's approval */}
              <Route
                path="/approvals"
                element={<MyApprovals />}
              />

              {/* Master Add / Edit requests held for approval */}
              <Route
                path={MASTER_APPROVALS_PATH}
                element={<MasterApprovals />}
              />

              {/* Which master changes need approval, and by whom (Admin) */}
              <Route
                path={MASTER_APPROVAL_SETTINGS_PATH}
                element={<MasterApprovalSettings />}
              />

              {/* Bills Approval Matrix: Division x Section, Accounts by PC (Admin) */}
              <Route
                path={APPROVAL_MATRIX_PATH}
                element={<ApprovalMatrix />}
              />

              {/* Admin Settings Route */}
              <Route
                path="/admin/settings"
                element={<AdminSettings />}
              />

              {/* Access Requests queue (task item 19/20) */}
              <Route
                path="/admin/access-requests"
                element={<AccessRequestsList />}
              />

              {/* User Master (task item 4) */}
              <Route path="/admin/users" element={<UserList />} />
              <Route path="/admin/users/add" element={<UserForm />} />
              <Route path="/admin/users/edit/:id" element={<UserForm />} />

              {/* Main Admin tools */}
              <Route path="/admin/email-templates" element={<EmailTemplates />} />
              <Route path="/admin/system-remarks" element={<SystemRemarks />} />
              <Route path="/admin/data-tools" element={<DataTools />} />

              {/* Local-only kits (see the loaders at the top) */}
              {UatTesting && <Route path="/uat" element={<UatTesting />} />}
              {SoftwareTour && <Route path="/tour" element={<SoftwareTour />} />}

              {/* Personal Profile & Settings Routes */}
              <Route
                path="/profile"
                element={<Profile />}
              />

              <Route
                path="/settings/preferences"
                element={<UserSettings />}
              />

            </Route>
          </Route>

          {/* Fallback Catch-All Route */}
          <Route
            path="*"
            element={<NotFound />}
          />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default AppRoutes;