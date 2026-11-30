const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const BUILD_DEMO = import.meta.env.VITE_DEMO_MODE === 'true';
const DEMO_KEY = 'buglens.demo';

/** Demo mode is on when the app was built for it, or when the user chose it because no server was running. */
let runtimeDemo = (() => {
  try {
    return sessionStorage.getItem(DEMO_KEY) === '1';
  } catch {
    return false;
  }
})();
export const isDemo = () => BUILD_DEMO || runtimeDemo;
export const demoIsBuiltIn = () => BUILD_DEMO;
export function setDemo(on) {
  runtimeDemo = on;
  try {
    if (on) sessionStorage.setItem(DEMO_KEY, '1');
    else sessionStorage.removeItem(DEMO_KEY);
  } catch {
    /* storage unavailable: the choice lasts until reload */
  }
}

export const SERVER_DOWN =
  'The BugLens server is not running, so you cannot sign in yet. Start the backend (port 8080) and the AI service (port 8000), or explore the demo.';

const TOKEN_KEY = 'buglens.token';

// The token lives in memory and, when the browser allows it, in localStorage so a reload keeps you signed in.
// Embedded or private browsers can refuse storage; the in-memory copy keeps the session working there.
let memoryToken = null;
export const tokenStore = {
  get() {
    if (memoryToken) return memoryToken;
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token) {
    memoryToken = token;
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* storage unavailable: the session lasts until reload */
    }
  },
  clear() {
    memoryToken = null;
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  },
};

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function withQuery(path, params) {
  if (!params) return path;
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  ).toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * Calls the BugLens API. Errors become ApiError with the server's message,
 * and an expired session signs the user out everywhere via a window event.
 */
export async function request(method, path, { body, form, params } = {}) {
  const url = withQuery(path, params);
  if (isDemo()) {
    const { demoRequest } = await import('./demo.js');
    const token = tokenStore.get();
    try {
      return await demoRequest(method, url, body ?? form, token);
    } catch (err) {
      if (err?.status === 401 && token && !/^\/auth\/(login|register)/.test(path)) {
        tokenStore.clear();
        window.dispatchEvent(new Event('buglens:unauthorized'));
      }
      throw err;
    }
  }

  const headers = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(BASE + url, { method, headers, body: payload });
  } catch {
    throw new ApiError(SERVER_DOWN, 0);
  }
  if (res.status === 204) return null;

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  // An HTML page instead of JSON means /api is served by something other than BugLens (a static server, a preview
  // server without the proxy, a captive portal): the backend is not reachable from here.
  if (typeof data === 'string' && /^\s*</.test(data)) throw new ApiError(SERVER_DOWN, 0);
  if (!res.ok) {
    // A dev-server or nginx proxy answers 500/502/503/504 with no JSON when the backend is not running.
    const fromProxy = [502, 503, 504].includes(res.status) || (res.status === 500 && !(data && typeof data === 'object'));
    if (fromProxy) throw new ApiError(SERVER_DOWN, 0);
    if (res.status === 401 && token) {
      tokenStore.clear();
      window.dispatchEvent(new Event('buglens:unauthorized'));
    }
    const message = (data && typeof data === 'object' && data.message) || `Request failed (${res.status}).`;
    throw new ApiError(message, res.status);
  }
  return data;
}

export const get = (path, params) => request('GET', path, { params });
export const post = (path, body) => request('POST', path, { body });
export const del = (path) => request('DELETE', path);
