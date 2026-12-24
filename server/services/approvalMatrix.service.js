const { QueryTypes } = require("sequelize");
const sequelize = require("../config/database");
const { isAdminRole, isLocationRestrictedRole } = require("../constants/roles");
const { STEP_TYPES, ASSIGN_MODES, ROUTING_OUTCOMES } = require("../constants/approvalWorkflow");
const {
  SECTIONS,
  SECTION_LABELS,
  DEFAULT_SECTION,
  MATRIX_ROLES,
  PROCESSING_MODES,
  MATRIX_STEPS,
} = require("../constants/approvalMatrix");
const { MODULE_KEYS } = require("../constants/modules");

// =====================================================================
//  Approval Matrix (Division x Section) + Accounts by Profit Center.
//
//  - An SBU with at least one ApprovalMatrix row is a "Division".
//  - Invoice section = ContractTypeSections[invoice.ContractType].
//  - Invoice division = SBU of its location when that SBU is a division,
//    else the division the uploader picked (InvoiceHeader.DivisionSBUID).
//  - Steps: 1 Approver 1, 2 Approver 2 (from the matrix row) and
//    3 Accounts (from the invoice's profit center). Discrepancies start at
//    step 1, contract-matched / pre-approved invoices at step 3.
// =====================================================================

const select = (sql, replacements = {}, transaction) =>
  sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });

const execute = (sql, replacements = {}, transaction) =>
  sequelize.query(sql, { replacements, transaction });

const httpError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const uniqueIds = (ids) => [...new Set((ids || []).filter((id) => id != null && id !== "").map(Number))]
  .filter((id) => Number.isInteger(id) && id > 0);

const isSection = (value) => Object.values(SECTIONS).includes(value);

const USER_COLUMNS = "u.UserID, u.FullName, u.Email, u.IsActive, r.RoleName";

const toUser = ({ UserID, FullName, Email, IsActive, RoleName }) => ({
  UserID, FullName, Email, RoleName, IsActive: Boolean(IsActive),
});

// ---------------------------------------------------------------------
//  Lookups
// ---------------------------------------------------------------------

const getDivisionSbuIds = async (transaction) => {
  const rows = await select("SELECT DISTINCT SBUID FROM ApprovalMatrix", {}, transaction);
  return rows.map((row) => Number(row.SBUID));
};

// SBU (division) of each active location, keyed by LocationID.
const getLocationSbus = (transaction) =>
  select(
    `SELECT l.LocationID, l.LocationName, l.ProfitCenterCode, p.PlantHierarchyID, p.PlantName, s.SBUID, s.SBUName
     FROM PlantLocations l
     LEFT JOIN PlantsHierarchy p ON p.PlantHierarchyID = l.PlantHierarchyID
     LEFT JOIN SBUs s ON s.SBUID = p.SBUID
     WHERE l.IsActive = 1`,
    {},
    transaction
  );

const getContractTypeSectionMap = async (transaction) => {
  const rows = await select("SELECT ContractType, SectionCode FROM ContractTypeSections", {}, transaction);
  return new Map(rows.map((row) => [row.ContractType, row.SectionCode]));
};

const getSectionForContractType = async (contractType, transaction) => {
  const map = await getContractTypeSectionMap(transaction);
  return map.get(contractType) || DEFAULT_SECTION;
};

/**
 * The approval division an invoice at `locationId` belongs to: the
 * location's own SBU when it is a division, else `chosenDivisionId` when
 * that is a division, else null.
 */
const resolveDivisionId = async ({ locationId, chosenDivisionId }, transaction) => {
  const divisionIds = await getDivisionSbuIds(transaction);
  if (locationId) {
    const [location] = await select(
      `SELECT p.SBUID FROM PlantLocations l JOIN PlantsHierarchy p ON p.PlantHierarchyID = l.PlantHierarchyID
       WHERE l.LocationID = :locationId`,
      { locationId },
      transaction
    );
    if (location && divisionIds.includes(Number(location.SBUID))) return Number(location.SBUID);
  }
  return divisionIds.includes(Number(chosenDivisionId)) ? Number(chosenDivisionId) : null;
};

// True when invoices of this location need the uploader to pick a division.
const locationNeedsDivisionChoice = async (locationId, transaction) => {
  if (!locationId) return false;
  const divisionIds = await getDivisionSbuIds(transaction);
  if (!divisionIds.length) return false;
  const [location] = await select(
    `SELECT p.SBUID FROM PlantLocations l JOIN PlantsHierarchy p ON p.PlantHierarchyID = l.PlantHierarchyID
     WHERE l.LocationID = :locationId`,
    { locationId },
    transaction
  );
  return !location || !divisionIds.includes(Number(location.SBUID));
};

