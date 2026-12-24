// Auto-save of the Add / Edit Invoice page as a draft, so typed data is
// never lost (same idea as Travel Desk's BookTravel):
//
//  - every change      -> a copy in localStorage (survives a power cut / crash
//                         with no network call at all);
//  - 5 s after typing  -> silent save to the server (files included);
//  - tab hidden        -> immediate save (visibilitychange is the last event
//                         that reliably fires before a laptop sleeps / shuts
//                         down or a mobile tab is killed);
//  - refresh / close   -> pagehide + beforeunload send the form as JSON with
//                         fetch keepalive (files already in the draft are
//                         kept by key; new files cannot ride along);
//  - in-app navigation -> save on unmount (the app keeps running, so files
//                         are uploaded too).
//
// One draft per page session: the first save creates it, later saves update
// it. A random autosaveKey inside the draft makes a repeated create (e.g. a
// keepalive save whose answer never arrived) update the same draft.
import { useCallback, useEffect, useRef, useState } from "react";
import { deleteInvoiceDraft, getInvoiceDraft, saveInvoiceDraft, saveInvoiceDraftJson } from "../services/invoiceDraftService";
import { listMissingDraftFiles, rememberDraftFiles } from "../utils/invoiceDraft";
import { getStoredAuth } from "../utils/storage";

export const AUTOSAVE_DELAY_MS = 5000;
const RETRY_DELAY_MS = 30000;
const LOCAL_PREFIX = "freight.invoiceAutosave.v1";
// Local copies older than this are ignored and removed.
const LOCAL_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const AUTOSAVE_STATUS = {
  IDLE: "idle",
  PENDING: "pending",
  SAVING: "saving",
  SAVED: "saved",
  OFFLINE: "offline",
  ERROR: "error",
  CONFLICT: "conflict",
};

const MODE = { ACTIVE: "active", PAUSED: "paused", STOPPED: "stopped", CONFLICT: "conflict" };

// --- helpers -----------------------------------------------------------

// Stable text of the form state; files count by name / size / date.
const snapshotOf = (value) =>
  JSON.stringify(value ?? null, (key, entry) =>
    (typeof Blob !== "undefined" && entry instanceof Blob ? `file:${entry.name || ""}:${entry.size}:${entry.lastModified || ""}` : entry));

const hashOf = (text) => {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = ((hash * 33) ^ text.charCodeAt(index)) >>> 0;
  return `${hash.toString(36)}-${text.length.toString(36)}`;
};

const newAutosaveKey = () =>
  (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

export const draftVersionOf = (draft) => draft?.UpdatedAt || draft?.CreatedAt || null;

const sameVersion = (a, b) => Boolean(a && b) && new Date(a).getTime() === new Date(b).getTime();

const localKey = (scope) => `${LOCAL_PREFIX}:${getStoredAuth()?.user?.UserID ?? "anon"}:${scope}`;

const safeStorage = (action) => {
  try {
    return action(window.localStorage);
  } catch {
    return null; // private mode / quota full: the server save still runs
  }
};

/** The local copy of a page scope (e.g. "ADD", "EDIT:12,15"), or null. */
export const readLocalDraft = (scope) => {
  if (!scope) return null;
  const entry = safeStorage((storage) => JSON.parse(storage.getItem(localKey(scope)) || "null"));
  if (!entry?.draft?.page) return null;
  if (Date.now() - Number(entry.savedAt || 0) > LOCAL_MAX_AGE_MS) {
    safeStorage((storage) => storage.removeItem(localKey(scope)));
    return null;
  }
  return entry;
};

const removeLocalDraft = (scope) => scope && safeStorage((storage) => storage.removeItem(localKey(scope)));

/** Removes local copies that belong to a deleted draft. */
export const forgetLocalDraftCopies = (draftId) =>
  safeStorage((storage) => {
    const keys = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(`${LOCAL_PREFIX}:`)) keys.push(key);
    }
    keys.forEach((key) => {
      try {
        if (Number(JSON.parse(storage.getItem(key) || "null")?.draftId) === Number(draftId)) storage.removeItem(key);
      } catch {
        storage.removeItem(key);
      }
    });
  });

const isGoneError = (error) => [403, 404].includes(error?.response?.status);

