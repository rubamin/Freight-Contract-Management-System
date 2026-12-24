// Runs a .sql migration file (with GO batch separators) against the
// database configured in server/.env.
//
//   node scripts/runSqlFile.js ../database/migration_v20.sql
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env"), quiet: true });
const fs = require("fs");
const path = require("path");
const sequelize = require("../config/database");

const run = async () => {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: node scripts/runSqlFile.js <file.sql>");
  const sql = fs.readFileSync(path.resolve(file), "utf8");
  const batches = sql.split(/^\s*GO\s*$/im).map((batch) => batch.trim()).filter(Boolean);
  for (const [index, batch] of batches.entries()) {
    await sequelize.query(batch, { logging: false });
    console.log(`Batch ${index + 1}/${batches.length} OK`);
  }
};

run()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Migration failed:", error.message);
    process.exit(1);
  });
