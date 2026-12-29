const { QueryTypes } = require("sequelize");
const sequelize = require("../../config/database");
const { CHANGE_KINDS } = require("../../constants/setupImport");
const { sameText } = require("./helpers");

const PROFIT_CENTER_PATTERN = /^[A-Za-z0-9-]{1,20}$/;
// Levels above a location: table, id / name / parent columns.
const LEVELS = [
  { key: "company", list: "companies", label: "Company", table: "Companies", id: "CompanyID", name: "CompanyName" },
  { key: "sbu", list: "sbus", label: "SBU", table: "SBUs", id: "SBUID", name: "SBUName", parent: "CompanyID" },
  { key: "plant", list: "plants", label: "Plant", table: "PlantsHierarchy", id: "PlantHierarchyID", name: "PlantName", parent: "SBUID" },
];

const select = (sql, replacements = {}, transaction) =>
  sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });

const insertRow = async ({ table, id, name, parent }, parentId, value, transaction) => {
  const [row] = await select(
    `INSERT INTO ${table} (${parent ? `${parent}, ` : ""}${name}, IsActive, CreatedAt) OUTPUT INSERTED.${id} AS NewID
     VALUES (${parent ? ":parentId, " : ""}:value, 1, GETDATE())`,
    { parentId, value },
    transaction
  );
  return row.NewID;
};

// Walks Company > SBU > Plant by name; stops at the first level that is new.
const findPath = (ctx, values) => {
  let parentId = null;
  for (const [index, level] of LEVELS.entries()) {
    const found = ctx[level.list].find((item) =>
      sameText(item[level.name], values[level.key]) && (!level.parent || Number(item[level.parent]) === Number(parentId)));
    if (!found) return { plantId: null, newLevels: LEVELS.slice(index) };
    parentId = found[level.id];
  }
  return { plantId: parentId, newLevels: [] };
};

