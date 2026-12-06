// Which signed-in role may open which page area, and where to send everyone else.
// Used by the Next.js proxy for a fast redirect; the API still enforces every rule.

export type AppRole = "PATIENT" | "DOCTOR" | "ADMIN";

const AREA_ROLES: Array<{ prefix: string; roles: readonly AppRole[] }> = [
  { prefix: "/admin", roles: ["ADMIN"] },
  { prefix: "/doctor", roles: ["DOCTOR"] },
  { prefix: "/patient", roles: ["PATIENT"] },
  { prefix: "/user", roles: ["PATIENT", "DOCTOR", "ADMIN"] },
];

function inArea(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Roles allowed on this path, or null when the page is public. */
export function rolesForPath(pathname: string): readonly AppRole[] | null {
  return AREA_ROLES.find(({ prefix }) => inArea(pathname, prefix))?.roles ?? null;
}

export type RouteDecision =
  | { action: "allow" }
  | { action: "login"; next: string }
  | { action: "forbidden" };

export function decideRouteAccess(pathname: string, search: string, role: string | null | undefined): RouteDecision {
  const roles = rolesForPath(pathname);
  if (!roles) return { action: "allow" };
  if (!role) return { action: "login", next: `${pathname}${search}` };
  return roles.includes(role.toUpperCase() as AppRole) ? { action: "allow" } : { action: "forbidden" };
}

export function homeForRole(role: string | null | undefined): string {
  switch ((role ?? "").toUpperCase()) {
    case "DOCTOR":
      return "/doctor";
    case "ADMIN":
      return "/admin";
    default:
      return "/patient";
  }
}

/**
 * The page to open after sign-in. Only same-site paths inside the signed-in user's own
 * area are accepted, so a crafted ?next= link cannot send someone to another site or to
 * a page their role would bounce off.
 */
export function safeNextPath(next: string | null | undefined, role: string | null | undefined): string {
  const home = homeForRole(role);
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return home;
  let pathname: string;
  try {
    const url = new URL(next, "http://quick-clinic.local");
    if (url.origin !== "http://quick-clinic.local") return home;
    pathname = url.pathname;
    next = `${url.pathname}${url.search}`;
  } catch {
    return home;
  }
  const decision = decideRouteAccess(pathname, "", role);
  return decision.action === "allow" && rolesForPath(pathname) ? next : home;
}
