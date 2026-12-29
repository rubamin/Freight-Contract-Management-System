const { User, Role, UserModulePermission } = require("../../models");
const userService = require("../userService");
const permissionService = require("../permission.service");
const approvalMatrixService = require("../approvalMatrix.service");
const { MODULE_KEYS, MODULE_LABELS } = require("../../constants/modules");
const { isAdminRole } = require("../../constants/roles");
const { ACCESS_LEVELS, CHANGE_KINDS } = require("../../constants/setupImport");
const { describeLocationAccess } = require("../../utils/locationAccess");
const { MOBILE_NUMBER_ERROR, isValidMobileNumber } = require("../../utils/mobileNumber");
const { cellText, compact, sameText, accessLabel, parseAccess, parseChoice, createUserDirectory } = require("./helpers");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACCESS_OPTIONS = ACCESS_LEVELS.map((level) => level.label);
const STATUSES = [
  { label: "Active", value: true, aliases: ["1", "yes", "true"] },
  { label: "Inactive", value: false, aliases: ["0", "no", "false"] },
];
const statusLabel = (isActive) => (isActive ? "Active" : "Inactive");

const loadUsers = async () => {
  const users = await User.findAll({
    attributes: ["UserID", "RoleID", "FullName", "Email", "MobileNo", "IsActive"],
    include: [{ model: Role, as: "role", attributes: ["RoleName"] }],
    order: [["FullName", "ASC"]],
  });
  return users.map((user) => ({
    UserID: user.UserID,
    RoleID: user.RoleID,
    FullName: cellText(user.FullName),
    Email: user.Email,
    MobileNo: cellText(user.MobileNo),
    IsActive: Boolean(user.IsActive),
    RoleName: user.role?.RoleName || "",
  }));
};

// Reports a second row for the same e-mail.
const createDuplicateCheck = () => {
  const seen = new Map();
  return (key, row) => {
    const first = seen.get(key.toLowerCase());
    if (first) return `"${key}" is already on row ${first}.`;
    seen.set(key.toLowerCase(), row);
    return null;
  };
};

// ---------------------------------------------------------------------
//  Users - matched by e-mail
// ---------------------------------------------------------------------
const usersImporter = {
  sheetName: "Users",
  fileName: "Users",
  title: "User Master - bulk upload",
  tableName: "Users",
  instructions: [
    "One row per user. Users are matched by Email: a new e-mail creates a user, an existing one is updated.",
    "A blank Mobile No or Status keeps what is saved now. Users that are not in the file are not touched.",
    "Each new user is e-mailed the login ID and a temporary password. If that e-mail fails, that user is not created.",
    "Passwords are never read from Excel. To change a user's e-mail, use Edit in User Master.",
  ],
  load: async () => ({
    users: await loadUsers(),
    roles: (await userService.listRoles()).map((role) => ({ id: role.RoleID, label: role.RoleName })),
  }),
  columns: ({ roles }) => [
    { key: "email", header: "Email", required: true, width: 38, aliases: ["Email ID", "Login ID"], help: "Login ID of the user. Must be unique." },
    { key: "fullName", header: "Full Name", required: true, width: 28, help: "Name shown in the system." },
    { key: "role", header: "Role", required: true, width: 16, options: roles.map((role) => role.label), help: "User = enters or books bills. HOD = approver." },
    { key: "mobile", header: "Mobile No", width: 18, text: true, help: "10 digits, without +91." },
    { key: "status", header: "Status", width: 14, options: STATUSES.map((status) => status.label), help: "Blank = Active for a new user." },
  ],
  currentRows: ({ users }) => users.map((user) => ({
    email: user.Email, fullName: user.FullName, role: user.RoleName, mobile: user.MobileNo, status: statusLabel(user.IsActive),
  })),
  plan: (rows, { users, roles }, actor) => {
    const errors = [];
    const changes = [];
    const findDuplicate = createDuplicateCheck();
    rows.forEach(({ row, values }) => {
      const fail = (message) => errors.push({ row, message });
      const before = errors.length;
      const role = parseChoice(values.role, roles);
      const status = values.status ? parseChoice(values.status, STATUSES) : null;
      if (!EMAIL_PATTERN.test(values.email)) fail(values.email ? `"${values.email}" is not a valid e-mail.` : "Email is required.");
      if (!values.fullName) fail("Full Name is required.");
      if (!role) fail(`Role "${values.role}" is not valid. Use: ${roles.map((item) => item.label).join(" / ")}.`);
      if (values.status && !status) fail(`Status "${values.status}" is not valid. Use Active or Inactive.`);
      if (!isValidMobileNumber(values.mobile)) fail(MOBILE_NUMBER_ERROR);
      const duplicate = values.email && findDuplicate(values.email, row);
      if (duplicate) fail(duplicate);
      if (errors.length > before) return;

      const existing = users.find((user) => sameText(user.Email, values.email));
      const item = `${values.fullName} (${values.email})`;
      if (!existing) {
        if (status && !status.value) return fail("A new user must be Active.");
        changes.push({
          row, item, kind: CHANGE_KINDS.NEW, details: [`Role: ${role.label}`, "Login e-mail will be sent"],
          data: { FullName: values.fullName, Email: values.email, MobileNo: values.mobile || null, RoleID: role.id },
        });
        return;
      }

      const isSelf = Number(existing.UserID) === Number(actor.UserID);
      const roleChanged = Number(existing.RoleID) !== Number(role.id);
      const statusChanged = Boolean(status) && status.value !== existing.IsActive;
      if (isSelf && (roleChanged || statusChanged)) return fail("You cannot change the role or status of your own account.");
      const details = [];
      if (existing.FullName !== values.fullName) details.push(`Name: ${existing.FullName || "-"} → ${values.fullName}`);
      if (roleChanged) details.push(`Role: ${existing.RoleName || "-"} → ${role.label}`);
      if (values.mobile && values.mobile !== existing.MobileNo) details.push(`Mobile: ${existing.MobileNo || "-"} → ${values.mobile}`);
      if (statusChanged) details.push(`Status: ${statusLabel(existing.IsActive)} → ${status.label}`);
      if (!details.length) return;
      changes.push({
        row, item, kind: CHANGE_KINDS.UPDATE, details, userId: existing.UserID,
        data: { FullName: values.fullName, MobileNo: values.mobile || existing.MobileNo || null, RoleID: role.id },
        isActive: statusChanged ? status.value : undefined,
      });
    });
    return { errors, changes, warnings: [] };
  },
  applyEach: async (change, { actor, ip }) => {
    if (change.kind === CHANGE_KINDS.NEW) {
      await userService.createUser(change.data, { ip, actorId: actor.UserID });
      return;
    }
    await userService.updateUser(change.userId, change.data);
    if (change.isActive !== undefined) await userService.setUserActive(change.userId, change.isActive);
  },
};