/**
 * Picks what to show when a page opens: the server draft, or the local copy
 * when it holds changes the server never got. The server copy wins when it
 * is the same or was changed (by someone else) after the local copy's last
 * sync. requestedDraftId: a draft opened on purpose (Saved Drafts, mail
 * link); the local copy is only used when it belongs to that draft.
 *
 * @returns {Promise<null | { page, fileIndex, fileDraftId, draftId, version, autosaveKey,
 *   autoCreated, synced, source: 'server'|'local', serverWasNewer, missingFiles: string[] }>}
 */
export const resolveDraftRestore = async ({ local, requestedDraftId = null, serverDraft = null }) => {
  const targetId = requestedDraftId ? Number(requestedDraftId) : Number(local?.draftId) || null;
  let server = serverDraft;
  let unreachable = false;
  if (!server && targetId) {
    try {
      server = await getInvoiceDraft(targetId);
    } catch (error) {
      if (requestedDraftId) throw error;
      unreachable = !isGoneError(error);
    }
  }
  const localApplies = Boolean(local) && (!requestedDraftId || Number(local.draftId) === Number(requestedDraftId));

  const fromServer = (extra = {}) => ({
    page: server.page || {},
    fileIndex: server.files || {},
    fileDraftId: server.DraftID,
    draftId: server.DraftID,
    version: draftVersionOf(server),
    autosaveKey: server.page?.autosaveKey || newAutosaveKey(),
    autoCreated: localApplies ? Boolean(local.autoCreated) : false,
    synced: true,
    source: "server",
    serverWasNewer: false,
    missingFiles: listMissingDraftFiles(server.page),
    ...extra,
  });
  const fromLocal = () => ({
    page: local.draft.page,
    fileIndex: server?.files || {},
    fileDraftId: server?.DraftID ?? null,
    draftId: server?.DraftID ?? null,
    version: server ? draftVersionOf(server) : null,
    autosaveKey: local.draft.page.autosaveKey || newAutosaveKey(),
    autoCreated: Boolean(local.autoCreated),
    synced: false,
    source: "local",
    serverWasNewer: false,
    missingFiles: listMissingDraftFiles(local.draft.page),
  });

  if (!localApplies) return server ? fromServer() : null;
  if (unreachable) {
    // Server not reachable: show the local copy, but save it as a new draft
    // so the stored draft (and its attachments) is never overwritten blind.
    return { ...fromLocal(), autosaveKey: newAutosaveKey(), autoCreated: true };
  }
  if (!server) {
    // The draft was deleted (or never reached the server). A copy that was
    // fully saved belonged to a draft someone deleted on purpose.
    return local.draftId && local.synced ? null : fromLocal();
  }
  if (local.synced || server.page?.revision === local.revision) return fromServer();
  if (sameVersion(draftVersionOf(server), local.version)) return fromLocal();
  return fromServer({ serverWasNewer: true });
};

// --- hook --------------------------------------------------------------

/**
 * @param {object} options
 * @param {string|null} options.scope      what the page edits ("ADD", "EDIT:<ids>"); null = not known yet
 * @param {boolean} options.ready          false while the page loads / restores
 * @param {*} options.state                form state; any change of it is a change to save
 * @param {boolean} options.isMeaningful   false for a blank form (never auto-saved)
 * @param {Function} options.serialize     ({ draftId, jsonOnly }) => { draft, files, notUploaded }
 * @param {Function} options.onDraftIdChange (draftId|null) => void
 */
