const approvalMatrixService = require("../approvalMatrix.service");
const masterApprovalService = require("../masterApproval.service");
const { SECTIONS, SECTION_LABELS, PROCESSING_MODES } = require("../../constants/approvalMatrix");
const { CHANGE_KINDS } = require("../../constants/setupImport");
const { sameText, compact, parseChoice, YES_NO, createUserDirectory, idsOf, sameIds } = require("./helpers");

const NOBODY = "(nobody)";
const LIST_HELP = "Full name or e-mail. Separate several people with a comma. Blank = nobody.";
const MODES = [
  { label: "Manual", value: PROCESSING_MODES.MANUAL },
  { label: "P2P System", value: PROCESSING_MODES.P2P, aliases: ["P2P"] },
];
const SECTION_CHOICES = Object.values(SECTIONS).map((code) => ({ label: SECTION_LABELS[code], value: code, aliases: [code] }));
const modeLabel = (mode) => MODES.find((item) => item.value === mode)?.label || "";
const yesNo = (value) => (value ? "Yes" : "No");

const describeUsers = (directory, label, before, after) =>
  (sameIds(idsOf(before), idsOf(after)) ? [] : [`${label}: ${directory.formatList(before) || NOBODY} → ${directory.formatList(after) || NOBODY}`]);

// Reads several people columns; every unknown name becomes a row error.
const readPeople = (directory, values, columns, fail) =>
  Object.fromEntries(columns.map(({ key, header }) => {
    const { users, errors } = directory.parseList(values[key]);
    errors.forEach((message) => fail(`${header}: ${message}.`));
    return [key, users];
  }));

// ---------------------------------------------------------------------
//  Approval Matrix (Division x Section)
// ---------------------------------------------------------------------
const MATRIX_PEOPLE = [
  { key: "processors", header: "Bills Parked / Processed By", aliases: ["Processors", "Bills Parked/Processed By"], mustExist: true, width: 40, help: LIST_HELP },
  { key: "approver1", header: "Approver 1", mustExist: true, width: 26, help: LIST_HELP },
  { key: "approver2", header: "Approver 2", mustExist: true, width: 26, help: `${LIST_HELP} At least one of Approver 1 / 2 is needed.` },
];

const approvalMatrixImporter = {
  sheetName: "Approval Matrix",
  fileName: "Approval_Matrix",
  title: "Approval Matrix (Division x Section) - bulk upload",
  tableName: "ApprovalMatrix",
  instructions: [
    "One row per Division and Section. The row in the file replaces the saved row, so write every person of that row.",
    "Division + Section rows that are not in the file are not touched.",
    "Extra-expense bills go Approver 1, then Approver 2, then Accounts. Bills that match the contract go straight to Accounts.",
    "Saving also gives every person in the matrix the invoice access they need (it only adds access, never removes it).",
  ],
  load: async () => {
    const config = await approvalMatrixService.getMatrixConfig();
    return { ...config, directory: createUserDirectory(config.users), userList: config.users };
  },
  columns: ({ sbus }) => [
    { key: "division", header: "Division", required: true, width: 16, options: sbus.map((sbu) => sbu.SBUName), help: "SBU name." },
    { key: "section", header: "Section", required: true, width: 24, options: SECTION_CHOICES.map((item) => item.label), help: "Type of freight." },
    ...MATRIX_PEOPLE,
    { key: "mode", header: "Booked In", aliases: ["Processing Mode"], mustExist: true, width: 16, options: MODES.map((item) => item.label), help: "Where the bill is booked." },
  ],
  currentRows: ({ rows, sbus, directory }) => rows.map((row) => ({
    division: sbus.find((sbu) => Number(sbu.SBUID) === Number(row.sbuId))?.SBUName || "",
    section: SECTION_LABELS[row.section],
    processors: directory.formatList(row.processors),
    approver1: directory.formatList(row.approver1),
    approver2: directory.formatList(row.approver2),
    mode: modeLabel(row.processingMode),
  })).sort((a, b) => a.division.localeCompare(b.division)),
  plan: (rows, { sbus, directory, rows: savedRows }) => {
    const errors = [];
    const changes = [];
    const seen = new Set();
    rows.forEach(({ row, values }) => {
      const before = errors.length;
      const fail = (message) => errors.push({ row, message });
      const matches = sbus.filter((sbu) => sameText(sbu.SBUName, values.division));
      const section = parseChoice(values.section, SECTION_CHOICES);
      const mode = values.mode ? parseChoice(values.mode, MODES) : null;
      if (matches.length !== 1) fail(matches.length ? `Division "${values.division}" exists more than once.` : `Division "${values.division}" is not an SBU in the hierarchy.`);
      if (!section) fail(`Section "${values.section}" is not valid. Use: ${SECTION_CHOICES.map((item) => item.label).join(" / ")}.`);
      if (values.mode && !mode) fail(`Booked In "${values.mode}" is not valid. Use Manual or P2P System.`);
      const people = readPeople(directory, values, MATRIX_PEOPLE, fail);
      if (errors.length > before) return;
      if (!people.approver1.length && !people.approver2.length) return fail("Write at least one approver (Approver 1 or Approver 2).");

      const sbuId = Number(matches[0].SBUID);
      const key = `${sbuId}:${section.value}`;
      if (seen.has(key)) return fail(`${values.division} - ${section.label} is in the file twice.`);
      seen.add(key);

      const saved = savedRows.find((item) => Number(item.sbuId) === sbuId && item.section === section.value);
      const savedMode = saved?.processingMode || null;
      const details = MATRIX_PEOPLE.flatMap((column) => describeUsers(directory, column.header, saved?.[column.key], people[column.key]));
      if (savedMode !== (mode?.value || null)) details.push(`Booked In: ${modeLabel(savedMode) || "-"} → ${mode?.label || "-"}`);
      if (!details.length) return;
      changes.push({
        row, item: `${matches[0].SBUName} - ${section.label}`, kind: saved ? CHANGE_KINDS.UPDATE : CHANGE_KINDS.NEW, details, key,
        data: {
          sbuId, section: section.value, processingMode: mode?.value || null,
          processorIds: idsOf(people.processors), approver1Ids: idsOf(people.approver1), approver2Ids: idsOf(people.approver2),
        },
      });
    });
    return { errors, changes, warnings: [] };
  },
  applyAll: async (changes, { ctx, actor }) => {
    const changedKeys = new Set(changes.map((change) => change.key));
    const kept = ctx.rows.filter((row) => !changedKeys.has(`${Number(row.sbuId)}:${row.section}`)).map((row) => ({
      sbuId: row.sbuId, section: row.section, processingMode: row.processingMode,
      processorIds: idsOf(row.processors), approver1Ids: idsOf(row.approver1), approver2Ids: idsOf(row.approver2),
    }));
    await approvalMatrixService.saveMatrix({ rows: [...kept, ...changes.map((change) => change.data)] }, actor.UserID);
  },
};