// ---------------------------------------------------------------------
//  Permission sheets: one row per user, one column per module / location
// ---------------------------------------------------------------------
const PERSON_COLUMNS = [
  { key: "email", header: "Email", required: true, width: 38, help: "The user must already be in User Master." },
  { key: "fullName", header: "Full Name", reference: true, width: 24, help: "Only to help you read the sheet." },
  { key: "role", header: "Role", reference: true, width: 14, help: "Only to help you read the sheet." },
  { key: "note", header: "Note", reference: true, width: 40, help: "Your own remark; it is not saved." },
];

const ACCESS_INSTRUCTIONS = [
  "One row per user. None = no access, View = see only, View+Add, View+Edit, Full = View + Add + Edit.",
  "A blank cell keeps what is saved now. To take access away write None.",
  "Users and columns that are not in the file are not touched. Admins always have full access and are skipped.",
];

const accessColumn = (target, help) => ({
  key: `access:${target.id}`, header: target.label, width: 17, options: ACCESS_OPTIONS, matches: target.matches, help,
});

// targets: [{ id, label, matches? }]; ctx.access: Map(UserID -> Map(id -> flags))
const buildAccessImporter = ({ help, applyAccess, ...definition }) => ({
  ...definition,
  strictHeaders: true,
  columns: ({ targets }) => [
    ...PERSON_COLUMNS.slice(0, 3),
    ...targets.map((target) => accessColumn(target, help)),
    PERSON_COLUMNS[3],
  ],
  currentRows: ({ users, targets, access }) => users
    .filter((user) => user.IsActive && !isAdminRole(user.RoleName))
    .map((user) => ({
      email: user.Email,
      fullName: user.FullName,
      role: user.RoleName,
      ...Object.fromEntries(targets.map((target) => [`access:${target.id}`, accessLabel(access.get(user.UserID)?.get(target.id))])),
    })),
  plan: (rows, { users, targets, access }) => {
    const errors = [];
    const warnings = [];
    const changes = [];
    const directory = createUserDirectory(users);
    const findDuplicate = createDuplicateCheck();
    rows.forEach(({ row, values }) => {
      const user = directory.findByEmail(values.email);
      if (!user) {
        errors.push({ row, message: values.email ? `No user has the e-mail "${values.email}". Upload the Users file first.` : "Email is required." });
        return;
      }
      const duplicate = findDuplicate(values.email, row);
      if (duplicate) {
        errors.push({ row, message: duplicate });
        return;
      }
      if (isAdminRole(user.RoleName)) {
        warnings.push(`Row ${row}: ${user.FullName || user.Email} is an Admin and already has full access - skipped.`);
        return;
      }
      const next = new Map(access.get(user.UserID) || []);
      const details = [];
      targets.forEach((target) => {
        const written = values[`access:${target.id}`];
        if (!written) return;
        const flags = parseAccess(written);
        if (!flags) {
          errors.push({ row, message: `${target.label}: "${written}" is not valid. Use ${ACCESS_OPTIONS.join(" / ")}.` });
          return;
        }
        const current = accessLabel(next.get(target.id));
        if (current !== accessLabel(flags)) details.push(`${target.label}: ${current} → ${accessLabel(flags)}`);
        next.set(target.id, flags);
      });
      if (details.length) {
        changes.push({ row, item: `${user.FullName} (${user.Email})`, kind: CHANGE_KINDS.UPDATE, details, userId: user.UserID, access: next });
      }
    });
    return { errors, changes, warnings };
  },
  applyEach: (change) => applyAccess(change.userId, [...change.access.entries()]),
});

