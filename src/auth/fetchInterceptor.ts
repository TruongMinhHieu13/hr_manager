export const AUTH_TOKEN_KEY = 'vietsun_hrm_token';

let onUnauthorizedHandler: ((message?: string) => void) | null = null;
let installed = false;

export function setOnUnauthorized(handler: (message?: string) => void) {
  onUnauthorizedHandler = handler;
}

export function getStoredAuthToken(): string {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredAuthToken(token: string) {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {}
}

const nativeFetch =
  typeof window !== 'undefined' && typeof window.fetch === 'function'
    ? window.fetch.bind(window)
    : fetch;

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const isApiCall = urlStr.startsWith('/api') || urlStr.includes('/api/');
  const isLoginCall = urlStr.includes('/api/auth/login');

  if (!isApiCall) {
    return nativeFetch(input, init);
  }

  const token = getStoredAuthToken();
  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await nativeFetch(input, { ...init, headers });

  if (response.status === 401 && !isLoginCall) {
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

  window.fetch = apiFetch;
}
