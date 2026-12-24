// The one role name treated as a full administrator (sees every sidebar
// module and bypasses per-module/per-location permission checks). Seed
// data must include a Roles row with this exact RoleName for admin access
// to work.
const ADMIN_ROLE_NAME = "Admin";

const isAdminRole = (roleName) =>
  String(roleName || "").trim().toLowerCase() === ADMIN_ROLE_NAME.toLowerCase();

// Users of these roles only see (and are only routed) invoices of the
// locations they were given access to in User Master (Settings &
// Hierarchy Access), nothing else.
const LOCATION_RESTRICTED_ROLE_NAMES = ["HOD", "User"];

const isLocationRestrictedRole = (roleName) => {
  const name = String(roleName || "").trim().toLowerCase();
  return LOCATION_RESTRICTED_ROLE_NAMES.some((role) => role.toLowerCase() === name);
};

module.exports = { ADMIN_ROLE_NAME, isAdminRole, LOCATION_RESTRICTED_ROLE_NAMES, isLocationRestrictedRole };