const getMatrixUsers = async (sbuId, section, transaction) => {
  if (!sbuId || !section) return [];
  return select(
    `SELECT mu.MatrixRole, ${USER_COLUMNS}
     FROM ApprovalMatrix m
     JOIN ApprovalMatrixUsers mu ON mu.MatrixID = m.MatrixID
     JOIN Users u ON u.UserID = mu.UserID
     LEFT JOIN Roles r ON r.RoleID = u.RoleID
     WHERE m.SBUID = :sbuId AND m.SectionCode = :section
     ORDER BY u.FullName`,
    { sbuId, section },
    transaction
  );
};

const getAccountsUsers = async (locationId, transaction) => {
  if (!locationId) return [];
  return select(
    `SELECT ${USER_COLUMNS}
     FROM ProfitCenterAccounts pa
     JOIN Users u ON u.UserID = pa.UserID
     LEFT JOIN Roles r ON r.RoleID = u.RoleID
     WHERE pa.LocationID = :locationId
     ORDER BY u.FullName`,
    { locationId },
    transaction
  );
};

// Users with any access (View / Add / Edit) to the location in User
// Master, directly or through a legacy Plants grant linked to it.
const getUserIdsWithLocationAccess = async (locationId, transaction) => {
  const rows = await select(
    `SELECT DISTINCT ulp.UserID
     FROM UserLocationPermission ulp
     LEFT JOIN Plants p ON p.PlantID = ulp.PlantID
     WHERE (ulp.LocationID = :locationId OR p.LocationID = :locationId)
       AND (ulp.CanView = 1 OR ulp.CanAdd = 1 OR ulp.CanEdit = 1)`,
    { locationId },
    transaction
  );
  return new Set(rows.map((row) => Number(row.UserID)));
};

// HOD / User roles only act on invoices of the locations they have access
// to: one without access to this invoice's location is treated as
// inactive for it, so the invoice is never assigned to (or shown to) them.
const withLocationCheck = async (users, locationId, transaction) => {
  if (!locationId || !users.some((user) => isLocationRestrictedRole(user.RoleName))) return users;
  const allowed = await getUserIdsWithLocationAccess(locationId, transaction);
  return users.map((user) => (isLocationRestrictedRole(user.RoleName) && !allowed.has(Number(user.UserID))
    ? { ...user, IsActive: false }
    : user));
};

// ---------------------------------------------------------------------
//  Runtime: the workflow of one invoice
// ---------------------------------------------------------------------

const buildStep = ({ StepOrder, StepName }, users) => ({
  StepOrder,
  StepName,
  StepType: STEP_TYPES.APPROVAL,
  AssignMode: ASSIGN_MODES.ALL_USERS,
  users: users.map(toUser),
});

const MATRIX_ROUTING = {
  [ROUTING_OUTCOMES.DISCREPANCY]: MATRIX_STEPS.APPROVER_1.StepOrder,
  [ROUTING_OUTCOMES.SYSTEM_APPROVED]: MATRIX_STEPS.ACCOUNTS.StepOrder,
  [ROUTING_OUTCOMES.PRE_APPROVED]: MATRIX_STEPS.ACCOUNTS.StepOrder,
};

/**
 * Steps and routing of one invoice (same shape the approval engine used
 * for per-location workflows). Also stores the resolved division and
 * section on the invoice so lists, reports and access can use them.
 *
 * @param {object} invoice - needs InvoiceID, LocationID, ContractType, DivisionSBUID
 */
const getInvoiceWorkflow = async (invoice, transaction) => {
  const section = await getSectionForContractType(invoice.ContractType, transaction);
  const divisionId = await resolveDivisionId(
    { locationId: invoice.LocationID, chosenDivisionId: invoice.DivisionSBUID },
    transaction
  );

  if (invoice.InvoiceID && (invoice.Section !== section || Number(invoice.DivisionSBUID || 0) !== Number(divisionId || 0))) {
    await execute(
      "UPDATE InvoiceHeader SET Section = :section, DivisionSBUID = :divisionId WHERE InvoiceID = :invoiceId",
      { section, divisionId, invoiceId: invoice.InvoiceID },
      transaction
    );
  }

  const matrixUsers = await withLocationCheck(
    await getMatrixUsers(divisionId, section, transaction),
    invoice.LocationID,
    transaction
  );
  const byRole = (role) => matrixUsers.filter((user) => user.MatrixRole === role);
  const steps = [
    buildStep(MATRIX_STEPS.APPROVER_1, byRole(MATRIX_ROLES.APPROVER_1)),
    buildStep(MATRIX_STEPS.APPROVER_2, byRole(MATRIX_ROLES.APPROVER_2)),
    buildStep(MATRIX_STEPS.ACCOUNTS, await withLocationCheck(
      await getAccountsUsers(invoice.LocationID, transaction),
      invoice.LocationID,
      transaction
    )),
  ];

  return { steps, routing: { ...MATRIX_ROUTING }, divisionId, section };
};

