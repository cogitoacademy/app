import { describe, test, expect, mock } from "bun:test";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  listUsers,
  countUsers,
  getById,
  countAdmins,
  lockAdminRows,
  listAdmins,
  findUserByEmail,
  getDashboardAnalytics,
  searchUsers,
  updateRoleWithExpected,
  createAdminRepo,
} from "../../modules/admin/admin.repo";

function makeQueryChain(resolvedValue: any) {
  const chain: any = {};
  const methods = [
    "from",
    "leftJoin",
    "where",
    "limit",
    "offset",
    "orderBy",
    "groupBy",
    "for",
  ];
  const promise = Promise.resolve(resolvedValue);

  for (const method of methods) {
    chain[method] = mock(() => promise);
  }

  for (const method of methods) {
    (promise as any)[method] = chain[method];
  }

  return { chain, promise };
}

function makeSelectConn(resolvedValue: any) {
  const { chain, promise } = makeQueryChain(resolvedValue);
  const select = mock(() => promise);
  return { select, chain };
}

function makeSelectSequence(results: any[]) {
  let index = 0;
  const select = mock(() => {
    const { promise } = makeQueryChain(results[index++] ?? []);
    return promise;
  });
  return select;
}

describe("getDashboardAnalytics", () => {
  test("loads each aggregate view in parallel", async () => {
    const bookingSummary = {
      bookings: 4,
      completed: 2,
      exceptions: 1,
      activeLearners: 3,
    };
    const select = makeSelectSequence([
      [bookingSummary],
      [{ newStudents: 3, newTutors: 1 }],
      [{ date: "2026-08-31", bookings: 2 }],
      [{ date: "2026-08-31", students: 3, tutors: 1 }],
      [{ state: "completed", count: 2 }],
      [{ modality: "online", count: 4 }],
      [{ category: "Mathematics", bookings: 4, completed: 2 }],
      [
        {
          totalAccounts: 20,
          totalStudents: 16,
          totalTutors: 3,
          signups: 4,
          monthlyActiveUsers: 8,
          inactiveUsers: 5,
          previousActiveUsers: 10,
          churnedUsers: 2,
        },
      ],
      [{ studentsWithMarks: 9, studentsWithoutMarks: 7 }],
      [{ payingStudents: 6, grossReceiptsIdr: 1_250_000 }],
      [{ refundedIdr: 100_000 }],
    ]);
    const conn: any = { select, execute: mock(async () => [{}]) };

    const result = await getDashboardAnalytics(conn, {
      periodStart: new Date("2026-08-01T00:00:00.000Z"),
      periodEnd: new Date("2026-08-31T00:00:00.000Z"),
      activeSince: new Date("2026-08-01T00:00:00.000Z"),
      previousActiveSince: new Date("2026-07-01T00:00:00.000Z"),
      now: new Date("2026-08-31T00:00:00.000Z"),
    });

    expect(select).toHaveBeenCalledTimes(11);
    expect(result.bookingSummary).toEqual(bookingSummary);
    expect(result.userSummary).toEqual({ newStudents: 3, newTutors: 1 });
    expect(result.categoryBreakdown).toEqual([
      { category: "Mathematics", bookings: 4, completed: 2 },
    ]);
    expect(result.accountSummary.monthlyActiveUsers).toBe(8);
    expect(result.marksSummary.studentsWithMarks).toBe(9);
    expect(result.paymentSummary.grossReceiptsIdr).toBe(1_250_000);
    expect(result.refundSummary.refundedIdr).toBe(100_000);
  });
});

describe("listUsers", () => {
  test("selects users with limit and offset", async () => {
    const rows = [{ id: "u1" }, { id: "u2" }];
    const { select, chain } = makeSelectConn(rows);
    const conn: any = { select };

    const result = await listUsers(conn, 10, 5);

    expect(result).toEqual(rows);
    expect(chain.from).toHaveBeenCalledTimes(1);
    expect(chain.orderBy).toHaveBeenCalledTimes(1);
    expect(chain.limit).toHaveBeenCalledWith(10);
    expect(chain.offset).toHaveBeenCalledWith(5);
  });
});

