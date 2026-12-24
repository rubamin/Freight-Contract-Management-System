const fs = require("fs");
const path = require("path");
const { literal, QueryTypes } = require("sequelize");
const sequelize = require("../config/database");
const { InvoiceDraft } = require("../models");
const notificationService = require("./notification.service");
const { sendTemplatedEmail } = require("./emailTemplates");
const { CLIENT_URL } = require("../constants/email");
const { NOTIFICATION_TYPE_DRAFT_SHARED } = require("../constants/notificationTypes");
const {
  DRAFT_UPLOADS_DIR,
  MAX_DRAFT_TITLE_LENGTH,
  DRAFT_FILE_FIELD_PREFIX,
  DRAFT_FILE_KEY_PATTERN,
  DRAFT_TYPES,
  MAX_SHARE_COMMENT_LENGTH,
  DRAFT_AUTOSAVE_KEY_PATTERN,
} = require("../constants/invoiceDrafts");
const { normalizeInvoiceType } = require("../constants/contractTypes");

const LIST_ATTRIBUTES = ["DraftID", "Title", "ContractType", "DraftType", "InvoiceCount", "CreatedAt", "UpdatedAt"];

// Page each draft type opens on; the draftId query parameter resumes it.
const DRAFT_PAGE_PATHS = {
  [DRAFT_TYPES.ADD]: "/invoices/add",
  [DRAFT_TYPES.EDIT]: "/invoices/edit",
};

const httpError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const notFound = () => httpError("Draft not found.", 404);
const conflict = (message, data) => Object.assign(httpError(message, 409), { data });
const badRequest = (message) => httpError(message, 400);

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

const uniqueIds = (ids) => [...new Set(ids.filter((id) => id != null && id !== "").map(Number))].filter(Number.isInteger);

const parseJson = (text, fallback) => {
  try {
    return text ? JSON.parse(text) : fallback;
  } catch (error) {
    return fallback;
  }
};

const draftDir = (draftId) => path.join(DRAFT_UPLOADS_DIR, String(draftId));

// Keys of attachments already stored with the draft that this save keeps
// without uploading them again (auto-save, and the JSON-only save sent
// while the tab closes, which cannot carry files).
const parseRetainFileKeys = (keys) => {
  if (!Array.isArray(keys)) return [];
  return [...new Set(keys.map(String))].map((key) => {
    if (!DRAFT_FILE_KEY_PATTERN.test(key)) throw badRequest(`Invalid attachment key '${key}'.`);
    return key;
  });
};

const parseDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

// Validates the "draft" field sent by Add / Edit Invoice: a multipart field
// (JSON text) from a normal save, or a JSON body from the save sent while
// the page closes.
const parseDraftBody = (body = {}) => {
  const draft = typeof body.draft === "string" ? parseJson(body.draft, null) : body.draft;
  if (!draft || typeof draft.page !== "object" || draft.page === null) {
    throw badRequest("Draft content is missing or invalid.");
  }
  const autosaveKey = String(draft.page.autosaveKey || "");
  return {
    values: {
      Title: String(draft.title || "Untitled draft").trim().slice(0, MAX_DRAFT_TITLE_LENGTH),
      ContractType: normalizeInvoiceType(draft.contractType),
      DraftType: draft.draftType === DRAFT_TYPES.EDIT ? DRAFT_TYPES.EDIT : DRAFT_TYPES.ADD,
      InvoiceCount: Math.max(0, parseInt(draft.invoiceCount, 10) || 0),
      Payload: JSON.stringify(draft.page),
    },
    retainFileKeys: parseRetainFileKeys(draft.retainFileKeys),
    // Version (UpdatedAt, else CreatedAt) the page last loaded or saved.
    baseUpdatedAt: parseDate(draft.baseUpdatedAt),
    autosaveKey: DRAFT_AUTOSAVE_KEY_PATTERN.test(autosaveKey) ? autosaveKey : null,
  };
};

// Pairs each uploaded file with its key; keys become file names on disk,
// so they are checked before anything is created.
const readDraftFiles = (files = []) =>
  files
    .filter((file) => file.fieldname.startsWith(DRAFT_FILE_FIELD_PREFIX))
    .map((file) => {
      const key = file.fieldname.slice(DRAFT_FILE_FIELD_PREFIX.length);
      if (!DRAFT_FILE_KEY_PATTERN.test(key)) throw badRequest(`Invalid attachment key '${key}'.`);
      return { key, file };
    });