// Users who act in the workflow (approvers and accounts) get My Approvals.
const isMatrixApprover = async (userId) => {
  const [row] = await select(
    `SELECT TOP 1 1 AS Found FROM ApprovalMatrixUsers WHERE UserID = :userId AND MatrixRole IN (:roles)
     UNION ALL SELECT TOP 1 1 FROM ProfitCenterAccounts WHERE UserID = :userId`,
    { userId, roles: [MATRIX_ROLES.APPROVER_1, MATRIX_ROLES.APPROVER_2] }
  );
  return Boolean(row);
};

// Divisions where the user is in any matrix role - they see every invoice
// routed to those divisions.
const getUserDivisionIds = async (userId) => {
  const rows = await select(
    `SELECT DISTINCT m.SBUID FROM ApprovalMatrix m JOIN ApprovalMatrixUsers mu ON mu.MatrixID = m.MatrixID
     WHERE mu.UserID = :userId`,
    { userId }
  );
  return rows.map((row) => Number(row.SBUID));
};

const getUserAccountsLocationIds = async (userId) => {
  const rows = await select("SELECT LocationID FROM ProfitCenterAccounts WHERE UserID = :userId", { userId });
  return rows.map((row) => Number(row.LocationID));
};

// ---------------------------------------------------------------------
//  Configuration page
// ---------------------------------------------------------------------

const getMatrixConfig = async () => {
  const sbus = await select(
    `SELECT s.SBUID, s.SBUName, c.CompanyName FROM SBUs s LEFT JOIN Companies c ON c.CompanyID = s.CompanyID
     WHERE s.IsActive = 1 ORDER BY s.SBUName`
  );
  const matrixRows = await select("SELECT MatrixID, SBUID, SectionCode, ProcessingMode FROM ApprovalMatrix");
  const matrixUsers = await select(
    `SELECT mu.MatrixID, mu.MatrixRole, ${USER_COLUMNS}
     FROM ApprovalMatrixUsers mu JOIN Users u ON u.UserID = mu.UserID LEFT JOIN Roles r ON r.RoleID = u.RoleID
     ORDER BY u.FullName`
  );
  const accounts = await select(
    `SELECT pa.LocationID, ${USER_COLUMNS}
     FROM ProfitCenterAccounts pa JOIN Users u ON u.UserID = pa.UserID LEFT JOIN Roles r ON r.RoleID = u.RoleID
     ORDER BY u.FullName`
  );
  const contractTypeSections = await select("SELECT ContractType, SectionCode FROM ContractTypeSections ORDER BY ContractType");
  const locations = await getLocationSbus();
  const users = await select(
    `SELECT ${USER_COLUMNS} FROM Users u LEFT JOIN Roles r ON r.RoleID = u.RoleID WHERE u.IsActive = 1 ORDER BY u.FullName`
  );

  const usersOf = (matrixId, role) =>
    matrixUsers.filter((user) => user.MatrixID === matrixId && user.MatrixRole === role).map(toUser);

  return {
    sections: Object.values(SECTIONS).map((code) => ({ code, label: SECTION_LABELS[code] })),
    sbus,
    rows: matrixRows.map((row) => ({
      matrixId: row.MatrixID,
      sbuId: row.SBUID,
      section: row.SectionCode,
      processingMode: row.ProcessingMode,
      processors: usersOf(row.MatrixID, MATRIX_ROLES.PROCESSOR),
      approver1: usersOf(row.MatrixID, MATRIX_ROLES.APPROVER_1),
      approver2: usersOf(row.MatrixID, MATRIX_ROLES.APPROVER_2),
    })),
    profitCenters: locations
      .map((location) => ({
        locationId: location.LocationID,
        locationName: location.LocationName,
        profitCenterCode: location.ProfitCenterCode,
        plantName: location.PlantName,
        sbuId: location.SBUID,
        sbuName: location.SBUName,
        accounts: accounts.filter((row) => row.LocationID === location.LocationID).map(toUser),
      }))
      .sort((a, b) => String(a.profitCenterCode || "~").localeCompare(String(b.profitCenterCode || "~"))),
    contractTypeSections: contractTypeSections.map((row) => ({ contractType: row.ContractType, section: row.SectionCode })),
    users: users.map(toUser),
  };
};

