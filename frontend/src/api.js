// =====================================================================================
// frontend/src/api.js
// -------------------------------------------------------------------------------------
// The only module that talks to the PHP backend. Every call is
//   fetch(VITE_API_BASE + route)  e.g.  /api/index.php?meowlog_route=posts/12
// with credentials: 'include' (the session cookie), JSON bodies and, for anything that
// changes data, the X-CSRF-Token header the API asked for. A failed call always throws
// an ApiError carrying a sentence the pages can show straight away.
// =====================================================================================

const API_BASE = import.meta.env.VITE_API_BASE || '/api/index.php?meowlog_route=';

/** Error type with the HTTP status attached, so pages can react to 401/403/404. */
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// The CSRF token is handed to us by GET session / login / register and reused for the
// rest of the visit. Keeping it here (module scope) means no page has to pass it around.
let csrfToken = null;

/** Lets App.jsx keep the token in step after a login, register or logout. */
export function setCsrfToken(token) {
  csrfToken = token || null;
}

/** Fetches a fresh token if we do not have one yet (page opened with a stale module). */
async function ensureCsrfToken() {
  if (!csrfToken) {
    const session = await send('session');
    csrfToken = session.csrfToken;
  }
  return csrfToken;
}

/** Performs one API request and returns the decoded JSON payload. */
async function send(route, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  const options = { method, credentials: 'include', headers };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  if (method !== 'GET') {
    headers['X-CSRF-Token'] = await ensureCsrfToken();
  }

  let response;
  try {
    response = await fetch(API_BASE + route, options);
  } catch {
    // fetch itself failed: no connection, or the API is not running.
    throw new ApiError('The server could not be reached, so the request did not happen.', 0);
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload && payload.error ? payload.error : `The server answered with status ${response.status}.`;
    throw new ApiError(message, response.status);
  }

  // Any response that carries a token is authoritative (login rotates the session).
  if (payload && payload.csrfToken) {
    csrfToken = payload.csrfToken;
  }

  return payload;
}

// --- the routes of the API, one small function each ----------------------------------

export function getSession() {
  return send('session');
}

export function register(username, email, password) {
  return send('register', { method: 'POST', body: { username, email, password } });
}

export function login(email, password) {
  return send('login', { method: 'POST', body: { email, password } });
}

export async function logout() {
  let payload = null;
  try {
    payload = await send('logout', { method: 'POST' });
  } finally {
    // Review 2026-12-01 follow-up: the sweep lives in `finally`, so it still
    // runs when the server answer is a 401 (session already expired) or the
    // call fails outright - the draft keys are local, clearing them never
    // depends on the server agreeing.
    csrfToken = null; // the session is gone; the next call fetches a new token
    // Review 2026-12-01, task 8: autosaved drafts used to be shared by every
    // account on one computer (the key was just "meowlog-draft-timeline"), so
    // user B reopened user A's unsent text after a sign-out. The composer keys
    // now carry the owner id, and signing out also sweeps every draft key here,
    // so nothing is left on a shared machine either way.
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('meowlog-draft-')) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      /* storage blocked (private mode) - nothing to clear anyway */
    }
  }
  return payload;
}

export function changePassword(currentPassword, newPassword, code) {
  return send('password', { method: 'POST', body: { currentPassword, newPassword, code } });
}

/** The 6-digit code that unlocks a password change (goes to the account's address). */
export function sendPasswordCode() {
  return send('password/send-code', { method: 'POST', body: {} });
}

/** Redeem the signup code: this is what switches a new account on. */
export function verifyEmail(email, code) {
  return send('email/verify', { method: 'POST', body: { email, code } });
}

/** A fresh signup code for an account that is still waiting. */
export function resendCode(email) {
  return send('email/resend', { method: 'POST', body: { email } });
}

/**
 * Two-factor sign-in (v10): login() answering { twoFactorRequired: true } means a
 * 6-digit code is on its way; this redeems it and only then opens the session.
 */
export function verifyTwoFactor(email, code) {
  return send('two-factor/verify', { method: 'POST', body: { email, code } });
}

/** The /settings switch: flips two-factor sign-in for the signed-in account.
 *  Turning it OFF is a security downgrade, so the API also wants currentPassword. */
export function setTwoFactor(enabled, currentPassword = '') {
  return send('two-factor', { method: 'POST', body: { enabled, currentPassword } });
}

