import * as XLSX from "xlsx";

const describeField = (field, isRequired) => [
  field.name,
  isRequired ? "Yes" : "No",
  [
    field.label,
    field.options && `Allowed: ${field.options.map((option) => option.value).join(" / ")}`,
    field.type === "mobile" && "10 digits",
    field.type === "number" && "Number only",
  ].filter(Boolean).join(". "),
];

// Bulk upload Excel of a master: an empty sheet with the headings to fill,
// and a "Read me" sheet that explains each column.
export const downloadMasterTemplate = (config) => {
  const fields = config.bulkUploadFields.map((name) => config.formFields.find((field) => field.name === name) || { name, label: name });
  const dataSheet = XLSX.utils.aoa_to_sheet([config.bulkUploadFields]);
  dataSheet["!cols"] = config.bulkUploadFields.map((name) => ({ wch: Math.max(18, name.length + 4) }));
  const readMe = XLSX.utils.aoa_to_sheet([
    [`${config.title} - bulk upload`],
    ["Fill the first sheet, one record per row. Do not change the headings. Every row is added as a new record."],
    [],
    ["Column", "Must fill?", "What to write"],
    ...fields.map((field) => describeField(field, Boolean(field.required))),
  ]);
  readMe["!cols"] = [{ wch: 22 }, { wch: 12 }, { wch: 70 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, dataSheet, "Data");
  XLSX.utils.book_append_sheet(workbook, readMe, "Read me");
  XLSX.writeFile(workbook, `${config.moduleName}-template.xlsx`);
};
