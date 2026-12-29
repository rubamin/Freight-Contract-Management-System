const ExcelJS = require("exceljs");
const { readWorkbook, visibleSheetNames, readVisibleRows } = require("../../utils/excelSheetHelpers");
const { HttpError } = require("../../utils/httpError");
const { cellText, compact, sameText } = require("./helpers");

const HEADER_SCAN_ROWS = 10;
const SPARE_ROWS = 200;
const MAX_LIST_FORMULA_LENGTH = 255;
const solid = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const COLORS = {
  required: solid("FF1E3A8A"), optional: solid("FF475569"), reference: solid("FF94A3B8"),
  referenceCell: solid("FFF1F5F9"), highlight: solid("FFFFF59D"),
};
const THIN = { style: "thin", color: { argb: "FFCBD5E1" } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

const headerFill = (column) => {
  if (column.reference) return COLORS.reference;
  return column.required ? COLORS.required : COLORS.optional;
};

const styleHeader = (cell, fill) => {
  cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
  cell.fill = fill;
  cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  cell.border = BORDER;
};

const addDropdown = (sheet, columnIndex, options, lastRow) => {
  const formula = `"${options.join(",")}"`;
  if (formula.length > MAX_LIST_FORMULA_LENGTH) return;
  for (let row = 2; row <= lastRow; row += 1) {
    sheet.getCell(row, columnIndex).dataValidation = {
      type: "list", allowBlank: true, formulae: [formula], showErrorMessage: true,
      errorTitle: "Not in the list", error: `Choose one of: ${options.join(", ")}`,
    };
  }
};

const addDataSheet = (workbook, { sheetName, columns, rows, highlights = [] }) => {
  const sheet = workbook.addWorksheet(sheetName, { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  sheet.columns = columns.map(({ header, key, width }) => ({ header, key, width: width || 22 }));
  rows.forEach((row) => sheet.addRow(row));
  sheet.getRow(1).height = 36;

  columns.forEach((column, index) => {
    styleHeader(sheet.getCell(1, index + 1), headerFill(column));
    for (let row = 2; row <= rows.length + 1; row += 1) {
      const cell = sheet.getCell(row, index + 1);
      cell.border = BORDER;
      cell.alignment = { vertical: "middle", wrapText: true, horizontal: column.options ? "center" : "left" };
      if (column.reference) cell.fill = COLORS.referenceCell;
    }
    if (column.text) sheet.getColumn(index + 1).numFmt = "@";
    if (column.options) addDropdown(sheet, index + 1, column.options, rows.length + 1 + SPARE_ROWS);
  });

  highlights.forEach(({ rowIndex, key, note }) => {
    const cell = sheet.getCell(rowIndex + 2, columns.findIndex((column) => column.key === key) + 1);
    cell.fill = COLORS.highlight;
    cell.font = { bold: true };
    if (note) cell.note = note;
  });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
};

const addReadMeSheet = (workbook, { title, instructions, columns }) => {
  const sheet = workbook.addWorksheet("Read me");
  sheet.columns = [{ width: 34 }, { width: 16 }, { width: 90 }];
  sheet.addRow([title]).font = { bold: true, size: 14 };
  sheet.addRow([]);
  instructions.forEach((text, index) => {
    const row = sheet.addRow([`${index + 1}. ${text}`]);
    sheet.mergeCells(row.number, 1, row.number, 3);
    row.getCell(1).alignment = { wrapText: true, vertical: "top" };
    row.height = text.length > 130 ? 32 : 17;
  });
  sheet.addRow([]);
  sheet.addRow(["Column", "Must fill?", "What to write"]).eachCell((cell) => styleHeader(cell, COLORS.required));
  columns.forEach((column) => {
    const need = column.reference ? "For reading only" : (column.required && "Yes") || "No";
    const help = [column.help, column.options && `Allowed: ${column.options.join(" / ")}.`].filter(Boolean).join(" ");
    sheet.addRow([column.header, need, help]).eachCell((cell) => {
      cell.border = BORDER;
      cell.alignment = { wrapText: true, vertical: "top" };
    });
  });
};

const addUserListSheet = (workbook, users) => {
  const sheet = workbook.addWorksheet("User list");
  sheet.columns = [{ header: "Full Name", width: 28 }, { header: "Email", width: 40 }, { header: "Role", width: 18 }];
  sheet.getRow(1).eachCell((cell) => styleHeader(cell, COLORS.reference));
  users.forEach((user) => sheet.addRow([cellText(user.FullName), user.Email, user.RoleName]));
};

// definition: { sheetName, title, instructions, columns, rows, highlights?, userList? }
const buildTemplateWorkbook = (definition) => {
  const workbook = new ExcelJS.Workbook();
  addDataSheet(workbook, definition);
  addReadMeSheet(workbook, definition);
  if (definition.userList) addUserListSheet(workbook, definition.userList);
  return workbook;
};

const matchesColumn = (column, header) =>
  (column.matches ? column.matches(header) : [column.header, ...(column.aliases || [])].some((name) => compact(name) === compact(header)));

const parseFile = (buffer) => {
  try {
    return readWorkbook(buffer);
  } catch {
    throw new HttpError(400, "This file could not be read. Upload an .xlsx, .xls or .csv file.");
  }
};

/**
 * Reads the data sheet: [{ row: Excel row number, values: { [column.key]: text } }].
 * A column missing from the file is left out of `values`. strictHeaders
 * rejects unknown columns, so a mistyped module or PC is never ignored.
 */
const readDataRows = (buffer, { sheetName, columns, strictHeaders }) => {
  const workbook = parseFile(buffer);
  const sheets = visibleSheetNames(workbook);
  const chosen = sheets.find((name) => sameText(name, sheetName)) || sheets[0];
  if (!chosen) throw new HttpError(400, "The file has no visible sheet.");

  const { rows, excelRow } = readVisibleRows(workbook.Sheets[chosen]);
  const required = columns.filter((column) => column.required);
  const headerIndex = rows.slice(0, HEADER_SCAN_ROWS)
    .findIndex((row) => row.some((cell) => cellText(cell) && matchesColumn(required[0], cell)));
  if (headerIndex < 0) {
    throw new HttpError(400, `Column "${required[0].header}" was not found in sheet "${chosen}". Download the Excel from this page and use that format.`);
  }

  const positions = new Map();
  rows[headerIndex].forEach((cell, index) => {
    if (!cellText(cell)) return;
    const column = columns.find((item) => matchesColumn(item, cell));
    if (!column) {
      if (strictHeaders) throw new HttpError(400, `Column "${cellText(cell)}" is not known here. Correct the heading or delete the column.`);
      return;
    }
    if (positions.has(column.key)) throw new HttpError(400, `Column "${cellText(cell)}" is in the file twice.`);
    positions.set(column.key, index);
  });
  const missing = columns.filter((column) => (column.required || column.mustExist) && !positions.has(column.key));
  if (missing.length) throw new HttpError(400, `Missing column(s): ${missing.map((column) => column.header).join(", ")}.`);

  return rows.slice(headerIndex + 1)
    .map((cells, index) => ({
      row: excelRow(headerIndex + 1 + index),
      values: Object.fromEntries([...positions].map(([key, position]) => [key, cellText(cells[position])])),
    }))
    .filter(({ values }) => columns.some((column) => !column.reference && values[column.key]));
};

module.exports = { buildTemplateWorkbook, readDataRows };
