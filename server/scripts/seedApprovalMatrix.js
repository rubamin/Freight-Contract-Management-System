// One-time setup of the Bills Approval Matrix (migration_v20 must have run).
// Safe to re-run: every row is looked up before it is created.
//
//   node scripts/seedApprovalMatrix.js
//
// 1) Hierarchy: Rubamin -> Zinc / Metal (divisions), Corporate and Group
//    Entities (no division), with a Profit Center code on every location.
// 2) Users from the user list (created without e-mail; use "E-mail new
//    password" in User Master to send each one a login).
// 3) Approval Matrix (Division x Section) and Accounts by Profit Center.
// 4) Invoice access for every matrix member (syncMatrixAccess).
// 5) Existing invoices: division / section filled in, and invoices still
//    pending approval restarted on the new matrix.
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env"), quiet: true });
const { QueryTypes } = require("sequelize");
const sequelize = require("../config/database");
const { hashPassword } = require("../helpers/bcrpt");
const { generateTempPassword } = require("../helpers/password");
const approvalMatrixService = require("../services/approvalMatrix.service");
const approvalWorkflowService = require("../services/approvalWorkflow.service");
const { ROUTING_OUTCOMES, APPROVAL_STATUS } = require("../constants/approvalWorkflow");
const { SECTIONS, PROCESSING_MODES } = require("../constants/approvalMatrix");

const COMPANY_NAME = "Rubamin";

// SBU -> Plant -> [ [ProfitCenterCode, LocationName for new locations] ]
// Existing locations are matched by name first (R1H4, N1, N2 keep their names).
const HIERARCHY = [
  { sbu: "Zinc", plants: [
    { plant: "Halol", locations: [["1014", "R1H4"]] },
    { plant: "Nandesari", locations: [["1004", "N1"], ["1005", "N2"]] },
  ] },
  { sbu: "Metal", plants: [
    { plant: "Halol", locations: [["1001", "Metal Halol 1001"], ["1003", "Metal Halol 1003"]] },
  ] },
  { sbu: "Corporate", plants: [
    { plant: "Corporate Office Vadodara", locations: [["1009", "Corporate 1009"], ["1010", "Corporate 1010"], ["1031", "Corporate 1031"]] },
    { plant: "Skywalker & LIB (2nd Floor)", locations: [["1015", "LIB 1015"]] },
  ] },
  { sbu: "Group Entities", plants: [
    { plant: "Group Entities", locations: [["2001", "Entity 2001"], ["3001", "Entity 3001"], ["4001", "Entity 4001"], ["4009", "Entity 4009"], ["5001", "Entity 5001"]] },
  ] },
];

const USERS = [
  ["Abin Babu", "abin.babu@rubamin.com", "User"],
  ["Akhilesh Singh", "akhilesh.singh@rubamin.com", "HOD"],
  ["Alpesh Vankar", "alpesh.vankar@rubamin.com", "User"],
  ["Bela Mehta", "bela.mehta@rubamin.com", "User"],
  ["Bharvi Panchal", "bharvi.panchal@rubamin.com", "User"],
  ["Chirag Patel", "chirag.patel@rubamin.com", "HOD"],
  ["Dharmendra Thakor", "dharmendra.thakor@rubamin.com", "User"],
  ["Jignesh Patel", "jignesh.patel@rubamin.com", "User"],
  ["Manish Rathod", "manish.rathod@rubamin.com", "HOD"],
  ["Paras Solanki", "paras.solanki@rubamin.com", "User"],
  ["Payal Chokshi", "payal.chokshi@rubamin.com", "Admin"],
  ["Preeti Trivedi", "preeti.trivedi@rubamin.com", "User"],
  ["Priyanka Krishnani", "priyanka.krishnani@rubamin.com", "User"],
  ["Suman Dhar", "suman.dhar@rubamin.com", "HOD"],
  ["Vandan Bhangale", "vandan.bhangale@rubamin.com", "User"],
  ["Vikram Kumar", "vikram.kumar@rubamin.com", "User"],
  ["Vrund Patel", "vrund.patel@keplerresources.co.in", "User"],
];