describe("listUsers filters", () => {
  test("applies role and search filters to the user query", async () => {
    const { select, chain } = makeSelectConn([]);
    const conn: any = { select };

    await listUsers(conn, 10, 0, { query: "ada", role: "student" });

    const where = chain.where.mock.calls[0]![0];
    const query = new PgDialect().sqlToQuery(where);
    expect(query.sql).toContain('"role" = $');
    expect(query.params).toContain("student");
    expect(query.params).toContain("%ada%");
  });

  test("applies the same filters to the count query", async () => {
    const { select, chain } = makeSelectConn([{ count: 2 }]);
    const conn: any = { select };

    const result = await countUsers(conn, { role: "student" });

    expect(result).toBe(2);
    const where = chain.where.mock.calls[0]![0];
    const query = new PgDialect().sqlToQuery(where);
    expect(query.params).toContain("student");
  });
});

describe("searchUsers", () => {
  test("returns matching identity rows with relevance ordering and a limit", async () => {
    const rows = [
      {
        id: "u1",
        name: "Ada Lovelace",
        email: "ada@example.com",
        image: null,
        role: "student",
      },
    ];
    const { select, chain } = makeSelectConn(rows);
    const conn: any = { select };

    const result = await searchUsers(conn, " ada ", 10);

    expect(result).toEqual(rows);
    expect(chain.from).toHaveBeenCalledTimes(1);
    expect(chain.where).toHaveBeenCalledTimes(1);
    expect(chain.orderBy).toHaveBeenCalledTimes(1);
    expect(chain.limit).toHaveBeenCalledWith(10);
  });

  test("filters by role in the query before limiting results", async () => {
    const { select, chain } = makeSelectConn([]);
    const conn: any = { select };

    await searchUsers(conn, "ada", 10, "student");

    const where = chain.where.mock.calls[0]![0];
    const query = new PgDialect().sqlToQuery(where);
    expect(query.sql).toContain('"role" = $');
    expect(query.params).toContain("student");
    expect(chain.limit).toHaveBeenCalledWith(10);
  });
});

describe("countUsers", () => {
  test("returns count from select", async () => {
    const { select, chain } = makeSelectConn([{ count: 42 }]);
    const conn: any = { select };

    const result = await countUsers(conn);

    expect(result).toBe(42);
    expect(chain.from).toHaveBeenCalledTimes(1);
  });

  test("returns 0 when no rows", async () => {
    const { select } = makeSelectConn([]);
    const conn: any = { select };

    const result = await countUsers(conn);

    expect(result).toBe(0);
  });
});

describe("getById", () => {
  test("returns user when found", async () => {
    const row = { id: "u1", role: "student" };
    const { select, chain } = makeSelectConn([row]);
    const conn: any = { select };

    const result = await getById(conn, "u1");

    expect(result).toEqual(row);
    expect(chain.where).toHaveBeenCalledTimes(1);
    expect(chain.limit).toHaveBeenCalledWith(1);
  });

  test("returns null when not found", async () => {
    const { select } = makeSelectConn([]);
    const conn: any = { select };

    const result = await getById(conn, "missing");

    expect(result).toBeNull();
  });
});

describe("countAdmins", () => {
  test("returns admin count", async () => {
    const { select, chain } = makeSelectConn([{ count: 3 }]);
    const conn: any = { select };

    const result = await countAdmins(conn);

    expect(result).toBe(3);
    expect(chain.where).toHaveBeenCalledTimes(1);
  });

  test("returns 0 when no admins", async () => {
    const { select } = makeSelectConn([{ count: 0 }]);
    const conn: any = { select };

    const result = await countAdmins(conn);

    expect(result).toBe(0);
  });
});

describe("listAdmins", () => {
  test("returns admin rows ordered by creation time", async () => {
    const rows = [{ id: "a1", role: "admin" }];
    const { select, chain } = makeSelectConn(rows);
    const conn: any = { select };

    const result = await listAdmins(conn);

    expect(result).toEqual(rows);
    expect(chain.where).toHaveBeenCalledTimes(1);
    expect(chain.orderBy).toHaveBeenCalledTimes(1);
  });
});