// ---------------------------------------------------------------------
//  Accounts by Profit Center
// ---------------------------------------------------------------------
const ACCOUNT_PEOPLE = [{ key: "accounts", header: "Accounts Users", aliases: ["Approver", "Accounts"], mustExist: true, width: 44, help: LIST_HELP }];

const profitCenterAccountsImporter = {
  sheetName: "Accounts by PC",
  fileName: "Accounts_by_Profit_Center",
  title: "Accounts by Profit Center - bulk upload",
  tableName: "ProfitCenterAccounts",
  instructions: [
    "One row per profit center. The people in the row replace the saved Accounts users of that profit center.",
    "Blank Accounts Users = nobody: its invoices are then approved without an Accounts check.",
    "Profit centers that are not in the file are not touched. Saving also gives these people View access to the profit center.",
  ],
  load: async () => {
    const config = await approvalMatrixService.getMatrixConfig();
    const profitCenters = config.profitCenters.filter((pc) => pc.profitCenterCode);
    return { profitCenters, directory: createUserDirectory(config.users), userList: config.users };
  },
  columns: () => [
    { key: "code", header: "Profit Center", aliases: ["PC"], required: true, text: true, width: 16, help: "Profit center code, e.g. 1001." },
    { key: "location", header: "Location", reference: true, width: 28, help: "Only to help you read the sheet." },
    ...ACCOUNT_PEOPLE,
  ],
  currentRows: ({ profitCenters, directory }) => profitCenters.map((pc) => ({
    code: pc.profitCenterCode, location: pc.locationName, accounts: directory.formatList(pc.accounts),
  })),
  plan: (rows, { profitCenters, directory }) => {
    const errors = [];
    const changes = [];
    const seen = new Set();
    rows.forEach(({ row, values }) => {
      const before = errors.length;
      const fail = (message) => errors.push({ row, message });
      const pc = profitCenters.find((item) => sameText(item.profitCenterCode, values.code));
      if (!pc) fail(values.code ? `Profit center "${values.code}" is not in the hierarchy.` : "Profit Center is required on every row (do not merge cells).");
      else if (seen.has(pc.locationId)) fail(`Profit center ${values.code} is in the file twice.`);
      else seen.add(pc.locationId);
      const { accounts } = readPeople(directory, values, ACCOUNT_PEOPLE, fail);
      if (errors.length > before) return;
      const details = describeUsers(directory, "Accounts", pc.accounts, accounts);
      if (!details.length) return;
      changes.push({
        row, item: `${pc.profitCenterCode} - ${pc.locationName}`, kind: CHANGE_KINDS.UPDATE, details,
        data: { locationId: pc.locationId, userIds: idsOf(accounts) },
      });
    });
    return { errors, changes, warnings: [] };
  },
  applyAll: (changes, { actor }) =>
    approvalMatrixService.saveProfitCenterAccounts({ profitCenters: changes.map((change) => change.data) }, actor.UserID),
};