// [division, section, processors, approver 1, approver 2, mode] - by e-mail prefix.
const MATRIX = [
  ["Zinc", SECTIONS.IMPORT_TRANSPORT, ["vikram.kumar", "vrund.patel"], ["akhilesh.singh"], ["suman.dhar"], PROCESSING_MODES.MANUAL],
  ["Zinc", SECTIONS.EXPORT_TRANSPORT, ["paras.solanki", "jignesh.patel", "vikram.kumar"], [], ["suman.dhar"], PROCESSING_MODES.MANUAL],
  ["Zinc", SECTIONS.DOMESTIC_INBOUND, ["preeti.trivedi", "alpesh.vankar"], ["akhilesh.singh"], ["suman.dhar"], PROCESSING_MODES.P2P],
  ["Zinc", SECTIONS.DOMESTIC_OUTBOUND, ["priyanka.krishnani"], ["akhilesh.singh"], ["suman.dhar"], PROCESSING_MODES.MANUAL],
  ["Metal", SECTIONS.IMPORT_TRANSPORT, ["vrund.patel", "vikram.kumar"], ["akhilesh.singh"], ["suman.dhar"], PROCESSING_MODES.MANUAL],
  ["Metal", SECTIONS.EXPORT_TRANSPORT, ["jignesh.patel"], ["manish.rathod"], ["chirag.patel"], PROCESSING_MODES.MANUAL],
  ["Metal", SECTIONS.DOMESTIC_INBOUND, ["alpesh.vankar", "bharvi.panchal"], ["akhilesh.singh"], ["suman.dhar"], PROCESSING_MODES.P2P],
  ["Metal", SECTIONS.DOMESTIC_OUTBOUND, ["dharmendra.thakor"], ["manish.rathod"], ["chirag.patel"], PROCESSING_MODES.MANUAL],
];

const ACCOUNTS = {
  "abin.babu": ["1001", "1015", "1003", "4001", "4009"],
  "bela.mehta": ["1004", "1005", "1031", "1014"],
};

const select = (sql, replacements = {}, transaction) =>
  sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
const insertId = async (sql, replacements, transaction) => {
  const [rows] = await sequelize.query(sql, { replacements, type: QueryTypes.INSERT, transaction });
  return Object.values(rows[0])[0];
};

const log = (...args) => console.log(...args);

const ensureHierarchy = async (transaction) => {
  const [company] = await select("SELECT CompanyID FROM Companies WHERE CompanyName = :name", { name: COMPANY_NAME }, transaction);
  if (!company) throw new Error(`Company "${COMPANY_NAME}" not found.`);
  const locationIdsByCode = new Map();
  const sbuIdsByName = new Map();

  for (const { sbu, plants } of HIERARCHY) {
    let [sbuRow] = await select("SELECT SBUID FROM SBUs WHERE CompanyID = :companyId AND SBUName = :sbu", { companyId: company.CompanyID, sbu }, transaction);
    if (!sbuRow) {
      sbuRow = { SBUID: await insertId("INSERT INTO SBUs (CompanyID, SBUName, IsActive, CreatedAt) OUTPUT INSERTED.SBUID VALUES (:companyId, :sbu, 1, GETDATE())", { companyId: company.CompanyID, sbu }, transaction) };
      log(`+ SBU ${sbu}`);
    }
    sbuIdsByName.set(sbu, sbuRow.SBUID);

    for (const { plant, locations } of plants) {
      let [plantRow] = await select("SELECT PlantHierarchyID FROM PlantsHierarchy WHERE SBUID = :sbuId AND PlantName = :plant", { sbuId: sbuRow.SBUID, plant }, transaction);
      if (!plantRow) {
        plantRow = { PlantHierarchyID: await insertId("INSERT INTO PlantsHierarchy (SBUID, PlantName, IsActive, CreatedAt) OUTPUT INSERTED.PlantHierarchyID VALUES (:sbuId, :plant, 1, GETDATE())", { sbuId: sbuRow.SBUID, plant }, transaction) };
        log(`+ Plant ${sbu} > ${plant}`);
      }

      for (const [code, name] of locations) {
        let [locationRow] = await select("SELECT LocationID FROM PlantLocations WHERE ProfitCenterCode = :code", { code }, transaction);
        if (!locationRow) {
          [locationRow] = await select("SELECT LocationID FROM PlantLocations WHERE PlantHierarchyID = :plantId AND LocationName = :name", { plantId: plantRow.PlantHierarchyID, name }, transaction);
          if (locationRow) {
            await sequelize.query("UPDATE PlantLocations SET ProfitCenterCode = :code WHERE LocationID = :id", { replacements: { code, id: locationRow.LocationID }, transaction });
            log(`~ Location ${name} -> PC ${code}`);
          } else {
            locationRow = { LocationID: await insertId("INSERT INTO PlantLocations (PlantHierarchyID, LocationName, ProfitCenterCode, IsActive, CreatedAt) OUTPUT INSERTED.LocationID VALUES (:plantId, :name, :code, 1, GETDATE())", { plantId: plantRow.PlantHierarchyID, name, code }, transaction) };
            log(`+ Location ${sbu} > ${plant} > ${name} (PC ${code})`);
          }
        }
        locationIdsByCode.set(code, locationRow.LocationID);
      }
    }
  }
  return { locationIdsByCode, sbuIdsByName };
};

