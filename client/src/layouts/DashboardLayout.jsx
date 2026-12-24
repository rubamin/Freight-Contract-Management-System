import React, { useState, useEffect } from "react";
import {
  AppBar,
  Avatar,
  Box,
  Divider,
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Typography,
  Menu,
  MenuItem,
  IconButton,
  Tooltip,
} from "@mui/material";

import {
  Dashboard as DashboardIcon,
  Logout,
  People,
  KeyboardArrowDown,
  Person,
  Settings,
  Assessment,
  MenuOpen,
  LocalShipping,
  Place,
  Scale,
  DirectionsCar,
  Groups,
  ManageAccounts,
  FactCheck,
  PendingActions,
  AccountTree,
  LockReset,
  ReceiptLong,
  MailOutlined,
  Notes,
  Storage,
  Science,
  Explore,
  Menu as MenuIcon,
} from "@mui/icons-material";

import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { useTheme } from "@mui/material/styles";
import useMediaQuery from "@mui/material/useMediaQuery";

import { logout } from "../redux/slices/authSlice";
import { MODULE_KEYS } from "../constants/modules";
import { MASTER_APPROVAL_MODULE_KEYS, MASTER_APPROVALS_PATH, MASTER_APPROVAL_SETTINGS_PATH } from "../constants/masterApproval";
import { APPROVAL_MATRIX_PATH } from "../constants/approvalMatrix";
import { APP_SHORT_NAME, COMPANY_NAME, LOGO_MIN_URL, LOGO_URL } from "../constants/branding";
import { getMyPermissions } from "../services/userService";
import useLocalStorageState from "../hooks/useLocalStorageState";
import NotificationCenter from "../components/common/NotificationCenter";

// Sidebar widths for the expanded and collapsed (icons-only) states
const EXPANDED_DRAWER_WIDTH = 264;
const COLLAPSED_DRAWER_WIDTH = 72;
const APP_BAR_HEIGHT = 64;
const SIDEBAR_COLLAPSED_STORAGE_KEY = "sidebarCollapsed";

// Every possible sidebar item, each tagged with the module permission key
// that gates it. Dashboard has no gate. My Profile / My Settings live in
// the user menu (top right), not here.
const ALL_NAVIGATION_ITEMS = [
  { label: "Dashboard", path: "/dashboard", icon: <DashboardIcon />, moduleKey: null },
  { label: "Vendor Master", path: "/vendors", icon: <People />, moduleKey: MODULE_KEYS.VENDOR_MASTER },
  { label: "Contract Master", path: "/contracts", icon: <LocalShipping />, moduleKey: MODULE_KEYS.CONTRACT_MASTER },
  { label: "Destination Master", path: "/masters/destinations", icon: <Place />, moduleKey: MODULE_KEYS.DESTINATION_MASTER },
  { label: "Weight Master", path: "/masters/weights", icon: <Scale />, moduleKey: MODULE_KEYS.WEIGHT_MASTER },
  { label: "Vehicle Type Master", path: "/masters/vehicle-types", icon: <DirectionsCar />, moduleKey: MODULE_KEYS.VEHICLE_TYPE_MASTER },
  { label: "Customer / Supplier Master", path: "/masters/customers", icon: <Groups />, moduleKey: MODULE_KEYS.CUSTOMER_MASTER },
  { label: "Invoices", path: "/invoices", icon: <ReceiptLong />, moduleKey: MODULE_KEYS.INVOICES },
  // Only users assigned to an approval workflow step (and admins).
  { label: "Invoices Approvals", path: "/approvals", icon: <FactCheck />, moduleKey: null, approversOnly: true },
  // Master changes held for approval - approvers, admins and every user
  // who can add or edit a master.
  { label: "Master Approvals", path: MASTER_APPROVALS_PATH, icon: <PendingActions />, moduleKey: null, masterApprovalsOnly: true },
  { label: "User Master", path: "/admin/users", icon: <ManageAccounts />, moduleKey: MODULE_KEYS.USER_MASTER },
  { label: "Hierarchy & Profit Centers", path: "/admin/settings", icon: <Settings />, moduleKey: MODULE_KEYS.SETTINGS_HIERARCHY },
  { label: "Approval Matrix", path: APPROVAL_MATRIX_PATH, icon: <FactCheck />, moduleKey: null, adminOnly: true },
  { label: "Master Approval Workflow", path: MASTER_APPROVAL_SETTINGS_PATH, icon: <AccountTree />, moduleKey: null, adminOnly: true },
  { label: "Access Requests", path: "/admin/access-requests", icon: <ManageAccounts />, moduleKey: MODULE_KEYS.USER_MASTER },
  { label: "Reports", path: "/reports", icon: <Assessment />, moduleKey: MODULE_KEYS.REPORTS },
  // Main Admin tools
  { label: "Email Templates", path: "/admin/email-templates", icon: <MailOutlined />, moduleKey: null, adminOnly: true },
  { label: "System Remarks", path: "/admin/system-remarks", icon: <Notes />, moduleKey: null, adminOnly: true },
  { label: "Data Tools", path: "/admin/data-tools", icon: <Storage />, moduleKey: null, adminOnly: true },
  // Optional local-only kits (client/src/uat, client/src/tour are not in
  // git): shown only where that folder exists.
  ...(Object.keys(import.meta.glob("../uat/UatTesting.jsx")).length
    ? [{ label: "UAT Testing", path: "/uat", icon: <Science />, moduleKey: null }]
    : []),
  ...(Object.keys(import.meta.glob("../tour/SoftwareTour.jsx")).length
    ? [{ label: "Software Tour", path: "/tour", icon: <Explore />, moduleKey: null }]
    : []),
];

