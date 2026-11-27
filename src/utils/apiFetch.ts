type AuthTokenGetter = () => Promise<string | null>;

let activeTokenGetter: AuthTokenGetter | null = null;

/**
 * Registers the active Clerk session token getter so apiFetch can attach
 * an up-to-date Clerk Bearer token on authenticated API calls.
 */
export function registerAuthTokenGetter(getter: AuthTokenGetter | null): void {
  activeTokenGetter = getter;
}

async function resolveClerkToken(): Promise<string | null> {
  if (activeTokenGetter) {
    try {
      const token = await activeTokenGetter();
      if (token) return token;
    } catch {
      // Fall back to window.Clerk if registered getter failed
    }
  }
  if (typeof window !== 'undefined') {
    const w = window as unknown as {
      Clerk?: { session?: { getToken?: () => Promise<string | null> } };
    };
    if (w.Clerk?.session?.getToken) {
      try {
        return (await w.Clerk.session.getToken()) ?? null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Performs a fetch request with credentials included and automatically attaches
 * the active Clerk Bearer session token (if available) as an Authorization header.
 * This ensures authenticated API calls work reliably in both cookie-enabled tabs
 * and third-party-cookie-restricted iframes or mobile webviews.
 */
export async function apiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('Authorization')) {
    const token = await resolveClerkToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  return fetch(input, {
    ...init,
    headers,
    credentials: init.credentials ?? 'include',
  });
}