const toFlags = (row) => ({ canView: Boolean(row.CanView), canAdd: Boolean(row.CanAdd), canEdit: Boolean(row.CanEdit) });

const modulePermissionsImporter = buildAccessImporter({
  sheetName: "Module Permissions",
  fileName: "Module_Permissions",
  title: "Module-wise permissions - bulk upload",
  tableName: "UserModulePermission",
  help: "Access of the user to this module.",
  instructions: ACCESS_INSTRUCTIONS,
  load: async () => {
    const access = new Map();
    (await UserModulePermission.findAll()).forEach((row) => {
      if (!access.has(row.UserID)) access.set(row.UserID, new Map());
      access.get(row.UserID).set(row.ModuleKey, toFlags(row));
    });
    const targets = Object.values(MODULE_KEYS).map((key) => ({
      id: key,
      label: MODULE_LABELS[key],
      matches: (header) => [key, MODULE_LABELS[key]].some((name) => compact(name) === compact(header)),
    }));
    return { users: await loadUsers(), targets, access };
  },
  applyAccess: (userId, entries) =>
    permissionService.setUserModulePermissions(userId, entries.map(([moduleKey, flags]) => ({ moduleKey, ...flags }))),
});

// Columns are matched on the profit center code ("1001" or "1001 - Name"),
// or on the name of a location without a code.
const toLocationTargets = (profitCenters) => {
  const plainLabel = (pc) => (pc.profitCenterCode ? `${pc.profitCenterCode} - ${pc.locationName}` : pc.locationName);
  const isShared = (pc) => profitCenters.filter((other) => sameText(plainLabel(other), plainLabel(pc))).length > 1;
  return profitCenters.map((pc) => {
    const label = isShared(pc) ? `${plainLabel(pc)} (ID ${pc.locationId})` : plainLabel(pc);
    const code = pc.profitCenterCode;
    return {
      id: Number(pc.locationId),
      label,
      matches: (header) => sameText(header, label)
        || Boolean(code && (sameText(header, code) || sameText(cellText(header).split(" - ")[0], code))),
    };
  });
};

const locationAccessImporter = buildAccessImporter({
  sheetName: "Location Access",
  fileName: "Location_Access",
  title: "Location / Profit Center access - bulk upload",
  tableName: "UserLocationPermission",
  help: "Access to the invoices of this profit center. The heading may be only the code, e.g. 1001.",
  instructions: [
    ...ACCESS_INSTRUCTIONS,
    "This decides whose invoices a user sees. An HOD without access to a profit center is skipped as approver for its invoices.",
    "Saving the Approval Matrix or Accounts later adds the access those people need, so it can add to what you set here.",
  ],
  load: async () => {
    const users = await loadUsers();
    const { profitCenters } = await approvalMatrixService.getMatrixConfig();
    const access = new Map();
    for (const user of users) {
      const { locationAccess } = await describeLocationAccess(user.UserID);
      access.set(user.UserID, new Map(locationAccess.map((row) => [Number(row.LocationID), toFlags(row)])));
    }
    return { users, targets: toLocationTargets(profitCenters), access };
  },
  applyAccess: (userId, entries) =>
    permissionService.setUserLocationPermissions(userId, entries.map(([locationId, flags]) => ({ locationId, ...flags }))),
});

module.exports = { usersImporter, modulePermissionsImporter, locationAccessImporter };