// Writes the attachments into a fresh folder and swaps it in, so a failed
// save never leaves a draft pointing at half-written files. Files of the
// current index named in retainFileKeys are copied over, unless the same
// key is uploaded again.
const SWAP_ATTEMPTS = 8;
const RETRYABLE_FS_CODES = ["EPERM", "EBUSY", "EACCES", "ENOTEMPTY"];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Windows refuses the rename for a moment while a file of the old folder
// is still open (a download that just finished, a virus scan), so the swap
// is retried and, as a last resort, the files are copied into place.
const swapInFolder = async (tempDir, finalDir) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      fs.rmSync(finalDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
      fs.renameSync(tempDir, finalDir);
      return;
    } catch (error) {
      if (!RETRYABLE_FS_CODES.includes(error.code)) throw error;
      if (attempt >= SWAP_ATTEMPTS) {
        fs.mkdirSync(finalDir, { recursive: true });
        fs.cpSync(tempDir, finalDir, { recursive: true, force: true });
        fs.rmSync(tempDir, { recursive: true, force: true });
        return;
      }
      await sleep(50 * attempt);
    }
  }
};

const replaceDraftFiles = async (draftId, draftFiles, { currentIndex = {}, retainFileKeys = [] } = {}) => {
  const finalDir = draftDir(draftId);
  const tempDir = `${finalDir}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  fs.mkdirSync(tempDir, { recursive: true });

  try {
    const fileIndex = {};
    const uploadedKeys = new Set(draftFiles.map(({ key }) => key));
    retainFileKeys.forEach((key) => {
      const entry = currentIndex[key];
      const source = entry && path.join(finalDir, entry.storedName);
      if (uploadedKeys.has(key) || !entry || !fs.existsSync(source)) return;
      fs.copyFileSync(source, path.join(tempDir, entry.storedName));
      fileIndex[key] = entry;
    });
    draftFiles.forEach(({ key, file }) => {
      const storedName = `${key}${path.extname(file.originalname || "").slice(0, 10)}`;
      fs.writeFileSync(path.join(tempDir, storedName), file.buffer);
      fileIndex[key] = { originalName: file.originalname, storedName, mimeType: file.mimetype, size: file.size };
    });

    await swapInFolder(tempDir, finalDir);
    return fileIndex;
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
};

const isSharedWith = async (draftId, userId) => {
  const [share] = await select(
    "SELECT TOP 1 ShareID FROM InvoiceDraftShares WHERE DraftID = :draftId AND UserID = :userId",
    { draftId, userId }
  );
  return Boolean(share);
};

// The owner and every user the draft is shared with can open, edit,
// save and submit it.
const findAccessibleDraft = async (userId, draftId) => {
  const draft = await InvoiceDraft.findByPk(draftId);
  if (!draft) throw notFound();
  if (Number(draft.UserID) !== Number(userId) && !(await isSharedWith(draft.DraftID, userId))) throw notFound();
  return draft;
};

const getShares = (draftIds) => (draftIds.length
  ? select(
    `SELECT s.DraftID, s.UserID, u.FullName, s.Comment, s.SharedAt, sharedBy.FullName AS SharedByName
     FROM InvoiceDraftShares s
     JOIN Users u ON u.UserID = s.UserID
     LEFT JOIN Users sharedBy ON sharedBy.UserID = s.SharedByUserID
     WHERE s.DraftID IN (:draftIds)
     ORDER BY s.SharedAt`,
    { draftIds }
  )
  : []);

// The user's own drafts and the drafts shared with them, newest first.
// Own drafts list who they are shared with; shared drafts carry who
// shared them and the comment.
const listDrafts = async (userId) => {
  const drafts = await select(
    `SELECT d.DraftID, d.Title, d.ContractType, d.DraftType, d.InvoiceCount, d.CreatedAt, d.UpdatedAt,
            d.UserID AS OwnerUserID, owner.FullName AS OwnerName, editor.FullName AS LastEditedByName
     FROM InvoiceDrafts d
     JOIN Users owner ON owner.UserID = d.UserID
     LEFT JOIN Users editor ON editor.UserID = d.LastEditedBy
     WHERE d.UserID = :userId
        OR EXISTS (SELECT 1 FROM InvoiceDraftShares s WHERE s.DraftID = d.DraftID AND s.UserID = :userId)
     ORDER BY COALESCE(d.UpdatedAt, d.CreatedAt) DESC`,
    { userId }
  );
  const shares = await getShares(drafts.map((draft) => draft.DraftID));

  return drafts.map((draft) => {
    const draftShares = shares.filter((share) => share.DraftID === draft.DraftID);
    const isOwner = Number(draft.OwnerUserID) === Number(userId);
    const myShare = draftShares.find((share) => Number(share.UserID) === Number(userId));
    return {
      ...draft,
      IsOwner: isOwner,
      SharedWith: draftShares.map((share) => share.FullName),
      SharedWithMe: isOwner || !myShare
        ? null
        : { SharedByName: myShare.SharedByName, Comment: myShare.Comment, SharedAt: myShare.SharedAt },
    };
  });
};

const getDraft = async (userId, draftId) => {
  const draft = await findAccessibleDraft(userId, draftId);
  return {
    ...LIST_ATTRIBUTES.reduce((result, key) => ({ ...result, [key]: draft[key] }), {}),
    IsOwner: Number(draft.UserID) === Number(userId),
    page: parseJson(draft.Payload, {}),
    files: parseJson(draft.Files, {}),
  };
};

// Saves of one draft (or of one auto-save session) run one after another,
// so an auto-save and the save sent while the tab closes cannot interleave
// their file swaps.
const draftLocks = new Map();
const withLock = async (lockKey, task) => {
  const previous = draftLocks.get(lockKey) || Promise.resolve();
  const run = previous.then(task);
  const tail = run.catch(() => null);
  draftLocks.set(lockKey, tail);
  try {
    return await run;
  } finally {
    if (draftLocks.get(lockKey) === tail) draftLocks.delete(lockKey);
  }
};

const draftVersion = (draft) => draft.UpdatedAt || draft.CreatedAt;

// Optimistic check for shared drafts: a save based on an older version is
// refused (409) when someone else saved the draft since. The user's own
// newer saves (another tab, the save sent while the tab closed) are not a
// conflict. Saves without a base version overwrite, as before.
const assertNotChangedByOthers = async (draft, userId, baseUpdatedAt) => {
  if (!baseUpdatedAt) return;
  const current = new Date(draftVersion(draft)).getTime();
  if (current === baseUpdatedAt.getTime() || Number(draft.LastEditedBy) === Number(userId)) return;
  const [editor] = draft.LastEditedBy
    ? await select("SELECT FullName FROM Users WHERE UserID = :userId", { userId: draft.LastEditedBy })
    : [];
  throw conflict(`${editor?.FullName || "Another user"} changed this draft after you opened it.`, {
    DraftID: draft.DraftID,
    UpdatedAt: draftVersion(draft),
    LastEditedByName: editor?.FullName || null,
  });
};

// The user's draft of an auto-save session, when one was already created.
const findAutosaveDraft = async (userId, autosaveKey) => {
  const [row] = await select(
    `SELECT TOP 1 DraftID FROM InvoiceDrafts
     WHERE UserID = :userId AND Payload LIKE :pattern ORDER BY DraftID DESC`,
    { userId, pattern: `%"autosaveKey":"${autosaveKey}"%` }
  );
  return row ? InvoiceDraft.findByPk(row.DraftID) : null;
};

const writeDraft = async ({ userId, draft, isNew, parsed, files }) => {
  const { values, retainFileKeys } = parsed;
  const fileIndex = await replaceDraftFiles(draft.DraftID, readDraftFiles(files), {
    currentIndex: isNew ? {} : parseJson(draft.Files, {}),
    retainFileKeys,
  });
  const { DraftType, ...updatable } = values;
  await draft.update({
    ...(isNew ? values : updatable),
    Files: JSON.stringify(fileIndex),
    LastEditedBy: userId,
    ...(isNew ? {} : { UpdatedAt: literal("GETDATE()") }),
  });
  return getDraft(userId, draft.DraftID);
};

// Creates a draft, or replaces one the user can access when draftId is
// given. A draft keeps its owner and type when someone it is shared with
// saves it. A create carrying the auto-save key of an existing draft of
// the user updates that draft instead of making a second one.
const saveDraft = async ({ userId, draftId, body, files }) => {
  const parsed = parseDraftBody(body);
  readDraftFiles(files);

  if (draftId) {
    return withLock(`draft:${Number(draftId)}`, async () => {
      const draft = await findAccessibleDraft(userId, draftId);
      await assertNotChangedByOthers(draft, userId, parsed.baseUpdatedAt);
      return writeDraft({ userId, draft, isNew: false, parsed, files });
    });
  }

  const create = async () => {
    const existing = parsed.autosaveKey ? await findAutosaveDraft(userId, parsed.autosaveKey) : null;
    if (existing) {
      return withLock(`draft:${existing.DraftID}`, () => writeDraft({ userId, draft: existing, isNew: false, parsed, files }));
    }
    const draft = await InvoiceDraft.create({ ...parsed.values, UserID: userId, LastEditedBy: userId, CreatedAt: literal("GETDATE()") });
    return writeDraft({ userId, draft, isNew: true, parsed, files });
  };
  return parsed.autosaveKey ? withLock(`autosave:${userId}:${parsed.autosaveKey}`, create) : create();
};

const deleteDraft = async (userId, draftId) => {
  const draft = await findAccessibleDraft(userId, draftId);
  await draft.destroy();
  fs.rmSync(draftDir(draft.DraftID), { recursive: true, force: true });
};

const getDraftFile = async (userId, draftId, fileKey) => {
  const draft = await findAccessibleDraft(userId, draftId);
  const entry = parseJson(draft.Files, {})[fileKey];
  const fullPath = entry && path.join(draftDir(draft.DraftID), entry.storedName);
  if (!entry || !fs.existsSync(fullPath)) throw notFound();
  return { fullPath, originalName: entry.originalName, mimeType: entry.mimeType };
};

// =====================================================================
//  Sharing
// =====================================================================

// Locations the draft's invoices belong to: the selected hierarchy
// location of an Add Invoice draft, every row's location of an Edit one.
const getDraftLocationIds = (draft) => {
  const page = parseJson(draft.Payload, {});
  return draft.DraftType === DRAFT_TYPES.EDIT
    ? uniqueIds((page.rows || []).map((row) => row.locationId))
    : uniqueIds([page.hierarchy?.locationId]);
};

const ACTIVE_USER_COLUMNS = "u.UserID, u.FullName, u.Email, r.RoleName";

// Users who can open invoices of a location: admins, users granted the
// location (directly or through its plant) and its workflow step users -
// the same scope utils/invoiceAccess.js applies to invoices.
const getUsersWithLocationAccess = (locationId) =>
  select(
    `SELECT ${ACTIVE_USER_COLUMNS}
     FROM Users u LEFT JOIN Roles r ON r.RoleID = u.RoleID
     WHERE u.IsActive = 1 AND (
       LOWER(r.RoleName) = 'admin'
       OR EXISTS (
         SELECT 1 FROM UserLocationPermission p LEFT JOIN Plants pl ON pl.PlantID = p.PlantID
         WHERE p.UserID = u.UserID AND p.CanView = 1 AND (p.LocationID = :locationId OR pl.LocationID = :locationId))
       OR EXISTS (
         SELECT 1 FROM ApprovalWorkflowStepUsers su JOIN ApprovalWorkflowSteps s ON s.StepID = su.StepID
         WHERE su.UserID = u.UserID AND s.LocationID = :locationId))`,
    { locationId }
  );

const getAllActiveUsers = () =>
  select(`SELECT ${ACTIVE_USER_COLUMNS} FROM Users u LEFT JOIN Roles r ON r.RoleID = u.RoleID WHERE u.IsActive = 1`, {});

// Active users with access to every location of the draft, except the
// current user and the owner.
const findShareCandidates = async (draft, userId) => {
  const locationIds = getDraftLocationIds(draft);
  let candidates = locationIds.length ? await getUsersWithLocationAccess(locationIds[0]) : await getAllActiveUsers();
  for (const locationId of locationIds.slice(1)) {
    const allowedIds = new Set((await getUsersWithLocationAccess(locationId)).map((user) => Number(user.UserID)));
    candidates = candidates.filter((user) => allowedIds.has(Number(user.UserID)));
  }
  const excludedIds = new Set([Number(userId), Number(draft.UserID)]);
  return candidates
    .filter((user) => !excludedIds.has(Number(user.UserID)))
    .sort((a, b) => String(a.FullName || "").localeCompare(String(b.FullName || "")));
};

const getShareCandidates = async (userId, draftId) => {
  const draft = await findAccessibleDraft(userId, draftId);
  return findShareCandidates(draft, userId);
};

const upsertShare = ({ draftId, recipientId, sharedByUserId, comment }, transaction) =>
  sequelize.query(
    `MERGE InvoiceDraftShares AS target
     USING (SELECT :draftId AS DraftID, :recipientId AS UserID) AS source
       ON target.DraftID = source.DraftID AND target.UserID = source.UserID
     WHEN MATCHED THEN UPDATE SET SharedByUserID = :sharedByUserId, Comment = :comment, SharedAt = GETDATE()
     WHEN NOT MATCHED THEN INSERT (DraftID, UserID, SharedByUserID, Comment) VALUES (:draftId, :recipientId, :sharedByUserId, :comment);`,
    { replacements: { draftId, recipientId, sharedByUserId, comment }, transaction }
  );

// Values of the "draft_shared" Email Template (Main Admin > Email Templates).
const buildShareMailVars = ({ draft, sharedByName, comment }) => ({
  sharedByName,
  draftTitle: draft.Title,
  draftKind: draft.DraftType === DRAFT_TYPES.EDIT ? "changes to existing invoice(s)" : "new invoice(s)",
  comment: comment || "",
  link: `${CLIENT_URL}${DRAFT_PAGE_PATHS[draft.DraftType] || DRAFT_PAGE_PATHS[DRAFT_TYPES.ADD]}?draftId=${draft.DraftID}`,
});

// Mails each recipient; returns the failures instead of throwing, because
// the share itself is already saved.
const mailShareRecipients = async ({ recipients, draft, sharedByName, comment }) => {
  const failures = [];
  for (const recipient of recipients.filter((user) => user.Email)) {
    try {
      await sendTemplatedEmail("draft_shared", {
        to: recipient.Email,
        vars: buildShareMailVars({ draft, sharedByName, comment }),
      });
    } catch (error) {
      console.error("Draft share mail failed:", error);
      failures.push(`${recipient.Email}: ${error.message}`);
    }
  }
  return failures;
};

/**
 * Shares a draft with other users: they can then open, edit, save and
 * submit it. Each of them gets an in-app notification and a mail with the
 * comment.
 *
 * @returns {Promise<{ sharedWith: string[], mailFailures: string[] }>}
 */
const shareDraft = async ({ user, draftId, userIds, comment }) => {
  const draft = await findAccessibleDraft(user.UserID, draftId);
  const requestedIds = uniqueIds(Array.isArray(userIds) ? userIds : []);
  if (!requestedIds.length) throw badRequest("Select at least one user to share the draft with.");

  const candidates = await findShareCandidates(draft, user.UserID);
  const recipients = candidates.filter((candidate) => requestedIds.includes(Number(candidate.UserID)));
  if (recipients.length !== requestedIds.length) {
    throw badRequest("One or more selected users are inactive or cannot access the location of this draft.");
  }

  const cleanComment = String(comment || "").trim().slice(0, MAX_SHARE_COMMENT_LENGTH) || null;
  const sharedByName = user.FullName || user.Email || `User #${user.UserID}`;
  await sequelize.transaction(async (transaction) => {
    for (const recipient of recipients) {
      await upsertShare({ draftId: draft.DraftID, recipientId: recipient.UserID, sharedByUserId: user.UserID, comment: cleanComment }, transaction);
    }
    await notificationService.notify({
      type: NOTIFICATION_TYPE_DRAFT_SHARED,
      userIds: recipients.map((recipient) => recipient.UserID),
      message: `${sharedByName} shared the draft "${draft.Title}" with you${cleanComment ? `: ${cleanComment}` : "."}`,
    }, transaction);
  });

  const mailFailures = await mailShareRecipients({ recipients, draft, sharedByName, comment: cleanComment });
  return { sharedWith: recipients.map((recipient) => recipient.FullName), mailFailures };
};

module.exports = {
  listDrafts,
  getDraft,
  saveDraft,
  deleteDraft,
  getDraftFile,
  getShareCandidates,
  shareDraft,
};
