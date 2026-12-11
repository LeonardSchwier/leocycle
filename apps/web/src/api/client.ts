import { t } from "../i18n";
import { send as transmit } from "./transport";

let token: Promise<{ token: string; simulate: boolean }> | null = null;

export class ApiError extends Error {}

export function session(): Promise<{ token: string; simulate: boolean }> {
  token ??= transmit("/api/session", {}).then((response) => {
    if (!response.ok) throw new ApiError(t.api.sessionRejected);
    return response.json() as Promise<{ token: string; simulate: boolean }>;
  });
  token.catch(() => (token = null));
  return token;
}

export function forgetSession(): void {
  token = null;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const { token: value } = await session();
  const headers = new Headers(init.headers);
  headers.set("x-leocycle-token", value);
  try {
    return await transmit(path, { ...init, headers });
  } catch {
    throw new ApiError(t.api.unreachable);
  }
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const init: RequestInit = { method };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "content-type": "application/json" };
  }
  let response = await send(path, init);
  if (response.status === 401) {
    forgetSession();
    response = await send(path, init);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(payload?.error?.message ?? t.api.status(response.status));
  return payload as T;
}

export async function download(path: string, name: string): Promise<void> {
  const response = await send(path, {});
  if (!response.ok) throw new ApiError((await response.json().catch(() => null))?.error?.message ?? t.api.downloadFailed);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