const assertActiveUsers = async (userIds, transaction) => {
  const ids = uniqueIds(userIds);
  if (!ids.length) return;
  const found = await select("SELECT UserID FROM Users WHERE UserID IN (:ids) AND IsActive = 1", { ids }, transaction);
  if (found.length !== ids.length) throw httpError("One or more selected users are inactive or do not exist.");
};

const normalizeMatrixRows = (rows) => {
  const seen = new Set();
  return (Array.isArray(rows) ? rows : []).map((row, index) => {
    const label = `Row ${index + 1}`;
    const sbuId = Number(row?.sbuId);
    if (!Number.isInteger(sbuId) || sbuId <= 0) throw httpError(`${label}: choose a division.`);
    if (!isSection(row?.section)) throw httpError(`${label}: choose a section.`);
    const key = `${sbuId}:${row.section}`;
    if (seen.has(key)) throw httpError(`${label}: this division and section is listed twice.`);
    seen.add(key);
    const processingMode = row?.processingMode || null;
    if (processingMode && !Object.values(PROCESSING_MODES).includes(processingMode)) {
      throw httpError(`${label}: invalid processing mode.`);
    }
    const normalized = {
      sbuId,
      section: row.section,
      processingMode,
      [MATRIX_ROLES.PROCESSOR]: uniqueIds(row?.processorIds),
      [MATRIX_ROLES.APPROVER_1]: uniqueIds(row?.approver1Ids),
      [MATRIX_ROLES.APPROVER_2]: uniqueIds(row?.approver2Ids),
    };
    if (!normalized[MATRIX_ROLES.APPROVER_1].length && !normalized[MATRIX_ROLES.APPROVER_2].length) {
      throw httpError(`${label}: assign at least one approver (Approver 1 or Approver 2).`);
    }
    return normalized;
  });
};

/**
 * Replaces the whole matrix with `rows`:
 * [{ sbuId, section, processingMode, processorIds, approver1Ids, approver2Ids }]
 * then grants the matching invoice access (see syncMatrixAccess).
 */
const saveMatrix = async ({ rows }, actorUserId) => {
  const normalized = normalizeMatrixRows(rows);
  return sequelize.transaction(async (transaction) => {
    await assertActiveUsers(
      normalized.flatMap((row) => Object.values(MATRIX_ROLES).flatMap((role) => row[role])),
      transaction
    );
    await execute("DELETE FROM ApprovalMatrix", {}, transaction);
    for (const row of normalized) {
      const [inserted] = await sequelize.query(
        `INSERT INTO ApprovalMatrix (SBUID, SectionCode, ProcessingMode, UpdatedAt, UpdatedBy)
         OUTPUT INSERTED.MatrixID VALUES (:sbuId, :section, :processingMode, GETDATE(), :actorUserId)`,
        { replacements: { ...row, actorUserId }, type: QueryTypes.INSERT, transaction }
      );
      const matrixId = inserted[0].MatrixID;
      for (const role of Object.values(MATRIX_ROLES)) {
        for (const userId of row[role]) {
          await execute(
            "INSERT INTO ApprovalMatrixUsers (MatrixID, MatrixRole, UserID) VALUES (:matrixId, :role, :userId)",
            { matrixId, role, userId },
            transaction
          );
        }
      }
    }
    const granted = await syncMatrixAccess(transaction);
    return { rowCount: normalized.length, ...granted };
  });
};

