import { NextRequest, NextResponse } from "next/server";

function noStoreRedirect(target: URL) {
  const res = NextResponse.redirect(target);
  res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  res.headers.set("x-middleware-cache", "no-cache");
  return res;
}

/**
 * Next.js 16 Route Guard (proxy.ts)
 * Enforces authentication on /dashboard/* routes and redirects signed-in users
 * away from /login or /. Fine-grained RBAC is enforced on every API route & UI action.
 */
export function proxy(request: NextRequest) {
  const token =
    request.cookies.get("accessToken")?.value ||
    request.cookies.get("auth_token")?.value;
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/dashboard")) {
    if (!token) {
      return noStoreRedirect(new URL("/login", request.url));
    }
    return NextResponse.next();
  }

  if (pathname === "/" || pathname === "/login") {
    if (token) {
      return noStoreRedirect(new URL("/dashboard", request.url));
    }
    if (pathname === "/") {
      return noStoreRedirect(new URL("/login", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/login", "/"],
};
