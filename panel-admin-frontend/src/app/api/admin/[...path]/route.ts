import { NextResponse, type NextRequest } from "next/server";
import { fetchAdminBackend, staffCookie } from "@/features/admin/admin-session.server";
import type { Staff } from "@/features/admin/admin-api";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const maxAnimationRequestBytes = 9 * 1024 * 1024;
const cookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/",
} as const;

function errorResponse(message: string, status: number) {
  return NextResponse.json({ message }, { status, headers: privateHeaders });
}

function sameOriginWrite(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  return (!site || site === "same-origin") &&
    (!origin || URL.canParse(origin) && new URL(origin).host === request.headers.get("host"));
}

async function readAnimationUpload(request: NextRequest) {
  if (Number(request.headers.get("content-length")) > maxAnimationRequestBytes) return;
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return Uint8Array.from(Buffer.concat(chunks, length));
      length += value.byteLength;
      if (length > maxAnimationRequestBytes) {
        await reader.cancel();
        return;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

async function proxy(request: NextRequest, { params }: RouteContext<"/api/admin/[...path]">) {
  const { path } = await params;
  if (path.some((part) => !/^[a-z0-9-]+$/.test(part))) return errorResponse("Unknown operation.", 404);
  const target = path.join("/");
  const method = request.method;
  if (method !== "GET" && !sameOriginWrite(request)) return errorResponse("Origin not allowed.", 403);

  const login = method === "POST" && target === "sessions";
  const logout = method === "DELETE" && target === "sessions/current";
  const token = request.cookies.get(staffCookie)?.value;
  if (!login && !token) return errorResponse("Sign in to continue.", 401);

  const upload = method === "POST" && /^animations\/upload\/(sticker|gif)$/.test(target);
  try {
    const requestType = upload ? request.headers.get("content-type") ?? "" : "application/json";
    if (upload && !/^multipart\/form-data\s*;/i.test(requestType))
      return errorResponse("Choose a multipart file to upload.", 400);
    const body = upload ? await readAnimationUpload(request)
      : method === "POST" || method === "PATCH" || method === "PUT" ? await request.text() : undefined;
    if (upload && !body) return errorResponse("The upload exceeds the request size limit.", 413);
    const upstream = await fetchAdminBackend(target + request.nextUrl.search, method, login ? undefined : token, body, requestType);
    if (login && upstream.ok) {
      const session = await upstream.json() as { token: string; expiresAt: string; staff: Staff };
      const response = NextResponse.json(session.staff, { headers: privateHeaders });
      response.cookies.set(staffCookie, session.token, { ...cookieOptions, expires: new Date(session.expiresAt) });
      return response;
    }

    const headers = new Headers(privateHeaders);
    const contentType = upstream.headers.get("Content-Type");
    if (contentType) headers.set("Content-Type", contentType);
    const response = new NextResponse(upstream.body, { status: upstream.status, headers });
    if (logout && (upstream.ok || upstream.status === 401))
      response.cookies.set(staffCookie, "", { ...cookieOptions, maxAge: 0 });
    return response;
  } catch {
    return errorResponse("The admin service is unavailable. Try again shortly.", 502);
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
