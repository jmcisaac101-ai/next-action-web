// Sign-in with Google and syncing through Supabase. The merge rules are in sync-core.js; this file does the network,
// the storage and the timing.
import * as M from "./model.js";
import * as R from "./store.js";
import { S } from "./store.js";
import * as Y from "./sync-core.js";
import { freshData, keepMode } from "./modes.js";

// Publishable keys are meant to be public: the database only shows each signed-in person their own rows.
const PROJECTS = {
  live: { url: "https://zskhlcehhppzefcpsmxz.supabase.co", key: "sb_publishable_7rrFB3LzG4VnxDNcBVKIHA_GjNgWD6-" },
  test: { url: "https://snadkerrhlxgvghyrpws.supabase.co", key: "sb_publishable_kgwym2kaw_nQEfUAOVcfKQ_QoyREr54" },
};
const MODE_KEY = "nextaction.sync.mode";
const SESSION_KEY = "nextaction.sync.session";
const VERIFIER_KEY = "nextaction.sync.verifier";
const BEFORE_KEY = "nextaction.sync.before";
const PUSH_DELAY = 3000;
const BATCH = 500;

/** Syncing goes to the live project unless this browser was opened with ?sync=test or ?sync=off. ?sync=live goes back. */
const savedMode = () => { const m = read(MODE_KEY); return m === "off" ? null : PROJECTS[m] ? m : "live"; };

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

/** What the Account section in Settings shows. `ask` is set when someone else's lists are already on this device. */
export const sync = { mode: null, session: null, busy: false, error: null, lastSync: null, ask: false };

export const signedIn = () => !!sync.session;
export const beforeCopy = () => { try { return localStorage.getItem(BEFORE_KEY); } catch { return null; } };

class SignedOut extends Error {}