// [{ locationId, userIds }] - replaces the Accounts users of each listed PC.
const saveProfitCenterAccounts = async ({ profitCenters }, actorUserId) => {
  const entries = (Array.isArray(profitCenters) ? profitCenters : []).map((entry) => ({
    locationId: Number(entry?.locationId),
    userIds: uniqueIds(entry?.userIds),
  }));
  if (entries.some((entry) => !Number.isInteger(entry.locationId) || entry.locationId <= 0)) {
    throw httpError("Invalid profit center.");
  }
  return sequelize.transaction(async (transaction) => {
    await assertActiveUsers(entries.flatMap((entry) => entry.userIds), transaction);
    for (const { locationId, userIds } of entries) {
      await execute("DELETE FROM ProfitCenterAccounts WHERE LocationID = :locationId", { locationId }, transaction);
      for (const userId of userIds) {
        await execute(
          `INSERT INTO ProfitCenterAccounts (LocationID, UserID, UpdatedAt, UpdatedBy)
           VALUES (:locationId, :userId, GETDATE(), :actorUserId)`,
          { locationId, userId, actorUserId },
          transaction
        );
      }
    }
    const granted = await syncMatrixAccess(transaction);
    return { profitCenterCount: entries.length, ...granted };
  });
};

// [{ contractType, section }]
const saveContractTypeSections = async ({ mappings }, actorUserId) => {
  const entries = (Array.isArray(mappings) ? mappings : []).map((entry) => ({
    contractType: String(entry?.contractType || "").trim(),
    section: entry?.section,
  }));
  entries.forEach((entry) => {
    if (!entry.contractType) throw httpError("Contract type is required.");
    if (!isSection(entry.section)) throw httpError(`${entry.contractType}: choose a section.`);
  });
  return sequelize.transaction(async (transaction) => {
    for (const { contractType, section } of entries) {
      await execute(
        `MERGE ContractTypeSections AS target
         USING (SELECT :contractType AS ContractType) AS source ON target.ContractType = source.ContractType
         WHEN MATCHED THEN UPDATE SET SectionCode = :section, UpdatedAt = GETDATE(), UpdatedBy = :actorUserId
         WHEN NOT MATCHED THEN INSERT (ContractType, SectionCode, UpdatedBy) VALUES (:contractType, :section, :actorUserId);`,
        { contractType, section, actorUserId },
        transaction
      );
    }
    return { mappingCount: entries.length };
  });
};

// ---------------------------------------------------------------------
//  Access granted by the matrix (additive - never removes a grant)
// ---------------------------------------------------------------------

const mergeGrant = (grants, userId, locationId, flags) => {
  const key = `${userId}:${locationId}`;
  const current = grants.get(key) || { userId, locationId, view: false, add: false, edit: false };
  grants.set(key, {
    ...current,
    view: current.view || flags.view,
    add: current.add || flags.add,
    edit: current.edit || flags.edit,
  });
};

/**
 * Gives every matrix member the invoice access their job needs, so the
 * admin never has to tick locations by hand:
 *   - Processors: View / Add / Edit on every PC of their division, and on
 *     every PC outside any division (Corporate, Group Entities).
 *   - Approver 1 / 2: View on the same PCs.
 *   - Accounts: View on their own PCs.
 * Plus the Invoices module (Processors V/A/E, others View). Grants are only
 * ever added; removing someone from the matrix keeps their access until
 * the admin changes it in User Master.
 */
