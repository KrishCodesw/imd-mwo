/**
 * Low-level API transport shared by the roster and auth clients.
 *
 * It centralises the base URL, credentialed requests, the error envelope and
 * 204 handling. Authentication is added by the callers so this module has no
 * dependency on the session store.
 */

/**
 * Error thrown by the API clients for non-2xx responses and missing
 * configuration. Carries the API error envelope when the server provides one.
 */
export class RosterApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: Array<{ path: string; message: string }>;

  constructor(message: string, options: {
    code?: string;
    status?: number;
    details?: Array<{ path: string; message: string }>;
  } = {}) {
    super(message);
    this.name = "RosterApiError";
    this.code = options.code ?? "API_ERROR";
    this.status = options.status ?? 0;
    this.details = options.details ?? [];
  }
}

export type ApiRequestOptions = RequestInit & {
  /**
   * Access token sent as a Bearer header. Pass `null` to send no Authorization
   * header (login and refresh) and `undefined` to leave it unset.
   */
  token?: string | null;
};

export function getApiBaseUrl(): string | null {
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!apiBaseUrl) return null;
  return apiBaseUrl.replace(/\/+$/, "");
}

function parseJsonBody<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return Promise.resolve(null as unknown as T);
  }
  return response.json() as Promise<T>;
}

function buildApiError(response: Response): Promise<RosterApiError> {
  return parseJsonBody<{ error?: { code?: string; message?: string; details?: unknown } }>(response).then((body) => {
    const error = body?.error;
    return new RosterApiError(
      (error && error.message) || `Request failed with status ${response.status}`,
      {
        code: (error && error.code) || "API_ERROR",
        status: response.status,
        details: Array.isArray(error?.details) ? error.details : [],
      },
    );
  });
}

/**
 * Performs one HTTP request and normalises transport and HTTP failures. The
 * response is returned unparsed so callers can read JSON, text or binary bodies.
 * Every request is sent with credentials so the HttpOnly refresh cookie reaches
 * the auth endpoints.
 */
export async function apiFetch(
  path: string,
  options: ApiRequestOptions = {},
): Promise<Response> {
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl) {
    throw new RosterApiError(
      "The API base URL is not configured. Set NEXT_PUBLIC_API_BASE_URL.",
      { code: "NOT_CONFIGURED", status: 0 },
    );
  }

  const { token, headers, ...init } = options;
  const requestHeaders = new Headers(headers);
  if (token) {
    requestHeaders.set("Authorization", `Bearer ${token}`);
  }

  const url = `${apiBaseUrl}${path}`;
  const controller = new AbortController();
  const signal = init.signal ?? controller.signal;

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: requestHeaders,
      credentials: "include",
      signal,
    });
  } catch (err) {
    throw new RosterApiError(
      err instanceof Error ? err.message : "Network request failed.",
      { code: "NETWORK_ERROR", status: 0 },
    );
  }

  if (!response.ok) {
    throw await buildApiError(response);
  }

  return response;
}

/**
 * Performs one HTTP request and parses the JSON body. HTTP 204 has no body, so
 * callers receive `null` instead of a parse error.
 */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const response = await apiFetch(path, options);
  if (response.status === 204) {
    return null as unknown as T;
  }
  return parseJsonBody<T>(response);
}
