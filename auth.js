// ══════════════════════════════════════════════════════════
//  auth.js — Authentication client for the DEMS backend JWT API
//  Talks to src/routes/auth.routes.js instead of local
//  SQLite/localStorage credentials.
//
//  TOKEN STRATEGY
//  ───────────────
//  • Access token lives ONLY in memory (module-level variable).
//    It is never written to localStorage/sessionStorage, so it
//    isn't exposed to XSS-readable storage.
//  • Refresh token is the HttpOnly `dems_refresh_token` cookie
//    the server sets on /auth/login, /auth/register,
//    /auth/login-otp/verify, /auth/google and /auth/refresh (see
//    auth.controller.js refreshCookieOptions()). This file never
//    reads/writes that cookie directly — it just sends
//    `credentials: 'include'` on every request so the browser
//    attaches/receives it.
//  • Because the access token is memory-only, it does NOT survive
//    a full page navigation (this app redirects with
//    `window.location.href` between pages). Every page must
//    therefore call `Auth.checkSession()` on load, which POSTs
//    /auth/refresh (cookie-authenticated) to mint a fresh access
//    token before deciding whether the user is logged in.
//
//  TENANT RESOLUTION
//  ───────────────────
//  tenant.middleware.js resolves the tenant from the
//  `X-Tenant-Slug` header, falling back to the default tenant if
//  the header is absent. This client does not know a tenant slug
//  (nothing in public/ currently stores one), so it deliberately
//  omits the header and lets the backend's default-tenant
//  fallback apply — this is NOT a guess/hardcode, it's relying on
//  the fallback the middleware itself is designed to provide. If
//  DEMS becomes genuinely multi-tenant, a slug will need to come
//  from somewhere (subdomain, a config file, etc.) and be added
//  to `TENANT_SLUG` below and the `X-Tenant-Slug` header.
// ══════════════════════════════════════════════════════════