const ensureUsers = async (transaction) => {
  const roles = await select("SELECT RoleID, RoleName FROM Roles WHERE IsActive = 1", {}, transaction);
  const roleId = (name) => roles.find((role) => role.RoleName === name)?.RoleID;
  const idsByPrefix = new Map();
  const created = [];

  for (const [fullName, email, roleName] of USERS) {
    let [user] = await select("SELECT UserID FROM Users WHERE LOWER(Email) = LOWER(:email)", { email }, transaction);
    if (!user) {
      if (!roleId(roleName)) throw new Error(`Role "${roleName}" not found.`);
      user = { UserID: await insertId(
        `INSERT INTO Users (FullName, Email, RoleID, PasswordHash, IsActive, MustChangePassword, PasswordChangedAt, CreatedAt)
         OUTPUT INSERTED.UserID VALUES (:fullName, :email, :roleId, :hash, 1, 1, GETDATE(), GETDATE())`,
        { fullName, email, roleId: roleId(roleName), hash: await hashPassword(generateTempPassword()) },
        transaction
      ) };
      created.push(fullName);
    }
    idsByPrefix.set(email.split("@")[0].toLowerCase(), user.UserID);
  }
  log(created.length ? `+ Users created (${created.length}): ${created.join(", ")}` : "Users: all present");
  return idsByPrefix;
};

const ids = (idsByPrefix, prefixes) => prefixes.map((prefix) => {
  const id = idsByPrefix.get(prefix);
  if (!id) throw new Error(`User ${prefix} not found.`);
  return id;
});

const routingOutcome = (verificationStatus) => {
  if (verificationStatus === "PRE_APPROVED") return ROUTING_OUTCOMES.PRE_APPROVED;
  if (verificationStatus === "APPROVED") return ROUTING_OUTCOMES.SYSTEM_APPROVED;
  return ROUTING_OUTCOMES.DISCREPANCY;
};

const run = async () => {
  const { locationIdsByCode, sbuIdsByName, idsByPrefix } = await sequelize.transaction(async (transaction) => {
    const hierarchy = await ensureHierarchy(transaction);
    return { ...hierarchy, idsByPrefix: await ensureUsers(transaction) };
  });

  const [adminUser] = await select("SELECT TOP 1 u.UserID FROM Users u JOIN Roles r ON r.RoleID = u.RoleID WHERE r.RoleName = 'Admin' ORDER BY u.UserID");
  const actorId = adminUser?.UserID || null;

  const matrix = await approvalMatrixService.saveMatrix({
    rows: MATRIX.map(([division, section, processors, approver1, approver2, processingMode]) => ({
      sbuId: sbuIdsByName.get(division),
      section,
      processingMode,
      processorIds: ids(idsByPrefix, processors),
      approver1Ids: ids(idsByPrefix, approver1),
      approver2Ids: ids(idsByPrefix, approver2),
    })),
  }, actorId);
  log(`Approval Matrix: ${matrix.rowCount} rows`);

  const accountsByLocation = new Map();
  Object.entries(ACCOUNTS).forEach(([prefix, codes]) => codes.forEach((code) => {
    const locationId = locationIdsByCode.get(code);
    if (!locationId) throw new Error(`Profit center ${code} not found.`);
    accountsByLocation.set(locationId, [...(accountsByLocation.get(locationId) || []), ...ids(idsByPrefix, [prefix])]);
  }));
  const accounts = await approvalMatrixService.saveProfitCenterAccounts({
    profitCenters: [...accountsByLocation.entries()].map(([locationId, userIds]) => ({ locationId, userIds })),
  }, actorId);
  log(`Accounts: ${accounts.profitCenterCount} profit centers. Invoice access granted to ${accounts.accessUserCount} users.`);
  const missing = [...locationIdsByCode.entries()].filter(([, locationId]) => !accountsByLocation.has(locationId)).map(([code]) => code);
  if (missing.length) log(`! No Accounts user yet for PC: ${missing.join(", ")}`);

  // Existing invoices: fill division / section; restart pending ones.
  const invoices = await select(
    `SELECT h.InvoiceID, h.ApprovalStatus, ver.VerificationStatus FROM InvoiceHeader h
     OUTER APPLY (SELECT TOP 1 VerificationStatus FROM InvoiceVerification iv WHERE iv.InvoiceID = h.InvoiceID ORDER BY iv.VerificationID DESC) ver`
  );
  let restarted = 0;
  for (const invoice of invoices) {
    await sequelize.transaction(async (transaction) => {
      if (invoice.ApprovalStatus === APPROVAL_STATUS.PENDING_APPROVAL) {
        await approvalWorkflowService.restartWorkflow({ invoiceId: invoice.InvoiceID, outcome: routingOutcome(invoice.VerificationStatus), actorUserId: actorId }, transaction);
        restarted += 1;
      } else {
        const [full] = await select("SELECT InvoiceID, LocationID, ContractType, DivisionSBUID, Section FROM InvoiceHeader WHERE InvoiceID = :id", { id: invoice.InvoiceID }, transaction);
        await approvalMatrixService.getInvoiceWorkflow(full, transaction);
      }
    });
  }
  log(`Invoices: ${invoices.length} updated, ${restarted} pending invoices restarted on the new matrix.`);
};

run()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Seed failed:", error.message, error.parent?.message || "", (error.errors || []).map((e) => e.message).join("; "));
    process.exit(1);
  });
