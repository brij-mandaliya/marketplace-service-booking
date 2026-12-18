import { NextResponse, type NextRequest } from "next/server";

import { SESSION_MARKER_COOKIE } from "@/lib/config";

/**
 * Coarse routing guard. The refresh cookie is scoped to /api/v1/auth, so page
 * requests cannot see it; instead the client sets a non-secret `sb_session`
 * marker after login and clears it on logout/expiry. Real authorization is
 * enforced by the API, and role checks still happen in <Protected>.
 */
export function middleware(request: NextRequest) {
  if (request.cookies.get(SESSION_MARKER_COOKIE)?.value) {
    return NextResponse.next();
  }
  const { pathname, search } = request.nextUrl;
  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  loginUrl.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/vendor/:path*",
    "/bookings/:path*",
    "/mock-checkout/:path*",
  ],
};
