import { describe, expect, it } from "vitest";
import { decideRouteAccess, rolesForPath, safeNextPath } from "@/lib/route-access";

describe("route access", () => {
  it("treats area prefixes as whole path segments", () => {
    expect(rolesForPath("/doctor")).toEqual(["DOCTOR"]);
    expect(rolesForPath("/doctor/schedule")).toEqual(["DOCTOR"]);
    expect(rolesForPath("/doctors-near-me")).toBeNull();
    expect(rolesForPath("/about")).toBeNull();
  });

  it("sends anonymous visitors to sign in and remembers where they were going", () => {
    expect(decideRouteAccess("/patient/appointments", "?tab=past", null)).toEqual({
      action: "login",
      next: "/patient/appointments?tab=past",
    });
  });

  it("requires a signed-in user for account pages, whatever the role", () => {
    expect(decideRouteAccess("/user/notifications", "", null).action).toBe("login");
    expect(decideRouteAccess("/user/notifications", "", "DOCTOR").action).toBe("allow");
    expect(decideRouteAccess("/user/verify", "", "admin").action).toBe("allow");
  });

  it("forbids other roles' areas", () => {
    expect(decideRouteAccess("/admin", "", "PATIENT").action).toBe("forbidden");
    expect(decideRouteAccess("/patient", "", "DOCTOR").action).toBe("forbidden");
    expect(decideRouteAccess("/doctor/today", "", "DOCTOR").action).toBe("allow");
  });
});

describe("safeNextPath", () => {
  it("returns to a page in the user's own area", () => {
    expect(safeNextPath("/patient/appointments?tab=past", "PATIENT")).toBe("/patient/appointments?tab=past");
    expect(safeNextPath("/user/notifications", "DOCTOR")).toBe("/user/notifications");
  });

  it("falls back to the role's home for anything else", () => {
    expect(safeNextPath(null, "DOCTOR")).toBe("/doctor");
    expect(safeNextPath("https://evil.example/patient", "PATIENT")).toBe("/patient");
    expect(safeNextPath("//evil.example/patient", "PATIENT")).toBe("/patient");
    expect(safeNextPath("/\\evil.example", "PATIENT")).toBe("/patient");
    expect(safeNextPath("/admin", "PATIENT")).toBe("/patient");
    expect(safeNextPath("/about", "ADMIN")).toBe("/admin");
  });
});