async function call(path, body, token) {
  const p = PROJECTS[sync.mode];
  let r;
  try {
    r = await fetch(p.url + path, {
      method: "POST", body: JSON.stringify(body),
      headers: { apikey: p.key, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch { throw new Error("No connection. Your changes are saved here and will sync later."); }
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  if (r.ok) return json;
  throw Object.assign(new Error(json?.message || json?.msg || json?.error_description || `The sync server answered ${r.status}.`), { status: r.status });
}

// ---------- signing in ----------

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function signIn() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  write(VERIFIER_KEY, verifier);
  location.assign(`${PROJECTS[sync.mode].url}/auth/v1/authorize?` + new URLSearchParams({
    provider: "google", redirect_to: location.origin + location.pathname, code_challenge: challenge, code_challenge_method: "s256",
  }));
}

function keepSession(t) {
  sync.session = { access: t.access_token, refresh: t.refresh_token, expires: Date.now() + (t.expires_in ?? 3600) * 1000, userId: t.user.id, email: t.user.email ?? "" };
  write(SESSION_KEY, sync.session);
}

/** Google sends you back with ?code=, which is swapped for a session. */
async function finishSignIn(code) {
  const verifier = read(VERIFIER_KEY);
  write(VERIFIER_KEY, null);
  if (!verifier) return;
  keepSession(await call("/auth/v1/token?grant_type=pkce", { auth_code: code, code_verifier: verifier }));
}

async function token(force = false) {
  // Another tab may have renewed it already.
  const saved = read(SESSION_KEY);
  if (saved?.userId === sync.session?.userId) sync.session = saved;
  if (!sync.session) throw new SignedOut();
  if (!force && sync.session.expires - Date.now() > 60_000) return sync.session.access;
  try { keepSession(await call("/auth/v1/token?grant_type=refresh_token", { refresh_token: sync.session.refresh })); }
  catch (e) {
    if (e.status >= 400 && e.status < 500 && e.status !== 429) {
      sync.session = null; write(SESSION_KEY, null);
      throw new SignedOut("Please sign in again to keep syncing. Your lists are still here.");
    }
    throw e;
  }
  return sync.session.access;
}

/** No lists, in the mode this device was in. */
const emptied = () => keepMode({ ...M.emptyData(), onboarded: true }, S.data);

/** Signs out here. The lists stay unless `remove` is set; then only the copy in the account is left. */
export async function signOut(remove) {
  if (remove) {
    await run();
    if (sync.error || Y.diff(M.dataToJson(S.data), S.sync.state).length) {
      sync.error = "Some changes haven't synced yet, so nothing was removed. Try again when you're online.";
      R.changed();
      return;
    }
  }
  const access = sync.session?.access;
  sync.session = null; sync.error = null; sync.ask = false;
  write(SESSION_KEY, null);
  if (remove) { write(BEFORE_KEY, null); R.replaceData(emptied(), null); }
  R.changed();
  if (access) call("/auth/v1/logout?scope=local", {}, access).catch(() => {});
}

/** The answer when this device holds lists from another account: add them to this one, or start from this account's lists only. */
export function answerOwner(combine) {
  if (!keepBefore()) { sync.error = NO_ROOM; R.changed(); return; }
  sync.ask = false;
  R.replaceData(combine ? S.data : emptied(), { userId: sync.session.userId, state: Y.emptyState() });
  run();
}

/** Saves a copy of the lists before they are first combined with an account's. */
const keepBefore = () => !(S.data.items.length || S.data.projects.length) || write(BEFORE_KEY, M.dataToJson(S.data));
const NO_ROOM = "There isn't room on this device to keep a backup first. Export one, then clear some space.";

// ---------- syncing ----------

let again = false;

export async function run() {
  if (!sync.mode || !sync.session) return;
  sync.ask = !!S.sync && S.sync.userId !== sync.session.userId;
  if (sync.ask) { R.changed(); return; }
  if (sync.busy) { again = true; return; }
  sync.busy = true; sync.error = null; again = false;
  R.changed();
  try {
    if (!S.sync) {
      if (!keepBefore()) throw new Error(NO_ROOM);
      R.replaceData(S.data, { userId: sync.session.userId, state: Y.emptyState() });
    }
    for (let round = 0; round < 100; round++) {
      const { state } = S.sync;
      const sent = state.joined ? Y.diff(M.dataToJson(S.data), state).slice(0, BATCH) : [];
      const body = { p_since: state.rev, p_changes: sent };
      let reply;
      try { reply = await call("/rest/v1/rpc/sync_records", body, await token()); }
      catch (e) { if (e.status !== 401) throw e; reply = await call("/rest/v1/rpc/sync_records", body, await token(true)); }
      if (!sync.session || !S.sync) return;
      // The lists may have changed while waiting, so the reply is merged into what is here now.
      const out = Y.apply(M.dataToJson(S.data), S.sync.state, sent, reply, M.dataToJson(freshData()));
      R.replaceData(M.surfaceTickler(keepMode(M.dataFromJson(out.doc), S.data)), { ...S.sync, state: out.state });
      if (!Y.diff(M.dataToJson(S.data), out.state).length) break;
    }
    sync.lastSync = Date.now();
  } catch (e) {
    sync.error = e.message || "Something went wrong while syncing.";
  } finally {
    sync.busy = false;
    R.changed();
  }
  if (again && !sync.error) soon();
}

let timer = null;
function soon() { clearTimeout(timer); timer = setTimeout(run, PUSH_DELAY); }

/** Starts syncing. Nothing is sent anywhere until someone signs in. */
export async function initSync() {
  const q = new URLSearchParams(location.search);
  const asked = q.get("sync");
  if (asked === "off" || PROJECTS[asked]) {
    // The two projects have separate accounts, so changing between them signs out.
    if (savedMode() !== (asked === "off" ? null : asked)) { write(SESSION_KEY, null); if (S.sync) R.replaceData(S.data, null); }
    write(MODE_KEY, asked);
  }
  sync.mode = savedMode();
  const code = q.get("code"), problem = q.get("error_description");
  if (asked || code || problem) history.replaceState(history.state, "", location.pathname);
  if (!sync.mode) return;
  sync.session = read(SESSION_KEY);
  R.onSave(() => { if (sync.session) soon(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run(); });
  window.addEventListener("online", () => run());
  if (problem) sync.error = problem;
  if (code) { try { await finishSignIn(code); } catch (e) { sync.error = `Couldn't sign in: ${e.message}`; } }
  R.changed();
  if (!problem) await run();
}