const syncMatrixAccess = async (transaction) => {
  const divisionIds = await getDivisionSbuIds(transaction);
  const locations = await getLocationSbus(transaction);
  const sharedLocationIds = locations
    .filter((location) => !divisionIds.includes(Number(location.SBUID)))
    .map((location) => Number(location.LocationID));
  const locationIdsOfDivision = (sbuId) => locations
    .filter((location) => Number(location.SBUID) === Number(sbuId))
    .map((location) => Number(location.LocationID));

  const members = await select(
    `SELECT mu.UserID, mu.MatrixRole, m.SBUID, r.RoleName
     FROM ApprovalMatrixUsers mu JOIN ApprovalMatrix m ON m.MatrixID = mu.MatrixID
     JOIN Users u ON u.UserID = mu.UserID LEFT JOIN Roles r ON r.RoleID = u.RoleID`,
    {},
    transaction
  );
  const accounts = await select(
    `SELECT pa.UserID, pa.LocationID, r.RoleName
     FROM ProfitCenterAccounts pa JOIN Users u ON u.UserID = pa.UserID LEFT JOIN Roles r ON r.RoleID = u.RoleID`,
    {},
    transaction
  );

  const grants = new Map();
  const moduleGrants = new Map();
  const grantModule = (userId, flags) => {
    const current = moduleGrants.get(userId) || { view: false, add: false, edit: false };
    moduleGrants.set(userId, { view: current.view || flags.view, add: current.add || flags.add, edit: current.edit || flags.edit });
  };

  members.filter((member) => !isAdminRole(member.RoleName)).forEach((member) => {
    const isProcessor = member.MatrixRole === MATRIX_ROLES.PROCESSOR;
    const flags = { view: true, add: isProcessor, edit: isProcessor };
    [...locationIdsOfDivision(member.SBUID), ...sharedLocationIds]
      .forEach((locationId) => mergeGrant(grants, member.UserID, locationId, flags));
    grantModule(member.UserID, flags);
  });
  accounts.filter((row) => !isAdminRole(row.RoleName)).forEach((row) => {
    mergeGrant(grants, row.UserID, row.LocationID, { view: true, add: false, edit: false });
    grantModule(row.UserID, { view: true, add: false, edit: false });
  });

  for (const grant of grants.values()) {
    await execute(
      `MERGE UserLocationPermission AS target
       USING (SELECT :userId AS UserID, :locationId AS LocationID) AS source
         ON target.UserID = source.UserID AND target.LocationID = source.LocationID AND target.PlantID IS NULL
       WHEN MATCHED THEN UPDATE SET
         CanView = CASE WHEN :view = 1 THEN 1 ELSE target.CanView END,
         CanAdd = CASE WHEN :add = 1 THEN 1 ELSE target.CanAdd END,
         CanEdit = CASE WHEN :edit = 1 THEN 1 ELSE target.CanEdit END,
         UpdatedAt = GETDATE()
       WHEN NOT MATCHED THEN INSERT (UserID, LocationID, CanView, CanAdd, CanEdit, UpdatedAt)
         VALUES (:userId, :locationId, :view, :add, :edit, GETDATE());`,
      { userId: grant.userId, locationId: grant.locationId, view: grant.view ? 1 : 0, add: grant.add ? 1 : 0, edit: grant.edit ? 1 : 0 },
      transaction
    );
  }

  for (const [userId, flags] of moduleGrants.entries()) {
    await execute(
      `MERGE UserModulePermission AS target
       USING (SELECT :userId AS UserID, :moduleKey AS ModuleKey) AS source
         ON target.UserID = source.UserID AND target.ModuleKey = source.ModuleKey
       WHEN MATCHED THEN UPDATE SET
         CanView = CASE WHEN :view = 1 THEN 1 ELSE target.CanView END,
         CanAdd = CASE WHEN :add = 1 THEN 1 ELSE target.CanAdd END,
         CanEdit = CASE WHEN :edit = 1 THEN 1 ELSE target.CanEdit END
       WHEN NOT MATCHED THEN INSERT (UserID, ModuleKey, CanView, CanAdd, CanEdit)
         VALUES (:userId, :moduleKey, :view, :add, :edit);`,
      { userId, moduleKey: MODULE_KEYS.INVOICES, view: flags.view ? 1 : 0, add: flags.add ? 1 : 0, edit: flags.edit ? 1 : 0 },
      transaction
    );
  }

  return { accessUserCount: new Set([...grants.values()].map((grant) => grant.userId)).size };
};

// Matrix roles of one user, for the User Master view.
const getUserMatrixRoles = async (userId) => {
  const matrix = await select(
    `SELECT mu.MatrixRole, m.SectionCode, s.SBUName
     FROM ApprovalMatrixUsers mu JOIN ApprovalMatrix m ON m.MatrixID = mu.MatrixID JOIN SBUs s ON s.SBUID = m.SBUID
     WHERE mu.UserID = :userId ORDER BY s.SBUName, m.SectionCode`,
    { userId }
  );
  const accounts = await select(
    `SELECT l.LocationName, l.ProfitCenterCode FROM ProfitCenterAccounts pa JOIN PlantLocations l ON l.LocationID = pa.LocationID
     WHERE pa.UserID = :userId ORDER BY l.ProfitCenterCode`,
    { userId }
  );
  return {
    matrix: matrix.map((row) => ({ role: row.MatrixRole, section: row.SectionCode, sectionLabel: SECTION_LABELS[row.SectionCode], division: row.SBUName })),
    accounts: accounts.map((row) => ({ locationName: row.LocationName, profitCenterCode: row.ProfitCenterCode })),
  };
};

module.exports = {
  getDivisionSbuIds,
  resolveDivisionId,
  locationNeedsDivisionChoice,
  getSectionForContractType,
  getInvoiceWorkflow,
  isMatrixApprover,
  getUserDivisionIds,
  getUserAccountsLocationIds,
  getMatrixConfig,
  saveMatrix,
  saveProfitCenterAccounts,
  saveContractTypeSections,
  syncMatrixAccess,
  getUserMatrixRoles,
};
