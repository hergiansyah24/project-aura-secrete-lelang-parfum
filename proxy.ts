import { getSessionCookie } from "better-auth/cookies";
import { NextRequest, NextResponse } from "next/server";

/**
 * Optimistic authentication check for protected UI routes.
 *
 * This is intentionally not an authorization boundary: the DAL and route
 * handlers must still validate the session and role on the server.
 */
export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const hasSessionCookie = Boolean(getSessionCookie(request));

  if (
    (pathname === "/dasbor" || pathname.startsWith("/dasbor/")) &&
    !hasSessionCookie
  ) {
    return NextResponse.redirect(new URL("/masuk", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dasbor/:path*"],
};
