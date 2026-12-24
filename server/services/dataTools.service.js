// ==========================================================
// Admin > Data Tools: per module (Invoices, Contracts, Vendors, Users ...)
// copy the data to a backup, clear it ("move to backup & clear" /
// "delete all"), empty one table, restore it from the backup, and
// optionally start the IDs from 1 again. Meant for testing / data checks.
//
// Safety rules:
//   * Users with the Admin role are never deleted (Users module filter).
//   * Everything for one action runs in ONE transaction: it either fully
//     happens or nothing changes.
//   * The delete order comes from the database's own foreign keys
//     (sys.foreign_keys), so child rows always go first.
//   * Rows in OTHER modules that point at the data being cleared:
//       optional link (NULL allowed) -> the link is cleared (row kept);
//       required link with rows      -> nothing is deleted and the
//                                       message says which module to
//                                       clear first.
//   * Backup = a copy of every table of the module into zz_bak_<table>
//     (same database), one backup per module; taking a new backup replaces
//     the old one. Restore replaces the module's current data with it.
//   * Uploaded files on disk are never touched.
// ==========================================================
const { QueryTypes } = require("sequelize");
const { sequelize } = require("../models");
const { DATA_TOOLS_MODULES } = require("../constants/dataTools");

const BACKUP_PREFIX = "zz_bak_";
const BACKUP_INFO_TABLE = "zz_bak_info";

/** Problems the Admin must fix first (HTTP 409 / 404). */
class DataToolError extends Error {
  constructor(message, statusCode = 409) {
    super(message);
    this.statusCode = statusCode;
  }
}

const q = (name) => `[${String(name).replace(/]/g, "]]")}]`;
const lit = (value) => `'${String(value).replace(/'/g, "''")}'`;

const select = (sql, transaction, replacements) =>
  sequelize.query(sql, { type: QueryTypes.SELECT, transaction, replacements });

const exec = (sql, transaction, replacements) => sequelize.query(sql, { transaction, replacements });

/** Runs a statement and returns how many rows it changed. */
const execCount = async (statement, transaction) => {
  const [row] = await select(`DECLARE @n INT; ${statement}; SET @n = @@ROWCOUNT; SELECT @n AS n;`, transaction);
  return Number(row?.n || 0);
};

// ---------------------------------------------------------------- metadata

async function loadMeta(transaction) {
  const [tables, fks, pks, idents, cols] = await Promise.all([
    select("SELECT name FROM sys.tables WHERE is_ms_shipped = 0", transaction),
    select(
      `SELECT DISTINCT tp.name AS child_table, cp.name AS child_column, cp.is_nullable,
              tr.name AS parent_table, cr.name AS parent_column
         FROM sys.foreign_keys fk
         JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
         JOIN sys.tables tp ON tp.object_id = fkc.parent_object_id
         JOIN sys.columns cp ON cp.object_id = fkc.parent_object_id AND cp.column_id = fkc.parent_column_id
         JOIN sys.tables tr ON tr.object_id = fkc.referenced_object_id
         JOIN sys.columns cr ON cr.object_id = fkc.referenced_object_id AND cr.column_id = fkc.referenced_column_id
        WHERE fk.is_disabled = 0`,
      transaction
    ),
    select(
      `SELECT t.name AS table_name, c.name AS column_name
         FROM sys.indexes i
         JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
         JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
         JOIN sys.tables t ON t.object_id = i.object_id
        WHERE i.is_primary_key = 1`,
      transaction
    ),
    select(
      `SELECT t.name AS table_name, ic.name AS column_name, CONVERT(BIGINT, ic.last_value) AS last_value
         FROM sys.identity_columns ic JOIN sys.tables t ON t.object_id = ic.object_id`,
      transaction
    ),
    select(
      `SELECT t.name AS table_name, c.name AS column_name, c.is_computed, ty.name AS type_name
         FROM sys.columns c
         JOIN sys.tables t ON t.object_id = c.object_id
         JOIN sys.types ty ON ty.user_type_id = c.user_type_id
        ORDER BY t.name, c.column_id`,
      transaction
    ),
  ]);
  const existing = new Set(tables.map((r) => r.name));
  const pkOf = {};
  pks.forEach((r) => { (pkOf[r.table_name] = pkOf[r.table_name] || []).push(r.column_name); });
  const identityOf = {};
  idents.forEach((r) => {
    identityOf[r.table_name] = { column: r.column_name, lastValue: r.last_value === null ? null : Number(r.last_value) };
  });
  const columnsOf = {};
  cols.forEach((r) => {
    if (r.is_computed || r.type_name === "timestamp") return;
    (columnsOf[r.table_name] = columnsOf[r.table_name] || []).push(r.column_name);
  });
  return {
    existing,
    fks: fks.map((fk) => ({ ...fk, is_nullable: Boolean(fk.is_nullable) })),
    pkOf,
    identityOf,
    columnsOf,
  };
}