const useDraftAutosave = ({ scope, ready, state, isMeaningful, serialize, onDraftIdChange }) => {
  const [status, setStatus] = useState({ state: AUTOSAVE_STATUS.IDLE, at: null });
  const [conflict, setConflict] = useState(null);

  const snap = snapshotOf(state);
  const latest = useRef({});
  latest.current = { snap, revision: hashOf(snap), meaningful: Boolean(isMeaningful), ready: Boolean(ready && scope), scope, serialize, onDraftIdChange };

  const session = useRef({
    generation: 0,
    mode: MODE.ACTIVE,
    draftId: null,
    version: null,
    autosaveKey: newAutosaveKey(),
    autoCreated: false,
    lastSavedSnap: null,
    baselinePending: false,
    wroteLocal: false,
  });
  const chain = useRef(Promise.resolve());
  const debounceTimer = useRef(null);
  const retryTimer = useRef(null);
  const mounted = useRef(true);
  const unloadSent = useRef(false);

  const report = useCallback((next) => {
    if (mounted.current) setStatus(next);
  }, []);

  const setDraftId = (draftId) => {
    session.current.draftId = draftId ?? null;
    latest.current.onDraftIdChange?.(draftId ?? null);
  };

  const isDirty = () => latest.current.snap !== session.current.lastSavedSnap;

  const writeLocal = useCallback(() => {
    const s = session.current;
    const l = latest.current;
    if (!l.ready || !l.meaningful || s.mode === MODE.STOPPED) return;
    const { draft } = l.serialize({ draftId: s.draftId, jsonOnly: true });
    const entry = {
      savedAt: Date.now(),
      draftId: s.draftId,
      version: s.version,
      autoCreated: s.autoCreated,
      revision: l.revision,
      synced: l.snap === s.lastSavedSnap,
      draft: { ...draft, page: { ...draft.page, autosaveKey: s.autosaveKey, revision: l.revision } },
    };
    safeStorage((storage) => storage.setItem(localKey(l.scope), JSON.stringify(entry)));
    s.wroteLocal = true;
  }, []);

  // Builds the request from the current form; done when the save runs, so
  // a queued save always sends the newest state.
  const prepare = ({ jsonOnly = false, force = false } = {}) => {
    const s = session.current;
    const l = latest.current;
    const { draft, files, notUploaded = [] } = l.serialize({ draftId: s.draftId, jsonOnly });
    return {
      generation: s.generation,
      draftId: s.draftId,
      snap: l.snap,
      files,
      notUploaded,
      draft: {
        ...draft,
        baseUpdatedAt: force ? null : s.version,
        page: { ...draft.page, autosaveKey: s.autosaveKey, revision: l.revision },
      },
    };
  };

  const scheduleRetry = () => {
    clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => enqueue({}), RETRY_DELAY_MS);
  };

  const scheduleSave = () => {
    clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => enqueue({}), AUTOSAVE_DELAY_MS);
  };

  const applySaved = (saved, prepared, { manual }) => {
    const s = session.current;
    if (!saved?.DraftID || prepared.generation !== s.generation) return;
    if (!prepared.draftId) s.autoCreated = !manual;
    if (manual) s.autoCreated = false;
    s.version = draftVersionOf(saved);
    rememberDraftFiles(saved.DraftID, prepared.files);
    if (Number(s.draftId) !== Number(saved.DraftID)) setDraftId(saved.DraftID);
    // Files a JSON-only save could not carry still have to be uploaded.
    if (prepared.notUploaded.length === 0) s.lastSavedSnap = prepared.snap;
    else if (s.mode === MODE.ACTIVE) scheduleSave();
    writeLocal();
    report(isDirty() ? { state: AUTOSAVE_STATUS.PENDING, at: Date.now() } : { state: AUTOSAVE_STATUS.SAVED, at: Date.now() });
  };

  // Sends one prepared save. manual saves throw on failure; auto-saves
  // report through the status instead.
  const send = async (prepared, { manual = false, keepalive = false, retried = false } = {}) => {
    const s = session.current;
    if (prepared.generation !== s.generation && !manual) {
      // A save of an earlier session (flushed on reset / unmount): send it
      // as is, never touch the current session.
      await (prepared.files.length || !keepalive
        ? saveInvoiceDraft({ draftId: prepared.draftId, draft: prepared.draft, files: prepared.files })
        : saveInvoiceDraftJson({ draftId: prepared.draftId, draft: prepared.draft, keepalive })).catch(() => null);
      return null;
    }
    report({ state: AUTOSAVE_STATUS.SAVING, at: null });
    try {
      const saved = keepalive && prepared.files.length === 0
        ? await saveInvoiceDraftJson({ draftId: prepared.draftId, draft: prepared.draft, keepalive: true })
        : await saveInvoiceDraft({ draftId: prepared.draftId, draft: prepared.draft, files: prepared.files });
      clearTimeout(retryTimer.current);
      applySaved(saved, prepared, { manual });
      return saved;
    } catch (error) {
      if (prepared.generation !== s.generation) {
        if (manual) throw error;
        return null;
      }
      const httpStatus = error?.response?.status;
      if (httpStatus === 409) {
        s.mode = MODE.CONFLICT;
        clearTimeout(debounceTimer.current);
        if (mounted.current) setConflict(error.response.data?.data || {});
        report({ state: AUTOSAVE_STATUS.CONFLICT, at: null });
      } else if (isGoneError(error) && prepared.draftId && !retried) {
        // The draft was deleted or is no longer shared with this user:
        // keep the work in a new draft of their own.
        s.version = null;
        s.autoCreated = !manual;
        s.autosaveKey = newAutosaveKey();
        setDraftId(null);
        return send(prepare({ force: true }), { manual, retried: true });
      } else if (!error?.response) {
        report({ state: AUTOSAVE_STATUS.OFFLINE, at: null });
        scheduleRetry();
      } else {
        report({ state: AUTOSAVE_STATUS.ERROR, at: null, message: error.response.data?.message });
        scheduleRetry();
      }
      if (manual) throw error;
      return null;
    }
  };

  // Saves run one after another; each auto-save checks again whether there
  // is still anything to save when its turn comes.
  function enqueue({ manual = false, force = false, keepalive = false } = {}) {
    clearTimeout(debounceTimer.current);
    const run = chain.current.then(() => {
      const s = session.current;
      const l = latest.current;
      if (s.mode === MODE.STOPPED) return null;
      if (!manual && (s.mode !== MODE.ACTIVE || !l.ready || !l.meaningful || !isDirty())) return null;
      return send(prepare({ force }), { manual, keepalive });
    });
    chain.current = run.catch(() => null);
    return run;
  }

  // Saves the current state now, outside the normal turn order of a page
  // that is going away (reset / unmount): built immediately, sent after
  // the saves already queued.
  const flushNow = () => {
    const s = session.current;
    const l = latest.current;
    if (s.mode !== MODE.ACTIVE || !l.ready || !l.meaningful || !isDirty()) return;
    writeLocal();
    const prepared = prepare();
    chain.current = chain.current.then(() => send({ ...prepared, generation: -1 })).catch(() => null);
  };

  // --- change tracking -------------------------------------------------
  useEffect(() => {
    const s = session.current;
    const l = latest.current;
    if (!l.ready) return;
    unloadSent.current = false;
    if (s.baselinePending) {
      // First render of a restored / freshly loaded page: nothing to save.
      s.baselinePending = false;
      s.lastSavedSnap = l.snap;
      writeLocal();
      return;
    }
    if (!l.meaningful) {
      // The user cleared the form this session wrote: forget its copy.
      if (!s.draftId && s.wroteLocal) removeLocalDraft(l.scope);
      return;
    }
    writeLocal();
    if (!isDirty() || s.mode !== MODE.ACTIVE) return;
    report({ state: AUTOSAVE_STATUS.PENDING, at: null });
    scheduleSave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, ready, scope, isMeaningful]);

  // --- leave events ----------------------------------------------------
  useEffect(() => {
    mounted.current = true;

    // Refresh / close / navigation to another site: only a keepalive JSON
    // request survives. Files already in the draft are kept by key.
    const flushOnUnload = () => {
      const s = session.current;
      const l = latest.current;
      if (unloadSent.current || s.mode !== MODE.ACTIVE || !l.ready || !l.meaningful) return;
      writeLocal();
      if (!isDirty()) return;
      unloadSent.current = true;
      const prepared = prepare({ jsonOnly: true });
      saveInvoiceDraftJson({ draftId: prepared.draftId, draft: prepared.draft, keepalive: true })
        .then((saved) => applySaved(saved, prepared, { manual: false })) // only if the page stayed
        .catch(() => null);
    };

    const handleBeforeUnload = (event) => {
      const s = session.current;
      const l = latest.current;
      // Attachments picked in the last seconds are not uploaded yet and
      // cannot go with the closing request - let the browser ask.
      const pendingFiles = s.mode === MODE.ACTIVE && l.ready && l.meaningful
        && l.serialize({ draftId: s.draftId, jsonOnly: true }).notUploaded?.length > 0;
      flushOnUnload();
      if (pendingFiles) {
        event.preventDefault();
        event.returnValue = "";
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState !== "hidden") return;
      writeLocal();
      enqueue({ keepalive: true });
    };

    const handleOnline = () => enqueue({});
    const handlePageShow = () => {
      unloadSent.current = false;
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", flushOnUnload);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", flushOnUnload);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
      clearTimeout(debounceTimer.current);
      clearTimeout(retryTimer.current);
      // In-app navigation: the app keeps running, so a full save (files
      // included) still completes after the page is gone.
      flushNow();
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- actions for the page ---------------------------------------------

  /** The page now shows this draft (or a freshly loaded / restored state). */
  const adopt = useCallback(({ draftId = null, version = null, autosaveKey = null, autoCreated = false, synced = true } = {}) => {
    const s = session.current;
    clearTimeout(debounceTimer.current);
    s.generation += 1;
    s.mode = MODE.ACTIVE;
    s.version = version;
    s.autosaveKey = autosaveKey || newAutosaveKey();
    s.autoCreated = autoCreated;
    s.lastSavedSnap = null;
    s.baselinePending = synced;
    s.wroteLocal = false;
    setDraftId(draftId);
    if (mounted.current) setConflict(null);
    report(draftId && synced ? { state: AUTOSAVE_STATUS.SAVED, at: null } : { state: AUTOSAVE_STATUS.IDLE, at: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report]);

  /** A new, empty page session; pending changes of the old one are saved first. */
  const reset = useCallback(({ flush = true } = {}) => {
    if (flush) flushNow();
    removeLocalDraft(latest.current.scope);
    adopt({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adopt]);

  /** Manual "Save draft": always saves; throws on failure (409 also shows the conflict). */
  const saveNow = useCallback(({ force = false } = {}) => {
    const s = session.current;
    if (s.mode === MODE.CONFLICT && !force) {
      const error = new Error("This draft was changed by someone else. Choose how to continue first.");
      error.response = { status: 409, data: { message: error.message } };
      return Promise.reject(error);
    }
    if (s.mode === MODE.CONFLICT) s.mode = MODE.ACTIVE;
    return enqueue({ manual: true, force });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Before submitting: stop auto-saving and wait for running saves. Returns the draft id. */
  const beginSubmit = useCallback(async () => {
    const s = session.current;
    clearTimeout(debounceTimer.current);
    clearTimeout(retryTimer.current);
    if (s.mode !== MODE.STOPPED) s.mode = MODE.PAUSED;
    await chain.current;
    return s.draftId;
  }, []);

  /** After submitting: success ends auto-save for good; failure resumes it. */
  const endSubmit = useCallback((success) => {
    const s = session.current;
    if (success) {
      s.mode = MODE.STOPPED;
      removeLocalDraft(latest.current.scope);
      report({ state: AUTOSAVE_STATUS.IDLE, at: null });
      return;
    }
    s.mode = MODE.ACTIVE;
    if (isDirty() && latest.current.meaningful) scheduleSave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report]);

  /** Drops a restored entry: deletes the draft only when auto-save created it. */
  const discard = useCallback(async () => {
    const s = session.current;
    const { draftId, autoCreated } = s;
    s.mode = MODE.PAUSED;
    await chain.current;
    if (draftId && autoCreated) await deleteInvoiceDraft(draftId).catch(() => null);
    reset({ flush: false });
    return { deleted: Boolean(draftId && autoCreated) };
  }, [reset]);

  /**
   * Conflict with someone else's newer save of a shared draft:
   * "overwrite" saves this page over it, "copy" keeps this page as a new
   * draft of the user's own. ("Open their version" is done by the page,
   * which reloads the draft and calls adopt.)
   */
  const resolveConflict = useCallback((choice) => {
    const s = session.current;
    if (mounted.current) setConflict(null);
    s.mode = MODE.ACTIVE;
    if (choice === "copy") {
      s.version = null;
      s.autoCreated = false;
      s.autosaveKey = newAutosaveKey();
      setDraftId(null);
      return enqueue({ manual: true }).catch(() => null);
    }
    return enqueue({ manual: true, force: true }).catch(() => null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getDraftId = useCallback(() => session.current.draftId, []);

  return { status, conflict, adopt, reset, saveNow, beginSubmit, endSubmit, discard, resolveConflict, getDraftId };
};

export default useDraftAutosave;
