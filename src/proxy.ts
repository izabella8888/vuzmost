import { NextResponse, type NextRequest } from "next/server";
import { withTargetUniversity } from "@/lib/target-university";
import { parseTargetUniversity } from "@/server/moscow-catalog";
import { accountFailure, accountJson } from "@/server/account/errors";
import { applicationOrigin } from "@/server/account/request-guard";
import { sessionCookie, userFromToken } from "@/server/account/sessions";

export function proxy(request: NextRequest) {
  const isApi = request.nextUrl.pathname.startsWith("/api/");
  try {
    if (userFromToken(request.cookies.get(sessionCookie)?.value)) {
      return NextResponse.next({ headers: { "Cache-Control": "private, no-store" } });
    }
    if (isApi) {
      return accountJson({ error: { code: "UNAUTHENTICATED", message: "Войдите в аккаунт, чтобы продолжить." } }, 401);
    }
    const targetUniversity = request.nextUrl.pathname === "/compare"
      ? parseTargetUniversity(request.nextUrl.searchParams.get("targetUniversity"))
      : undefined;
    return NextResponse.redirect(new URL(withTargetUniversity("/login", targetUniversity), applicationOrigin(request)), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (isApi) return accountFailure(error);
    return new NextResponse("Вход временно недоступен.", { status: 503 });
  }
}

export const config = {
  matcher: ["/compare", "/programs/:path*", "/sources", "/account/:path*", "/api/universities", "/api/programs/:path*", "/api/comparisons/:path*", "/api/sources"],
};