/** The module's tables that exist in this database. */
const presentTables = (mod, meta) => mod.tables.filter((t) => meta.existing.has(t));

/** Tables in delete order (children first). Self references are ignored for ordering. */
function deleteOrder(tables, meta) {
  const remaining = new Set(tables);
  const order = [];
  while (remaining.size > 0) {
    // A table can go when no other remaining table references it.
    const ready = [...remaining].filter((t) => !meta.fks.some((fk) => fk.parent_table === t
      && fk.child_table !== t && remaining.has(fk.child_table)));
    if (ready.length === 0) { order.push(...remaining); break; } // cycle: let the DB decide
    ready.forEach((t) => { order.push(t); remaining.delete(t); });
  }
  return order;
}

/**
 * Which rows of `table` a clear deletes:
 *   { all: true } every row / { where: sql } only these rows / { none: true } none.
 * Only filtered modules (Users: Admins stay) delete part of a table. Their
 * child tables lose the rows that MUST point at a deleted row; a child table
 * with only optional links keeps its rows (the links are cleared instead).
 */
function deleteSpec(mod, table, meta) {
  if (!mod.filters) return { all: true };
  if (mod.filters[table]) return { where: mod.filters[table] };
  const links = meta.fks.filter((fk) => fk.child_table === table && fk.parent_table !== table && mod.filters[fk.parent_table]);
  if (links.length === 0) return { all: true };
  const required = links.filter((fk) => !fk.is_nullable);
  if (required.length === 0) return { none: true };
  return {
    where: required
      .map((fk) => `${q(fk.child_column)} IN (SELECT ${q(fk.parent_column)} FROM ${q(fk.parent_table)} WHERE ${mod.filters[fk.parent_table]})`)
      .join(" OR "),
  };
}

/** Sub-select of `column` for the rows of `table` a clear deletes (null = none). */
function goingRowsSql(mod, table, meta, column) {
  const spec = deleteSpec(mod, table, meta);
  if (spec.none) return null;
  return `SELECT ${q(column)} FROM ${q(table)}${spec.where ? ` WHERE ${spec.where}` : ""}`;
}

/** `table` plus the module's tables whose rows MUST point at it (followed down), in module order. */
function withDependents(table, tables, meta) {
  const set = new Set([table]);
  let grew = true;
  while (grew) {
    grew = false;
    meta.fks.forEach((fk) => {
      if (set.has(fk.parent_table) && !fk.is_nullable && tables.includes(fk.child_table) && !set.has(fk.child_table)) {
        set.add(fk.child_table);
        grew = true;
      }
    });
  }
  return tables.filter((t) => set.has(t));
}

/** The module cut down to some of its tables (its filters only where they apply). */
function subModule(mod, tables) {
  const filters = mod.filters
    ? Object.fromEntries(Object.entries(mod.filters).filter(([t]) => tables.includes(t)))
    : {};
  return { ...mod, tables, filters: Object.keys(filters).length ? filters : undefined };
}

async function rowCounts(tables, transaction) {
  const counts = {};
  for (const t of tables) {
    const [row] = await select(`SELECT COUNT(*) AS n FROM ${q(t)}`, transaction);
    counts[t] = Number(row.n);
  }
  return counts;
}

const total = (counts) => Object.values(counts || {}).reduce((a, b) => a + b, 0);

/** Next ID starts at 1 (or after the rows that stay, e.g. Admin users). */
async function resetIdentities(transaction, tables, meta) {
  const reset = [];
  for (const t of tables) {
    const ident = meta.identityOf[t];
    if (!ident) continue;
    const [row] = await select(`SELECT ISNULL(MAX(${q(ident.column)}), 0) AS m FROM ${q(t)}`, transaction);
    const max = Number(row.m);
    // A table that never had a row already starts at its seed (1).
    if (ident.lastValue === null && max === 0) continue;
    await exec(`DBCC CHECKIDENT (${lit(t)}, RESEED, ${max}) WITH NO_INFOMSGS`, transaction);
    reset.push({ table: t, nextId: max + 1 });
  }
  return reset;
}

// ---------------------------------------------------------------- backup