// ---------------------------------------------------------------------
//  Master Approval Workflow
// ---------------------------------------------------------------------
const MASTER_PEOPLE = [
  { key: "addApprovers", header: "Approvers for Add", mustExist: true, width: 38, help: LIST_HELP },
  { key: "editApprovers", header: "Approvers for Edit", mustExist: true, width: 38, help: LIST_HELP },
];
const YES_NO_OPTIONS = YES_NO.map((item) => item.label);

const masterApprovalImporter = {
  sheetName: "Master Approval",
  fileName: "Master_Approval",
  title: "Master Approval Workflow - bulk upload",
  tableName: "MasterApprovalSettings",
  instructions: [
    "One row per master. Yes = a new or changed record waits for approval, No = it is saved directly.",
    "When several approvers are written, any one of them can approve.",
    "The row replaces the saved setting of that master. Masters that are not in the file are not touched.",
    "This only decides who approves. Who may add or edit a master is set in the Module Permissions file.",
  ],
  load: async () => {
    const { modules, users } = await masterApprovalService.getSettingsPage();
    return { modules, directory: createUserDirectory(users), userList: users };
  },
  columns: ({ modules }) => [
    { key: "master", header: "Master", required: true, width: 30, options: modules.map((item) => item.label), help: "Master name." },
    { key: "add", header: "Approval on Add", required: true, width: 16, options: YES_NO_OPTIONS, help: "New records, including bulk upload." },
    { key: "edit", header: "Approval on Edit", required: true, width: 16, options: YES_NO_OPTIONS, help: "Changes to existing records." },
    ...MASTER_PEOPLE,
  ],
  currentRows: ({ modules, directory }) => modules.map((item) => ({
    master: item.label, add: yesNo(item.addEnabled), edit: yesNo(item.editEnabled),
    addApprovers: directory.formatList(item.addApprovers), editApprovers: directory.formatList(item.editApprovers),
  })),
  plan: (rows, { modules, directory }) => {
    const errors = [];
    const changes = [];
    const seen = new Set();
    rows.forEach(({ row, values }) => {
      const before = errors.length;
      const fail = (message) => errors.push({ row, message });
      const master = modules.find((item) => [item.label, item.moduleKey].some((name) => compact(name) === compact(values.master)));
      if (!master) fail(`Master "${values.master}" is not valid.`);
      else if (seen.has(master.moduleKey)) fail(`${master.label} is in the file twice.`);
      else seen.add(master.moduleKey);
      const add = parseChoice(values.add, YES_NO);
      const edit = parseChoice(values.edit, YES_NO);
      if (!add) fail("Approval on Add must be Yes or No.");
      if (!edit) fail("Approval on Edit must be Yes or No.");
      const people = readPeople(directory, values, MASTER_PEOPLE, fail);
      if (add?.value && !people.addApprovers.length && !values.addApprovers) fail("Write at least one approver for Add.");
      if (edit?.value && !people.editApprovers.length && !values.editApprovers) fail("Write at least one approver for Edit.");
      if (errors.length > before) return;

      const details = [];
      if (master.addEnabled !== add.value) details.push(`Approval on Add: ${yesNo(master.addEnabled)} → ${add.label}`);
      if (master.editEnabled !== edit.value) details.push(`Approval on Edit: ${yesNo(master.editEnabled)} → ${edit.label}`);
      MASTER_PEOPLE.forEach((column) => details.push(...describeUsers(directory, column.header, master[column.key], people[column.key])));
      if (!details.length) return;
      const addApproverIds = idsOf(people.addApprovers);
      const editApproverIds = idsOf(people.editApprovers);
      changes.push({
        row, item: master.label, kind: CHANGE_KINDS.UPDATE, details,
        data: {
          moduleKey: master.moduleKey, addEnabled: add.value, editEnabled: edit.value, addApproverIds, editApproverIds,
          sameApprovers: add.value && edit.value && sameIds(addApproverIds, editApproverIds),
        },
      });
    });
    return { errors, changes, warnings: [] };
  },
  applyAll: (changes, { actor }) => masterApprovalService.saveSettings(changes.map((change) => change.data), actor.UserID),
};

module.exports = { approvalMatrixImporter, profitCenterAccountsImporter, masterApprovalImporter };
