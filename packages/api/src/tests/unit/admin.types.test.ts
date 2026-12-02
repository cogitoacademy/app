import { describe, test, expect } from "bun:test";
import {
  dashboardAnalyticsInput,
  listUsersInput,
  adminSearchUsersInput,
  setRoleInput,
  grantAdminInput,
  revokeAdminInput,
} from "../../modules/admin/admin.types";

describe("Admin Types (Zod schemas)", () => {
  test("dashboardAnalyticsInput accepts the supported periods", () => {
    expect(dashboardAnalyticsInput.safeParse(undefined).success).toBe(true);
    expect(dashboardAnalyticsInput.safeParse({ period: "7d" }).data).toEqual({
      period: "7d",
    });
    expect(dashboardAnalyticsInput.safeParse({ period: "365d" }).success).toBe(
      false,
    );
  });

  test("dashboardAnalyticsInput validates custom ranges", () => {
    expect(
      dashboardAnalyticsInput.safeParse({
        dateFrom: "2026-01-01",
        dateTo: "2026-12-31",
      }).success,
    ).toBe(true);
    expect(
      dashboardAnalyticsInput.safeParse({ dateFrom: "2026-01-01" }).success,
    ).toBe(false);
    expect(
      dashboardAnalyticsInput.safeParse({
        period: "30d",
        dateFrom: "2026-01-01",
        dateTo: "2026-01-31",
      }).success,
    ).toBe(false);
    expect(
      dashboardAnalyticsInput.safeParse({
        dateFrom: "2026-12-31",
        dateTo: "2026-01-01",
      }).success,
    ).toBe(false);
    expect(
      dashboardAnalyticsInput.safeParse({
        dateFrom: "2026-02-31",
        dateTo: "2026-03-01",
      }).success,
    ).toBe(false);
    expect(
      dashboardAnalyticsInput.safeParse({
        dateFrom: "2026-13-01",
        dateTo: "2026-13-02",
      }).success,
    ).toBe(false);
    expect(
      dashboardAnalyticsInput.safeParse({
        dateFrom: "2028-02-29",
        dateTo: "2028-03-01",
      }).success,
    ).toBe(true);
  });

  test("listUsersInput defaults limit and offset", () => {
    const result = listUsersInput.safeParse(undefined);
    expect(result.success).toBe(true);
  });

  test("listUsersInput accepts search and role filters", () => {
    const result = listUsersInput.parse({
      query: "  ada ",
      role: "student",
      limit: 10,
      offset: 20,
    });

    expect(result).toEqual({
      query: "ada",
      role: "student",
      limit: 10,
      offset: 20,
    });
  });

  test("adminSearchUsersInput trims the query and defaults the limit", () => {
    const result = adminSearchUsersInput.safeParse({ query: "  ada " });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ query: "ada", limit: 10 });
  });

  test("adminSearchUsersInput accepts only supported role filters", () => {
    expect(
      adminSearchUsersInput.parse({ query: "ada", role: "student" }),
    ).toEqual({ query: "ada", limit: 10, role: "student" });
    expect(
      adminSearchUsersInput.safeParse({ query: "ada", role: "parent" }).success,
    ).toBe(false);
  });

  test("adminSearchUsersInput rejects short queries and oversized limits", () => {
    expect(adminSearchUsersInput.safeParse({ query: "a" }).success).toBe(false);
    expect(
      adminSearchUsersInput.safeParse({ query: "ada", limit: 21 }).success,
    ).toBe(false);
  });

  test("setRoleInput validates role enum", () => {
    expect(
      setRoleInput.safeParse({
        userId: "u1",
        role: "student",
        expectedRole: "tutor",
      }).success,
    ).toBe(true);
    expect(
      setRoleInput.safeParse({
        userId: "u1",
        role: "tutor",
        expectedRole: "student",
      }).success,
    ).toBe(true);
    expect(
      setRoleInput.safeParse({
        userId: "u1",
        role: "admin",
        expectedRole: "student",
      }).success,
    ).toBe(true);
    expect(
      setRoleInput.safeParse({
        userId: "u1",
        role: "superadmin",
        expectedRole: "student",
      }).success,
    ).toBe(false);
  });

  test("setRoleInput requires expectedRole", () => {
    expect(
      setRoleInput.safeParse({ userId: "u1", role: "student" }).success,
    ).toBe(false);
    expect(
      setRoleInput.safeParse({
        userId: "u1",
        role: "student",
        expectedRole: "tutor",
      }).success,
    ).toBe(true);
  });

  test("grantAdminInput trims a valid email and rejects malformed input", () => {
    expect(
      grantAdminInput.safeParse({ email: "  New.Admin@Example.com " }).data,
    ).toEqual({ email: "New.Admin@Example.com" });
    expect(grantAdminInput.safeParse({ email: "not-an-email" }).success).toBe(
      false,
    );
  });

  test("revokeAdminInput requires a user id", () => {
    expect(revokeAdminInput.safeParse({ userId: "u1" }).success).toBe(true);
    expect(revokeAdminInput.safeParse({ userId: "" }).success).toBe(false);
  });
});