const Auth = (() => {

  const API_PREFIX = '/api/v1';
  const TENANT_SLUG = null; // see "TENANT RESOLUTION" note above

  // In-memory only — intentionally NOT persisted anywhere.
  let accessToken = null;
  let currentUser = null;

  // ── Low-level fetch wrapper ─────────────────────────────
  async function apiFetch(path, { method = 'GET', body, auth = false } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (TENANT_SLUG) headers['X-Tenant-Slug'] = TENANT_SLUG;
    if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;

    let res;
    try {
      res = await fetch(API_PREFIX + path, {
        method,
        headers,
        credentials: 'include', // send/receive the HttpOnly refresh cookie
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (networkErr) {
      return {
        ok: false,
        status: 0,
        data: null,
        error: 'Network error — could not reach the server. Check your connection and try again.',
      };
    }

    let data = null;
    try {
      data = await res.json();
    } catch {
      // Non-JSON or empty body (e.g. some error responses) — leave data null.
    }

    if (res.ok) {
      return { ok: true, status: res.status, data, error: null };
    }
    return { ok: false, status: res.status, data, error: mapErrorMessage(res.status, data) };
  }

  function mapErrorMessage(status, data) {
    const serverMsg = data?.message || data?.error;

    if (status === 400) {
      // Zod validation errors surfaced by the `validate` middleware.
      const fieldErrors = data?.errors || data?.data;
      if (fieldErrors && typeof fieldErrors === 'object') {
        const firstKey = Object.keys(fieldErrors)[0];
        const firstVal = fieldErrors[firstKey];
        const firstMsg = Array.isArray(firstVal) ? firstVal[0] : firstVal;
        if (firstMsg) return String(firstMsg);
      }
      return serverMsg || 'Please check the information you entered.';
    }
    if (status === 401) return serverMsg || 'Invalid email or password.';
    if (status === 403) return serverMsg || 'Your account has been deactivated. Contact an administrator.';
    if (status === 404) return serverMsg || 'Account not found.';
    if (status === 409) return serverMsg || 'An account with this email already exists.';
    if (status === 423) return serverMsg || 'Account temporarily locked. Please try again later.';
    if (status === 429) return serverMsg || 'Too many attempts. Please wait a moment and try again.';
    if (status >= 500) return serverMsg || 'Server error. Please try again shortly.';
    return serverMsg || 'Something went wrong. Please try again.';
  }

  function applyLoginResult(result) {
    if (result.ok) {
      accessToken = result.data?.data?.accessToken ?? result.data?.accessToken ?? null;
      currentUser = result.data?.data?.user ?? result.data?.user ?? null;
    }
    return result;
  }

  return {

    // ── REGISTER — POST /auth/register ──────────────────────
    // Body shape per auth.validator.js#registerSchema: { fullName, email, password }
    // Logs the new user straight in (server returns the same token/user shape as login).
    async register(fullName, email, password) {
      const result = await apiFetch('/auth/register', {
        method: 'POST',
        body: { fullName, email, password },
      });
      return applyLoginResult(result);
    },

    // ── LOGIN — POST /auth/login ────────────────────────────
    // Body shape per auth.validator.js#loginSchema: { email, password }
    async login(email, password) {
      const result = await apiFetch('/auth/login', { method: 'POST', body: { email, password } });
      return applyLoginResult(result);
    },

    // ── Email-OTP login (Phase 8) ───────────────────────────
    async requestLoginOtp(email) {
      return apiFetch('/auth/login-otp/request', { method: 'POST', body: { email } });
    },
    async verifyLoginOtp(email, code) {
      const result = await apiFetch('/auth/login-otp/verify', { method: 'POST', body: { email, code } });
      return applyLoginResult(result);
    },

    // ── Google Sign-In (Phase 8) ────────────────────────────
    async loginWithGoogle(idToken) {
      const result = await apiFetch('/auth/google', { method: 'POST', body: { idToken } });
      return applyLoginResult(result);
    },

    // ── Forgot password / OTP reset (Phase 8) ───────────────
    async requestPasswordReset(email) {
      return apiFetch('/auth/password-reset/request', { method: 'POST', body: { email } });
    },
    async resetPassword(email, code, newPassword) {
      return apiFetch('/auth/password-reset/verify', { method: 'POST', body: { email, code, newPassword } });
    },

    // ── CHANGE PASSWORD — POST /auth/change-password (protected) ──
    // On success the server rotates every session (incl. this one),
    // so we apply the fresh accessToken/user just like a fresh login —
    // no extra refresh() round-trip needed, and the caller stays
    // logged in on this device.
    async changePassword(currentPassword, newPassword) {
      const result = await apiFetch('/auth/change-password', {
        method: 'POST',
        auth: true,
        body: { currentPassword, newPassword },
      });
      return applyLoginResult(result);
    },

    // ── LOGOUT — POST /auth/logout (protected) ──────────────
    async logout() {
      if (accessToken) {
        await apiFetch('/auth/logout', { method: 'POST', auth: true });
      }
      accessToken = null;
      currentUser = null;
      window.location.href = 'login.html';
    },

    // ── REFRESH — POST /auth/refresh ────────────────────────
    // Cookie-authenticated, no body. Mints a new access token into memory.
    async refresh() {
      const result = await apiFetch('/auth/refresh', { method: 'POST' });
      if (result.ok) {
        accessToken = result.data?.data?.accessToken ?? result.data?.accessToken ?? null;
        return true;
      }
      accessToken = null;
      return false;
    },

    // ── ME — GET /auth/me (protected) ───────────────────────
    async me() {
      const result = await apiFetch('/auth/me', { method: 'GET', auth: true });
      if (result.ok) {
        currentUser = result.data?.data?.user ?? result.data?.user ?? null;
      }
      return result;
    },

    // ── SESSION CHECK ────────────────────────────────────────
    // Call on every page load in place of the old synchronous checkSession().
    // Tries to mint a fresh access token from the refresh cookie, then
    // confirms it by fetching /auth/me. Returns the user object, or null.
    async checkSession() {
      const refreshed = await this.refresh();
      if (!refreshed) return null;

      const meResult = await this.me();
      if (!meResult.ok) {
        accessToken = null;
        currentUser = null;
        return null;
      }
      return currentUser;
    },

    // ── Guard for protected pages ───────────────────────────
    async requireAuth() {
      const user = await this.checkSession();
      if (!user) {
        window.location.href = 'login.html';
        return null;
      }
      return user;
    },

    getAccessToken() {
      return accessToken;
    },
    getCurrentUser() {
      return currentUser;
    },
  };

})();