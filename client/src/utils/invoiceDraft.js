// Converts the Add / Edit Invoice page to a saveable draft and back. File
// objects cannot travel inside JSON, so each attachment is replaced with a
// key and uploaded next to the draft; restoring downloads it back into a File.
//
// Files already stored with a draft are remembered (File -> draft + key), so
// later saves of the same draft keep them with retainFileKeys instead of
// uploading them again. That is also what lets the JSON-only save sent while
// the tab closes keep every attachment already in the draft.
import { DOCUMENT_FIELDS } from "../constants/addInvoice";
import { getContractTypeLabel } from "../constants/contractTypes";
import { DRAFT_TYPES } from "../constants/invoiceDrafts";
import { nextLocalId } from "./invoiceItems";

const MAX_TITLE_INVOICE_NUMBERS = 3;

// File -> { draftId, key } of the draft it is stored with.
const storedDraftFiles = new WeakMap();
let fileKeyCounter = 0;

// New keys get a unique suffix so they never collide with a retained key
// that once belonged to another invoice / row position.
const newFileKey = (base) => {
  fileKeyCounter += 1;
  return `${base}_${Date.now().toString(36)}${fileKeyCounter.toString(36)}`;
};

const storedKeyFor = (file, draftId) => {
  const stored = draftId ? storedDraftFiles.get(file) : null;
  return stored && Number(stored.draftId) === Number(draftId) ? stored.key : null;
};

/** Remembers that the uploaded files are now stored with the draft. */
export const rememberDraftFiles = (draftId, files = []) => {
  if (!draftId) return;
  files.forEach(({ key, file }) => {
    if (file && typeof file === "object") storedDraftFiles.set(file, { draftId: Number(draftId), key });
  });
};

// One attachment of the page as a JSON reference:
//  - already stored with the target draft -> kept by key (retainFileKeys);
//  - new -> uploaded under a new key, or, for a JSON-only save, only its
//    name is recorded so a restore can say it must be attached again.
const referenceFile = (file, base, context) => {
  const storedKey = storedKeyFor(file, context.draftId);
  if (storedKey) {
    context.retainFileKeys.push(storedKey);
    return { draftFileKey: storedKey };
  }
  if (context.jsonOnly) {
    context.notUploaded.push(file);
    return { pendingFileName: file.name };
  }
  const key = newFileKey(base);
  context.files.push({ key, file });
  return { draftFileKey: key };
};

const createContext = ({ draftId = null, jsonOnly = false } = {}) => ({ draftId, jsonOnly, files: [], retainFileKeys: [], notUploaded: [] });

const describeInvoiceNumbers = (invoiceNumbers) => {
  const numbers = [...new Set(invoiceNumbers.map((number) => String(number || "").trim()).filter(Boolean))];
  const shown = numbers.slice(0, MAX_TITLE_INVOICE_NUMBERS).join(", ");
  const more = numbers.length > MAX_TITLE_INVOICE_NUMBERS ? ` +${numbers.length - MAX_TITLE_INVOICE_NUMBERS}` : "";
  return shown ? `${shown}${more}` : "no invoice no yet";
};

export const buildDraftTitle = (contractType, invoices) =>
  `${getContractTypeLabel(contractType)} - ${describeInvoiceNumbers(invoices.map((invoice) => invoice.invoiceBillNo))}`;

/**
 * hierarchy: { companyId, sbuId, plantId, locationId }.
 * draftId: the draft this save goes to (its stored files are kept, not re-uploaded).
 * jsonOnly: no uploads at all (the save sent while the tab closes).
 * @returns {{ draft, files: {key, file}[], notUploaded: File[] }}
 */
export const serializeDraft = ({ contractType, hierarchy, invoices, title, draftId = null, jsonOnly = false }) => {
  const context = createContext({ draftId, jsonOnly });
  const plainInvoices = invoices.map((invoice, invoiceIndex) => {
    const plain = { ...invoice };
    DOCUMENT_FIELDS.forEach(({ field }) => {
      if (invoice[field]) plain[field] = referenceFile(invoice[field], `inv${invoiceIndex}_${field}`, context);
    });
    return plain;
  });
  return {
    draft: {
      draftType: DRAFT_TYPES.ADD,
      title: title || buildDraftTitle(contractType, invoices),
      contractType,
      invoiceCount: invoices.length,
      retainFileKeys: context.retainFileKeys,
      page: { contractType, hierarchy, invoices: plainInvoices },
    },
    files: context.files,
    notUploaded: context.notUploaded,
  };
};

const toFile = async (reference, fileIndex, downloadFile, draftId) => {
  const meta = reference?.draftFileKey ? fileIndex[reference.draftFileKey] : null;
  if (!meta) return null;
  const blob = await downloadFile(reference.draftFileKey);
  const file = new File([blob], meta.originalName, { type: meta.mimeType || blob.type });
  rememberDraftFiles(draftId, [{ key: reference.draftFileKey, file }]);
  return file;
};

// Rebuilds page invoices with fresh local ids and real File objects.
export const restoreDraftInvoices = async ({ invoices = [], fileIndex = {}, downloadFile, draftId = null }) =>
  Promise.all(
    invoices.map(async (invoice) => {
      const restored = { ...invoice, id: nextLocalId(), items: (invoice.items || []).map((item) => ({ ...item, id: nextLocalId() })) };
      await Promise.all(
        DOCUMENT_FIELDS.map(async ({ field }) => {
          restored[field] = await toFile(invoice[field], fileIndex, downloadFile, draftId).catch(() => null);
        })
      );
      return restored;
    })
  );

// Edit Invoice: the edited rows plus the attachments queued on each row.
// Attachments already saved on an invoice stay on the invoice itself.
export const serializeEditDraft = (rows, { draftId = null, jsonOnly = false } = {}) => {
  const context = createContext({ draftId, jsonOnly });
  const plainRows = rows.map(({ pendingUploads, ...row }, rowIndex) => ({
    ...row,
    pendingUploads: pendingUploads.map((file) => referenceFile(file, `row${rowIndex}_new`, context)),
  }));
  return {
    draft: {
      draftType: DRAFT_TYPES.EDIT,
      title: `Edit - ${describeInvoiceNumbers(rows.map((row) => row.invoiceBillNo))}`,
      contractType: null,
      invoiceCount: rows.length,
      retainFileKeys: context.retainFileKeys,
      page: { invoiceIds: rows.map((row) => row.invoiceId), rows: plainRows },
    },
    files: context.files,
    notUploaded: context.notUploaded,
  };
};

// Rebuilds the edited rows of an Edit Invoice draft with real File objects.
export const restoreEditDraftRows = async ({ rows = [], fileIndex = {}, downloadFile, draftId = null }) =>
  Promise.all(
    rows.map(async (row) => {
      const files = await Promise.all(
        (row.pendingUploads || []).map((reference) => toFile(reference, fileIndex, downloadFile, draftId).catch(() => null))
      );
      return { ...row, pendingUploads: files.filter(Boolean) };
    })
  );

// Attachments a draft only names (they were picked but not uploaded yet
// when the page closed), so they must be attached again.
export const listMissingDraftFiles = (page = {}) => {
  const references = [
    ...(page.invoices || []).flatMap((invoice) => DOCUMENT_FIELDS.map(({ field }) => invoice[field])),
    ...(page.rows || []).flatMap((row) => row.pendingUploads || []),
  ];
  return references.filter((reference) => reference?.pendingFileName).map((reference) => reference.pendingFileName);
};