/**
 * One page of the timeline. Passing { before, beforeId } asks for the page older
 * than that post (the cursor), which is how "Older posts" works; passing q runs
 * a search instead. hasOlder tells the page whether another cursor page exists.
 */
export async function getPosts({ before = null, beforeId = null, q = null, scope = null } = {}) {
  let route = 'posts';
  const params = [];
  if (q) params.push('q=' + encodeURIComponent(q));
  if (scope) params.push('scope=' + encodeURIComponent(scope));
  if (before && beforeId) {
    params.push('before=' + encodeURIComponent(before));
    params.push('before_id=' + encodeURIComponent(String(beforeId)));
  }
  if (params.length) route += '&' + params.join('&');

  const payload = await send(route);
  return { posts: payload.posts, hasOlder: payload.hasOlder === true };
}

/**
 * One page of a hashtag timeline (GET tags/{tag}). Tags are derived from post
 * text by the server; the answer has the same shape as the plain timeline, so
 * "Older posts" reuses the same cursor through getPosts().
 */
export async function getTagPosts(tag, { before = null, beforeId = null } = {}) {
  let route = 'tags/' + encodeURIComponent(tag);
  if (before && beforeId) {
    route += '&before=' + encodeURIComponent(before) + '&before_id=' + String(beforeId);
  }
  const payload = await send(route);
  return { posts: payload.posts, hasOlder: payload.hasOlder === true, tag: payload.tag };
}

export async function getPost(id) {
  const payload = await send(`posts/${encodeURIComponent(id)}`);
  return payload.post;
}

export async function createPost(content) {
  const payload = await send('posts', { method: 'POST', body: { content } });
  return payload.post;
}

export async function updatePost(id, content) {
  const payload = await send(`posts/${encodeURIComponent(id)}`, { method: 'PUT', body: { content } });
  return payload.post;
}

export async function getComments(postId) {
  const payload = await send(`posts/${encodeURIComponent(postId)}/comments`);
  return payload.comments;
}

export async function addComment(postId, content) {
  const payload = await send(`posts/${encodeURIComponent(postId)}/comments`, { method: 'POST', body: { content } });
  return payload;
}

export async function deleteComment(postId, commentId) {
  return send(`posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
}

/** Password reset by e-mail: both calls are public (no session needed). */
export async function requestPasswordReset(email) {
  return send('password/forgot', { method: 'POST', body: { email } });
}

export async function completePasswordReset(token, newPassword) {
  return send('password/reset', { method: 'POST', body: { token, newPassword } });
}

/** Like / unlike: the answer carries the fresh count, so the card updates without a reload. */
export async function likePost(postId) {
  return send(`posts/${encodeURIComponent(postId)}/like`, { method: 'POST' });
}

export async function unlikePost(postId) {
  return send(`posts/${encodeURIComponent(postId)}/like`, { method: 'DELETE' });
}

export function deletePost(id) {
  return send(`posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function getUser(username) {
  return send(`users/${encodeURIComponent(username)}`);
}

// --- the social layer (trending, mentions bell, follow graph) -------------------------

/** The weekly hot tags for the timeline row: [{tag, uses}], at most five. */
export async function getTrending() {
  const payload = await send('trending');
  return payload.tags;
}

/** The signed-in inbox; delivering the page marks the rows read on the server. */
export async function getNotifications() {
  const payload = await send('notifications');
  return payload.notifications;
}

export function followUser(username) {
  return send(`users/${encodeURIComponent(username)}/follow`, { method: 'POST' });
}

export function unfollowUser(username) {
  return send(`users/${encodeURIComponent(username)}/follow`, { method: 'DELETE' });
}

export async function getFollowGraph(username, direction) {
  const payload = await send(`users/${encodeURIComponent(username)}/${direction}`);
  return payload[direction];
}

/** MeowAssist (issue #20): returns {mode, subject, text}. Server enforces
 *  sign-in + CSRF + a per-account rate limit; the answer is plain text. */
export async function runAssist(mode, content = '') {
  const payload = await send('assist', { method: 'POST', body: { mode, content } });
  return payload.assist;
}

// --- the admin namespace (the server answers 403 unless the session is a moderator) --

export async function getAdminPosts() {
  const payload = await send('admin/posts');
  return { posts: payload.posts, counts: payload.counts };
}

export function setPostStatus(id, status) {
  return send(`admin/posts/${encodeURIComponent(id)}/status`, { method: 'PUT', body: { status } });
}

export function adminDeletePost(id) {
  return send(`admin/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