const hierarchyImporter = {
  sheetName: "Hierarchy",
  fileName: "Hierarchy_Profit_Centers",
  title: "Hierarchy & Profit Centers - bulk upload",
  tableName: "PlantLocations",
  instructions: [
    "One row per location / profit center, with its Company, SBU and Plant. Names that do not exist yet are added.",
    "Check the spelling: a differently written Company, SBU or Plant name is added as a new one.",
    "An existing Profit Center code with another Location name renames that location. Nothing is ever deleted or moved.",
    "Fill Company, SBU and Plant on every row - do not merge cells.",
  ],
  load: async () => {
    const [companies, sbus, plants, allLocations] = await Promise.all([
      ...LEVELS.map((level) => select(`SELECT * FROM ${level.table} WHERE IsActive = 1`)),
      select("SELECT LocationID, PlantHierarchyID, LocationName, ProfitCenterCode, IsActive FROM PlantLocations"),
    ]);
    return { companies, sbus, plants, allLocations, locations: allLocations.filter((location) => location.IsActive) };
  },
  columns: () => [
    { key: "company", header: "Company", required: true, width: 22, help: "Company name." },
    { key: "sbu", header: "SBU", aliases: ["Division"], required: true, width: 22, help: "SBU / Division, e.g. Zinc or Metal." },
    { key: "plant", header: "Plant", required: true, width: 30, help: "Plant name." },
    { key: "code", header: "Profit Center", aliases: ["PC"], text: true, width: 16, help: "Profit center code, e.g. 1001. Must be unique." },
    { key: "location", header: "Location", required: true, width: 30, help: "Location name shown on Add Invoice." },
  ],
  currentRows: ({ companies, sbus, plants, locations }) => locations.flatMap((location) => {
    const plant = plants.find((item) => Number(item.PlantHierarchyID) === Number(location.PlantHierarchyID));
    const sbu = plant && sbus.find((item) => Number(item.SBUID) === Number(plant.SBUID));
    const company = sbu && companies.find((item) => Number(item.CompanyID) === Number(sbu.CompanyID));
    if (!company) return [];
    return [{ company: company.CompanyName, sbu: sbu.SBUName, plant: plant.PlantName, code: location.ProfitCenterCode || "", location: location.LocationName }];
  }),
  plan: (rows, ctx) => {
    const errors = [];
    const changes = [];
    const seenCodes = new Set();
    const seenNew = new Set();
    rows.forEach(({ row, values }) => {
      const fail = (message) => errors.push({ row, message });
      const missing = [...LEVELS, { key: "location", label: "Location" }].filter((level) => !values[level.key]);
      if (missing.length) return fail(`${missing.map((level) => level.label).join(", ")} is required.`);
      const code = values.code || null;
      if (code && !PROFIT_CENTER_PATTERN.test(code)) return fail(`Profit center "${code}" can contain only letters, digits and "-" (max 20).`);
      if (code && seenCodes.has(code.toLowerCase())) return fail(`Profit center ${code} is in the file twice.`);
      if (code) seenCodes.add(code.toLowerCase());

      const { plantId, newLevels } = findPath(ctx, values);
      const item = `${values.company} › ${values.sbu} › ${values.plant} › ${code ? `${code} ` : ""}${values.location}`;
      const owner = code && ctx.allLocations.find((location) => sameText(location.ProfitCenterCode, code));
      if (owner) {
        if (!owner.IsActive) return fail(`Profit center ${code} belongs to the inactive location "${owner.LocationName}".`);
        if (Number(owner.PlantHierarchyID) !== Number(plantId)) return fail(`Profit center ${code} already exists under another plant (location "${owner.LocationName}"). It is not moved by bulk upload.`);
        if (owner.LocationName === values.location) return undefined;
        return changes.push({ row, item, kind: CHANGE_KINDS.UPDATE, details: [`Location: ${owner.LocationName} → ${values.location}`], locationId: owner.LocationID, values });
      }

      const sameName = plantId
        ? ctx.locations.filter((location) => Number(location.PlantHierarchyID) === Number(plantId) && sameText(location.LocationName, values.location))
        : [];
      if (sameName.length && !code) return undefined;
      const withoutCode = sameName.filter((location) => !location.ProfitCenterCode);
      if (withoutCode.length === 1) {
        return changes.push({ row, item, kind: CHANGE_KINDS.UPDATE, details: [`Profit center: - → ${code}`], locationId: withoutCode[0].LocationID, values });
      }
      if (sameName.length) return fail(`Location "${values.location}" already exists in this plant with another profit center. Change its code on the Hierarchy page.`);

      const newKey = [values.company, values.sbu, values.plant, values.location].join("|").toLowerCase();
      if (seenNew.has(newKey)) return fail(`Location "${values.location}" is in the file twice for this plant.`);
      seenNew.add(newKey);
      return changes.push({
        row, item, kind: CHANGE_KINDS.NEW, values,
        details: [...newLevels.map((level) => `New ${level.label}: ${values[level.key]}`), `New location: ${values.location}`],
      });
    });
    return { errors, changes, warnings: [] };
  },
  applyAll: (changes) => sequelize.transaction(async (transaction) => {
    // IDs created by an earlier row are reused by the later rows.
    const ids = new Map();
    const ensureLevel = async (level, parentId, value) => {
      const key = `${level.key}:${parentId}:${value.toLowerCase()}`;
      if (!ids.has(key)) {
        const [found] = await select(
          `SELECT ${level.id} AS ID FROM ${level.table} WHERE IsActive = 1 AND ${level.name} = :value ${level.parent ? `AND ${level.parent} = :parentId` : ""}`,
          { value, parentId },
          transaction
        );
        ids.set(key, found?.ID || await insertRow(level, parentId, value, transaction));
      }
      return ids.get(key);
    };

    for (const { kind, values, locationId } of changes) {
      const replacements = { name: values.location, code: values.code || null, locationId };
      if (kind === CHANGE_KINDS.UPDATE) {
        await sequelize.query("UPDATE PlantLocations SET LocationName = :name, ProfitCenterCode = :code WHERE LocationID = :locationId", { replacements, transaction });
        continue;
      }
      let parentId = null;
      for (const level of LEVELS) parentId = await ensureLevel(level, parentId, values[level.key]);
      await sequelize.query(
        "INSERT INTO PlantLocations (PlantHierarchyID, LocationName, ProfitCenterCode, IsActive, CreatedAt) VALUES (:plantId, :name, :code, 1, GETDATE())",
        { replacements: { ...replacements, plantId: parentId }, transaction }
      );
    }
  }),
};

module.exports = { hierarchyImporter };
