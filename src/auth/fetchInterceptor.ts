import { auth } from '../lib/firebase';

export const AUTH_TOKEN_KEY = 'vietsun_hrm_token';

let memoryAuthToken = '';
let onUnauthorizedHandler: ((message?: string) => void) | null = null;
let installed = false;

export function setOnUnauthorized(handler: (message?: string) => void) {
  onUnauthorizedHandler = handler;
}

export function getStoredAuthToken(): string {
  return memoryAuthToken;
}

export function setStoredAuthToken(token: string) {
  memoryAuthToken = token || '';
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {}
}

const nativeFetch: typeof window.fetch | null =
  typeof window !== 'undefined' && typeof window.fetch === 'function'
    ? window.fetch.bind(window)
    : typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
      ? globalThis.fetch.bind(globalThis)
      : null;

async function resolveBearerToken(): Promise<string> {
  try {
    await auth.authStateReady();
    if (auth.currentUser) {
      return await auth.currentUser.getIdToken();
    }
  } catch {
    // Fall back to in-memory session token if Firebase Auth is not signed in
  }
  return memoryAuthToken;
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!nativeFetch) {
    throw new Error('Fetch API is not available in this environment.');
  }
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const isApiCall = urlStr.startsWith('/api') || urlStr.includes('/api/');
  const isLoginCall = urlStr.includes('/api/auth/login');
  const isMeCall = urlStr.includes('/api/auth/me');

  if (!isApiCall) {
    return nativeFetch(input, init);
  }

  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (!isLoginCall && !headers.has('Authorization')) {
    const token = await resolveBearerToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await nativeFetch(input, {
    ...init,
    headers,
    credentials: init?.credentials ?? 'same-origin',
  });

  if (response.status === 401 && !isLoginCall && !isMeCall) {
    setStoredAuthToken('');
    if (onUnauthorizedHandler) {
      onUnauthorizedHandler('Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.');
    }
  }

  return response;
}

export function installFetchInterceptor() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {}

  try {
    const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!desc || desc.configurable) {
      Object.defineProperty(window, 'fetch', {
        value: apiFetch,
        writable: true,
        configurable: true,
      });
    } else if (desc.writable) {
      window.fetch = apiFetch;
    }
  } catch {
    // window.fetch is read-only / getter-only in this environment; callers use apiFetch directly
  }
}