// Fixed title in the top bar, next to the logo.
const APP_BAR_TITLE = "Freight Invoice Management";

const getInitials = (name) =>
  String(name || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "U";

const DashboardLayout = () => {
  const theme = useTheme();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  const { user } = useSelector((state) => state.auth);

  // Module permissions drive which sidebar items render. Admins get every
  // item; everyone else only sees modules where CanView is true. Defaults
  // to just the ungated items while permissions are still loading.
  const [permissions, setPermissions] = useState({ isAdmin: false, modulePermissions: {} });

  useEffect(() => {
    let isMounted = true;
    getMyPermissions()
      .then((res) => {
        if (isMounted) setPermissions(res.data.data);
      })
      .catch((err) => console.error("Failed to load sidebar permissions", err));
    return () => {
      isMounted = false;
    };
  }, []);

  const isAdmin =
    permissions.isAdmin ||
    String(user?.role?.RoleName || "").trim().toLowerCase() === "admin";

  const hasAnyMasterWrite = MASTER_APPROVAL_MODULE_KEYS.some((moduleKey) => {
    const modulePermission = permissions.modulePermissions?.[moduleKey];
    return Boolean(modulePermission?.CanAdd || modulePermission?.CanEdit);
  });

  const navigationItems = ALL_NAVIGATION_ITEMS.filter((item) => {
    if (item.adminOnly) return isAdmin;
    if (item.masterApprovalsOnly) return isAdmin || Boolean(permissions.isMasterApprover) || hasAnyMasterWrite;
    if (item.approversOnly) return isAdmin || Boolean(permissions.isWorkflowApprover);
    if (!item.moduleKey) return true;
    if (isAdmin) return true;
    return Boolean(permissions.modulePermissions?.[item.moduleKey]?.CanView);
  });

  // Sidebar collapsed/expanded state, persisted across refreshes
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useLocalStorageState(
    SIDEBAR_COLLAPSED_STORAGE_KEY,
    false
  );

  // Below "sm" the sidebar is an overlay drawer opened from the app bar.
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const collapsed = !isMobile && isSidebarCollapsed;
  const drawerWidth = isMobile ? 0 : collapsed ? COLLAPSED_DRAWER_WIDTH : EXPANDED_DRAWER_WIDTH;

  const handleNavToggle = () => {
    if (isMobile) setMobileDrawerOpen(true);
    else setIsSidebarCollapsed((prev) => !prev);
  };

  // User menu
  const [anchorEl, setAnchorEl] = useState(null);
  const open = Boolean(anchorEl);
  const handleMenuOpen = (event) => setAnchorEl(event.currentTarget);
  const handleMenuClose = () => setAnchorEl(null);
  const goTo = (path) => {
    handleMenuClose();
    navigate(path);
  };

  const handleLogoutClick = () => {
    handleMenuClose();
    dispatch(logout());
    navigate("/login");
  };


  const sidebar = theme.palette.sidebar;

  return (
    <Box sx={{ display: "flex", bgcolor: "background.default", minHeight: "100vh" }}>
      {/* ===================== Top Navigation Bar ===================== */}
      <AppBar
        elevation={0}
        position="fixed"
        sx={{
          bgcolor: "#FFFFFF",
          color: "text.primary",
          borderBottom: "1px solid",
          borderColor: "divider",
          ml: `${drawerWidth}px`,
          width: `calc(100% - ${drawerWidth}px)`,
          height: APP_BAR_HEIGHT,
          transition: "margin-left 0.2s ease, width 0.2s ease",
          zIndex: (t) => t.zIndex.drawer + 1,
        }}
      >
        <Toolbar
          sx={{
            minHeight: `${APP_BAR_HEIGHT}px !important`,
            px: { xs: 1.5, sm: 2.5 },
            gap: 1.5,
          }}
        >
          <Tooltip title={isMobile ? "Open menu" : collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <IconButton onClick={handleNavToggle} aria-label="Toggle navigation" sx={{ color: "text.secondary" }}>
              {isMobile || collapsed ? <MenuIcon /> : <MenuOpen />}
            </IconButton>
          </Tooltip>

          {/* On phones the sidebar is hidden, so show the mark here. */}
          {isMobile && (
            <Box component="img" src={LOGO_MIN_URL} alt={COMPANY_NAME} sx={{ height: 28, width: 28 }} />
          )}

          <Typography variant="h6" noWrap sx={{ fontWeight: 600, flexGrow: 1, minWidth: 0 }}>
            {APP_BAR_TITLE}
          </Typography>

          <Box sx={{ display: "flex", alignItems: "center", gap: { xs: 1, sm: 2 } }}>
            <NotificationCenter />

            <Divider orientation="vertical" flexItem sx={{ my: 1.5, display: { xs: "none", sm: "block" } }} />

            {/* User menu trigger */}
            <Box
              onClick={handleMenuOpen}
              role="button"
              aria-haspopup="menu"
              aria-label="Open user menu"
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.25,
                cursor: "pointer",
                py: 0.5,
                px: 1,
                borderRadius: 1,
                "&:hover": { bgcolor: "#F3F4F6" },
              }}
            >
              <Avatar sx={{ bgcolor: "primary.main", width: 34, height: 34, fontSize: 14, fontWeight: 600 }}>
                {getInitials(user?.FullName)}
              </Avatar>

              <Box sx={{ display: { xs: "none", md: "flex" }, flexDirection: "column", lineHeight: 1.2 }}>
                <Typography variant="body2" fontWeight={600} color="text.primary" noWrap>
                  {user?.FullName || "User"}
                </Typography>
                {user?.role?.RoleName && (
                  <Typography variant="caption" color="text.secondary" noWrap>
                    {user.role.RoleName}
                  </Typography>
                )}
              </Box>

              <KeyboardArrowDown fontSize="small" sx={{ color: "text.secondary" }} />
            </Box>

            <Menu
              anchorEl={anchorEl}
              open={open}
              onClose={handleMenuClose}
              transformOrigin={{ horizontal: "right", vertical: "top" }}
              anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
              slotProps={{
                paper: {
                  elevation: 3,
                  sx: {
                    mt: 1,
                    minWidth: 220,
                    border: "1px solid",
                    borderColor: "divider",
                    "& .MuiMenuItem-root": { fontSize: 14, py: 1 },
                  },
                },
              }}
            >
              <Box sx={{ px: 2, py: 1.25 }}>
                <Typography variant="subtitle2" fontWeight={600} noWrap>
                  {user?.FullName || "User"}
                </Typography>
                <Typography variant="body2" color="text.secondary" noWrap>
                  {user?.Email || ""}
                </Typography>
              </Box>
              <Divider sx={{ my: 0.5 }} />
              <MenuItem onClick={() => goTo("/profile")}>
                <ListItemIcon sx={{ minWidth: 30 }}>
                  <Person fontSize="small" />
                </ListItemIcon>
                My Profile
              </MenuItem>
              <MenuItem onClick={() => goTo("/settings/preferences")}>
                <ListItemIcon sx={{ minWidth: 30 }}>
                  <Settings fontSize="small" />
                </ListItemIcon>
                My Settings
              </MenuItem>
              <MenuItem onClick={() => goTo("/profile#change-password")}>
                <ListItemIcon sx={{ minWidth: 30 }}>
                  <LockReset fontSize="small" />
                </ListItemIcon>
                Change password
              </MenuItem>
              <Divider sx={{ my: 0.5 }} />
              <MenuItem onClick={handleLogoutClick} sx={{ color: "error.main" }}>
                <ListItemIcon sx={{ color: "error.main", minWidth: 30 }}>
                  <Logout fontSize="small" />
                </ListItemIcon>
                Logout
              </MenuItem>
            </Menu>
          </Box>
        </Toolbar>
      </AppBar>

      {/* ===================== Sidebar ===================== */}
      <Drawer
        variant={isMobile ? "temporary" : "permanent"}
        open={isMobile ? mobileDrawerOpen : true}
        onClose={() => setMobileDrawerOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          width: isMobile ? EXPANDED_DRAWER_WIDTH : drawerWidth,
          flexShrink: 0,
          transition: "width 0.2s ease",
          // The mobile overlay must sit above the app bar.
          ...(isMobile && { zIndex: (t) => t.zIndex.drawer + 2 }),
          "& .MuiDrawer-paper": {
            width: isMobile ? EXPANDED_DRAWER_WIDTH : drawerWidth,
            bgcolor: sidebar.background,
            color: "#FFFFFF",
            borderRight: 0,
            overflowX: "hidden",
            transition: "width 0.2s ease",
            display: "flex",
            flexDirection: "column",
          },
        }}
      >
        {/* Brand header: white so the logo (white background) sits cleanly. */}
        <Box
          sx={{
            height: APP_BAR_HEIGHT,
            flexShrink: 0,
            bgcolor: "#FFFFFF",
            borderBottom: "3px solid",
            borderColor: "secondary.main",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            px: collapsed ? 1 : 2.5,
          }}
        >
          <Box
            component="img"
            src={collapsed ? LOGO_MIN_URL : LOGO_URL}
            alt={`${COMPANY_NAME} logo`}
            sx={{ height: collapsed ? 36 : 38, width: "auto", maxWidth: "100%", cursor: "pointer" }}
            onClick={() => navigate("/dashboard")}
          />
        </Box>

        {!collapsed && (
          <Typography
            variant="caption"
            noWrap
            sx={{
              px: 3,
              pt: 2,
              pb: 0.5,
              color: sidebar.textMuted,
              fontWeight: 600,
              letterSpacing: 0.8,
              textTransform: "uppercase",
              fontSize: 11,
            }}
          >
            {APP_SHORT_NAME}
          </Typography>
        )}

        {/* Navigation links */}
        <List sx={{ px: collapsed ? 1 : 1.5, py: 1, flexGrow: 1, overflowY: "auto" }}>
          {navigationItems.map((item) => {
            const active = location.pathname.startsWith(item.path);

            const button = (
              <ListItemButton
                onClick={() => {
                  navigate(item.path);
                  if (isMobile) setMobileDrawerOpen(false);
                }}
                selected={active}
                sx={{
                  position: "relative",
                  borderRadius: 1,
                  mb: 0.25,
                  minHeight: 42,
                  px: collapsed ? 0 : 1.5,
                  justifyContent: collapsed ? "center" : "flex-start",
                  color: active ? "#FFFFFF" : sidebar.textMuted,
                  "&::before": {
                    content: '""',
                    position: "absolute",
                    left: 0,
                    top: 8,
                    bottom: 8,
                    width: 3,
                    borderRadius: 2,
                    bgcolor: active ? sidebar.activeBar : "transparent",
                  },
                  "&:hover": { bgcolor: sidebar.hover, color: "#FFFFFF" },
                  "&.Mui-selected, &.Mui-selected:hover": { bgcolor: sidebar.activeItem },
                }}
              >
                <ListItemIcon
                  sx={{
                    color: active ? sidebar.activeBar : "inherit",
                    minWidth: collapsed ? 0 : 38,
                    justifyContent: "center",
                    "& svg": { fontSize: 21 },
                  }}
                >
                  {item.icon}
                </ListItemIcon>
                {!collapsed && (
                  <ListItemText
                    primary={item.label}
                    slotProps={{
                      primary: { noWrap: true, sx: { fontSize: 14, fontWeight: active ? 600 : 500 } },
                    }}
                  />
                )}
              </ListItemButton>
            );

            return collapsed ? (
              <Tooltip key={item.path} title={item.label} placement="right">
                {button}
              </Tooltip>
            ) : (
              <React.Fragment key={item.path}>{button}</React.Fragment>
            );
          })}
        </List>

      </Drawer>

      {/* ===================== Page content ===================== */}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          // The permanent Drawer is a flex sibling and already reserves its
          // width, so no extra margin-left here.
          mt: `${APP_BAR_HEIGHT}px`,
          p: { xs: 1.5, sm: 2.5 },
          minHeight: `calc(100vh - ${APP_BAR_HEIGHT}px)`,
          minWidth: 0,
          overflowX: "auto",
        }}
      >
        <Box sx={{ maxWidth: "1800px", mx: "auto" }}>
          {/* Pages (e.g. Add / Edit Invoice) size their layout by the sidebar state */}
          <Outlet context={{ isSidebarCollapsed: collapsed }} />
        </Box>
      </Box>
    </Box>
  );
};

export default DashboardLayout;