describe("findUserByEmail", () => {
  test("returns the matching account", async () => {
    const row = { id: "u1", email: "person@example.com" };
    const { select, chain } = makeSelectConn([row]);
    const conn: any = { select };

    const result = await findUserByEmail(conn, "person@example.com");

    expect(result).toEqual(row);
    expect(chain.where).toHaveBeenCalledTimes(1);
    expect(chain.limit).toHaveBeenCalledWith(1);
  });

  test("returns null when no account matches", async () => {
    const { select } = makeSelectConn([]);
    const conn: any = { select };

    const result = await findUserByEmail(conn, "missing@example.com");

    expect(result).toBeNull();
  });
});

describe("createAdminRepo", () => {
  test("returns object with all repo methods", () => {
    const repo = createAdminRepo();

    expect(repo).toHaveProperty("listUsers");
    expect(repo).toHaveProperty("searchUsers");
    expect(repo).toHaveProperty("countUsers");
    expect(repo).toHaveProperty("getById");
    expect(repo).toHaveProperty("countAdmins");
    expect(repo).toHaveProperty("listAdmins");
    expect(repo).toHaveProperty("findUserByEmail");
    expect(repo).toHaveProperty("getDashboardAnalytics");
    expect(repo).toHaveProperty("updateRoleWithExpected");
  });
});

describe("updateRoleWithExpected", () => {
  test("updates role with expected role condition", async () => {
    const updated = [{ id: "u1", role: "admin" }];
    const returning = mock(async () => updated);
    const where = mock(() => ({ returning }));
    const set = mock(() => ({ where }));
    const update = mock(() => ({ set }));
    const conn: any = { update };

    const result = await updateRoleWithExpected(conn, "u1", "admin", "student");

    expect(result).toEqual(updated);
    expect(update).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith({ role: "admin" });
  });

  test("returns empty array when expected role does not match", async () => {
    const returning = mock(async () => []);
    const where = mock(() => ({ returning }));
    const set = mock(() => ({ where }));
    const update = mock(() => ({ set }));
    const conn: any = { update };

    const result = await updateRoleWithExpected(conn, "u1", "admin", "tutor");

    expect(result).toEqual([]);
  });
});

test("analytics returns zero aggregate defaults when queries return no rows", async () => {
  const conn = {
    select: makeSelectSequence(Array.from({ length: 11 }, () => [])),
    execute: mock(async () => [{}]),
  } as any;
  const result = await getDashboardAnalytics(conn, {
    periodStart: new Date("2026-01-01"),
    periodEnd: new Date("2026-01-02"),
    activeSince: new Date("2026-01-01"),
    previousActiveSince: new Date("2025-12-01"),
    now: new Date("2026-01-02"),
  });
  expect(result.bookingSummary.bookings).toBe(0);
  expect(result.userSummary.newStudents).toBe(0);
  expect(result.accountSummary.totalAccounts).toBe(0);
  expect(result.marksSummary.studentsWithMarks).toBe(0);
  expect(result.paymentSummary.grossReceiptsIdr).toBe(0);
  expect(result.refundSummary.refundedIdr).toBe(0);
  expect(result.funnel).toEqual({
    registeredStudents: 0,
    bookedStudents: 0,
    completedStudents: 0,
    paidStudents: 0,
  });
  expect(result.supplyDemand).toEqual([]);
  expect(result.supportSla).toEqual({
    openTickets: 0,
    breachedTickets: 0,
    dueSoonTickets: 0,
  });
});

test("counting absent admin aggregates returns zero and locks use FOR UPDATE", async () => {
  const conn = makeSelectConn([]);
  await expect(countAdmins({ select: conn.select } as any)).resolves.toBe(0);
  await lockAdminRows({ select: conn.select } as any);
  expect(conn.chain.for).toHaveBeenCalledWith("update");
});