async function ensureBackupInfo(transaction) {
  await exec(
    `IF OBJECT_ID(${lit(BACKUP_INFO_TABLE)}, 'U') IS NULL
       CREATE TABLE ${q(BACKUP_INFO_TABLE)} (
         module_key VARCHAR(40) NOT NULL,
         table_name VARCHAR(128) NOT NULL,
         row_count INT NOT NULL,
         created_at DATETIME NOT NULL DEFAULT GETDATE(),
         created_by INT NULL,
         CONSTRAINT PK_zz_bak_info PRIMARY KEY (module_key, table_name)
       );`,
    transaction
  );
}

async function readBackupInfo() {
  try {
    return await select(
      `SELECT b.module_key, b.table_name, b.row_count,
              CONVERT(VARCHAR(19), b.created_at, 120) AS created_at, u.[FullName] AS created_by_name
         FROM ${q(BACKUP_INFO_TABLE)} b LEFT JOIN [Users] u ON u.[UserID] = b.created_by`
    );
  } catch {
    return []; // no backup taken yet
  }
}

// ---------------------------------------------------------------- factory

/**
 * Builds the Data Tools API over a module list. The app uses the default
 * instance (DATA_TOOLS_MODULES); tests can point one at scratch tables.
 */
function createDataTools(modules) {
  const MODULE_BY_KEY = new Map(modules.map((m) => [m.key, m]));
  const moduleOfTable = (table) => modules.find((m) => m.tables.includes(table)) || null;

  function requireModule(key, { writable = true } = {}) {
    const mod = MODULE_BY_KEY.get(key);
    if (!mod) throw new DataToolError("Unknown module.", 404);
    if (writable && mod.readOnly) throw new DataToolError(`${mod.name}: this is reference data the app needs; it cannot be changed here.`, 400);
    return mod;
  }

  /**
   * Plans the links into rows that will be deleted:
   *   setNull  - optional links -> UPDATE ... SET col = NULL
   *   blockers - required links from other modules with rows -> stop
   */
  async function planReferences(transaction, mod, tables, meta) {
    const tableSet = new Set(tables);
    const setNull = [];
    const blockers = [];
    for (const fk of meta.fks) {
      if (!tableSet.has(fk.parent_table)) continue;
      const going = goingRowsSql(mod, fk.parent_table, meta, fk.parent_column);
      if (!going) continue;
      const childInModule = tableSet.has(fk.child_table);
      const selfRef = fk.child_table === fk.parent_table;
      const childSpec = childInModule ? deleteSpec(mod, fk.child_table, meta) : null;
      // The referencing rows are deleted too: the delete order takes care of it.
      if (childInModule && childSpec.all) continue;
      if (selfRef && !mod.filters) continue;
      if (childInModule && !selfRef && !fk.is_nullable) continue; // deleted by deleteSpec
      const where = `${q(fk.child_column)} IN (${going})`;
      if (fk.is_nullable) {
        setNull.push({ table: fk.child_table, column: fk.child_column, where });
      } else if (!childInModule || selfRef) {
        const [row] = await select(`SELECT COUNT(*) AS n FROM ${q(fk.child_table)} WHERE ${where}`, transaction);
        const count = Number(row.n);
        if (count > 0) {
          const other = moduleOfTable(fk.child_table);
          blockers.push({ table: fk.child_table, rows: count, module: other ? other.name : fk.child_table });
        }
      }
    }
    return { setNull, blockers };
  }

  async function clearInTx(transaction, mod, tables, meta) {
    const plan = await planReferences(transaction, mod, tables, meta);
    if (plan.blockers.length > 0) {
      const names = [...new Set(plan.blockers.map((b) => b.module))];
      throw new DataToolError(`Nothing was deleted: ${names.join(", ")} still use this data `
        + `(${plan.blockers.map((b) => `${b.table}: ${b.rows} row(s)`).join("; ")}). Clear ${names.join(", ")} first.`);
    }
    const unlinked = [];
    for (const s of plan.setNull) {
      const n = await execCount(`UPDATE ${q(s.table)} SET ${q(s.column)} = NULL WHERE ${s.where}`, transaction);
      if (n > 0) unlinked.push(`${s.table}.${s.column}`);
    }
    const deleted = {};
    for (const t of deleteOrder(tables, meta)) {
      const spec = deleteSpec(mod, t, meta);
      if (spec.none) { deleted[t] = 0; continue; }
      deleted[t] = await execCount(`DELETE FROM ${q(t)}${spec.where ? ` WHERE ${spec.where}` : ""}`, transaction);
    }
    return { deleted, unlinked: [...new Set(unlinked)] };
  }

  async function backupInTx(transaction, mod, tables, userId) {
    await ensureBackupInfo(transaction);
    await exec(`DELETE FROM ${q(BACKUP_INFO_TABLE)} WHERE module_key = :m`, transaction, { m: mod.key });
    const copied = {};
    for (const t of tables) {
      const bak = `${BACKUP_PREFIX}${t}`;
      await exec(
        `IF OBJECT_ID(${lit(bak)}, 'U') IS NOT NULL DROP TABLE ${q(bak)};
         SELECT * INTO ${q(bak)} FROM ${q(t)};`,
        transaction
      );
      const [row] = await select(`SELECT COUNT(*) AS n FROM ${q(bak)}`, transaction);
      copied[t] = Number(row.n);
      await exec(
        `INSERT INTO ${q(BACKUP_INFO_TABLE)} (module_key, table_name, row_count, created_by) VALUES (:m, :t, :n, :u)`,
        transaction,
        { m: mod.key, t, n: copied[t], u: Number(userId) || null }
      );
    }
    return copied;
  }

  async function restoreInTx(transaction, mod, tables, meta) {
    let info = [];
    try {
      info = (await select(`SELECT table_name FROM ${q(BACKUP_INFO_TABLE)} WHERE module_key = :m`, transaction, { m: mod.key }))
        .map((r) => r.table_name);
    } catch {
      info = [];
    }
    const toRestore = tables.filter((t) => info.includes(t) && meta.existing.has(`${BACKUP_PREFIX}${t}`));
    if (toRestore.length === 0) throw new DataToolError("There is no backup of this module yet.");

    const cleared = await clearInTx(transaction, mod, tables, meta);
    const restored = {};
    // Parents first = reverse delete order.
    for (const t of deleteOrder(toRestore, meta).reverse()) {
      const bak = `${BACKUP_PREFIX}${t}`;
      const bakCols = new Set(meta.columnsOf[bak] || []);
      const cols = (meta.columnsOf[t] || []).filter((c) => bakCols.has(c));
      if (cols.length === 0) { restored[t] = 0; continue; }
      const pk = meta.pkOf[t] || [];
      const selfCols = meta.fks.filter((fk) => fk.child_table === t && fk.parent_table === t).map((fk) => fk.child_column);
      const ident = meta.identityOf[t];
      const selectList = cols.map((c) => (selfCols.includes(c) ? `NULL AS ${q(c)}` : `b.${q(c)}`)).join(", ");
      const notExists = pk.length
        ? ` WHERE NOT EXISTS (SELECT 1 FROM ${q(t)} x WHERE ${pk.map((c) => `x.${q(c)} = b.${q(c)}`).join(" AND ")})`
        : "";
      const insert = `INSERT INTO ${q(t)} (${cols.map(q).join(", ")}) SELECT ${selectList} FROM ${q(bak)} b${notExists}`;
      if (ident && cols.includes(ident.column)) {
        // IDENTITY_INSERT is per session; always switch it off again, also on error.
        const [row] = await select(
          `DECLARE @n INT;
           SET IDENTITY_INSERT ${q(t)} ON;
           BEGIN TRY
             ${insert};
             SET @n = @@ROWCOUNT;
           END TRY
           BEGIN CATCH
             SET IDENTITY_INSERT ${q(t)} OFF;
             THROW;
           END CATCH;
           SET IDENTITY_INSERT ${q(t)} OFF;
           SELECT @n AS n;`,
          transaction
        );
        restored[t] = Number(row?.n || 0);
      } else {
        restored[t] = await execCount(insert, transaction);
      }
    }
    // Links inside the module after every row is back: self links (inserted
    // as NULL above) and optional links the clear set to NULL on rows that
    // were kept (e.g. Admin users' rows). Only where the target row exists.
    for (const t of toRestore) {
      const bak = `${BACKUP_PREFIX}${t}`;
      const pk = meta.pkOf[t] || [];
      if (!pk.length) continue;
      const bakCols = new Set(meta.columnsOf[bak] || []);
      const links = meta.fks.filter((fk) => fk.child_table === t && bakCols.has(fk.child_column)
        && (fk.parent_table === t || (fk.is_nullable && tables.includes(fk.parent_table))));
      for (const fk of links) {
        await exec(
          `UPDATE x SET ${q(fk.child_column)} = b.${q(fk.child_column)}
             FROM ${q(t)} x JOIN ${q(bak)} b ON ${pk.map((c) => `x.${q(c)} = b.${q(c)}`).join(" AND ")}
            WHERE x.${q(fk.child_column)} IS NULL AND b.${q(fk.child_column)} IS NOT NULL
              AND EXISTS (SELECT 1 FROM ${q(fk.parent_table)} p WHERE p.${q(fk.parent_column)} = b.${q(fk.child_column)})`,
          transaction
        );
      }
    }
    return { restored, unlinked: cleared.unlinked, deleted: cleared.deleted };
  }

  async function runInTransaction(work) {
    try {
      return await sequelize.transaction((transaction) => work(transaction));
    } catch (error) {
      const number = error?.original?.number ?? error?.parent?.number;
      if (number === 547 || error?.name === "SequelizeForeignKeyConstraintError") {
        throw new DataToolError(`Nothing was changed: other data still points at these rows (${error.original?.message || error.message}). `
          + "Clear the module that uses it first.");
      }
      throw error;
    }
  }

  /** Every module with its row counts and backup details. */
  async function overview() {
    const meta = await loadMeta();
    const backups = await readBackupInfo();
    const result = [];
    for (const mod of modules) {
      const tables = presentTables(mod, meta);
      const counts = await rowCounts(tables);
      const modBackups = backups.filter((b) => b.module_key === mod.key);
      result.push({
        key: mod.key,
        name: mod.name,
        description: mod.description,
        dangerous: Boolean(mod.dangerous),
        readOnly: Boolean(mod.readOnly),
        keepsAdmins: Boolean(mod.filters),
        missingTables: mod.tables.filter((t) => !meta.existing.has(t)),
        tables: tables.map((t) => ({
          table: t,
          rows: counts[t],
          backupRows: modBackups.find((b) => b.table_name === t)?.row_count ?? null,
          // Emptying this table alone also empties these (they need its rows).
          alsoClears: withDependents(t, tables, meta).filter((x) => x !== t),
        })),
        totalRows: total(counts),
        backup: modBackups.length ? {
          createdAt: modBackups[0].created_at,
          createdByName: modBackups[0].created_by_name || null,
          totalRows: modBackups.reduce((a, b) => a + Number(b.row_count), 0),
        } : null,
      });
    }
    return result;
  }

  async function backupModule(key, userId) {
    const mod = requireModule(key);
    const meta = await loadMeta();
    const tables = presentTables(mod, meta);
    if (tables.length === 0) throw new DataToolError("This module has no tables in the database yet.");
    return runInTransaction((transaction) => backupInTx(transaction, mod, tables, userId));
  }

  /** Clears a module. backupFirst = "move to backup & clear"; resetIds = next IDs start from 1. */
  async function clearModule(key, { backupFirst = false, resetIds = false } = {}, userId) {
    const mod = requireModule(key);
    const meta = await loadMeta();
    const tables = presentTables(mod, meta);
    if (tables.length === 0) throw new DataToolError("This module has no tables in the database yet.");
    return runInTransaction(async (transaction) => {
      const backedUp = backupFirst ? await backupInTx(transaction, mod, tables, userId) : null;
      const result = await clearInTx(transaction, mod, tables, meta);
      const identityReset = resetIds ? await resetIdentities(transaction, tables, meta) : [];
      return { ...result, backedUp, identityReset };
    });
  }

  /** Empties one table of a module (and the module tables that need its rows). No backup is taken. */
  async function clearTable(key, table, { resetIds = false } = {}) {
    const mod = requireModule(key);
    const meta = await loadMeta();
    const tables = presentTables(mod, meta);
    if (!tables.includes(table)) throw new DataToolError("This table is not part of the module.", 400);
    const subset = withDependents(table, tables, meta);
    const sub = subModule(mod, subset);
    return runInTransaction(async (transaction) => {
      const result = await clearInTx(transaction, sub, subset, meta);
      const identityReset = resetIds ? await resetIdentities(transaction, subset, meta) : [];
      return { ...result, tables: subset, identityReset };
    });
  }

  async function restoreModule(key, { resetIds = false } = {}) {
    const mod = requireModule(key);
    const meta = await loadMeta();
    const tables = presentTables(mod, meta);
    return runInTransaction(async (transaction) => {
      const result = await restoreInTx(transaction, mod, tables, meta);
      const identityReset = resetIds ? await resetIdentities(transaction, tables, meta) : [];
      return { ...result, identityReset };
    });
  }

  const moduleName = (key) => MODULE_BY_KEY.get(key)?.name || key;

  return { modules, moduleName, overview, backupModule, clearModule, clearTable, restoreModule };
}

module.exports = {
  ...createDataTools(DATA_TOOLS_MODULES),
  DataToolError,
  createDataTools,
  total,
  // for tests only
  _internal: { deleteSpec, deleteOrder, withDependents, subModule, loadMeta },
};
