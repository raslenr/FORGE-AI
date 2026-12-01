export type OneClickSession = {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  token_type?: string;
  user?: { id: string; email?: string };
  workspace_id?: string;
};
const SESSION_KEY = "oneclick.customer.session";
export function readSession(): OneClickSession | null {
  try { const raw = sessionStorage.getItem(SESSION_KEY); return raw ? JSON.parse(raw) as OneClickSession : null; } catch { return null; }
}
export function writeSession(value: OneClickSession) { sessionStorage.setItem(SESSION_KEY, JSON.stringify(value)); }
export function clearSession() { sessionStorage.removeItem(SESSION_KEY); }
export function authHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  const session = readSession();
  if (session?.access_token) headers.set("Authorization", `Bearer ${session.access_token}`);
  if (session?.workspace_id) headers.set("X-Workspace-Id", session.workspace_id);
  return headers;
}
