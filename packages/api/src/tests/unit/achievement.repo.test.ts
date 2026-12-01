import { describe, test, expect, mock } from "bun:test";
import { createAchievementRepo } from "../../modules/achievement/achievement.repo";

function makeInsertConn(returned: any[] = [{}]) {
  const returning = mock(async () => returned);
  const values = mock(() => ({ returning }));
  const insert = mock(() => ({ values }));
  return { insert, values, returning };
}

function makeUpdateConn(returned: any[] = [{}]) {
  const returning = mock(async () => returned);
  const where = mock(() => ({ returning }));
  const set = mock(() => ({ where }));
  const update = mock(() => ({ set }));
  return { update, set, where, returning };
}

const repo = createAchievementRepo();

describe("listByUserId", () => {
  test("returns achievements for a user", async () => {
    const rows = [{ id: "a1", userId: "u1" }];
    const orderBy = mock(() => rows);
    const where = mock(() => ({ orderBy }));
    const from = mock(() => ({ where }));
    const select = mock(() => ({ from }));

    const result = await repo.listByUserId(
      { select, from, where, orderBy } as any,
      "u1",
    );

    expect(result).toEqual(rows);
    expect(select).toHaveBeenCalledTimes(1);
    expect(where).toHaveBeenCalledTimes(1);
    expect(orderBy).toHaveBeenCalledTimes(1);
  });

  test("returns empty array when no achievements", async () => {
    const orderBy = mock(() => []);
    const where = mock(() => ({ orderBy }));
    const from = mock(() => ({ where }));
    const select = mock(() => ({ from }));

    const result = await repo.listByUserId(
      { select, from, where, orderBy } as any,
      "u1",
    );

    expect(result).toEqual([]);
  });

  test("applies filters and server pagination", async () => {
    const rows = [{ id: "a2", userId: "u1" }];
    const offset = mock(async () => rows);
    const limit = mock(() => ({ offset }));
    const orderBy = mock(() => ({ limit }));
    const where = mock(() => ({ orderBy }));
    const from = mock(() => ({ where }));
    const select = mock(() => ({ from }));

    const result = await repo.listByUserId(
      { select, from, where, orderBy, limit, offset } as any,
      "u1",
      {
        category: "competition",
        status: "pending",
        limit: 10,
        offset: 20,
      },
    );

    expect(result).toEqual(rows);
    expect(limit).toHaveBeenCalledWith(10);
    expect(offset).toHaveBeenCalledWith(20);
  });

  test("applies a non-pending status filter", async () => {
    const rows = [{ id: "a3", userId: "u1", status: "approved" }];
    const offset = mock(async () => rows);
    const limit = mock(() => ({ offset }));
    const orderBy = mock(() => ({ limit }));
    const where = mock(() => ({ orderBy }));
    const from = mock(() => ({ where }));
    const select = mock(() => ({ from }));

    const result = await repo.listByUserId(
      { select, from, where, orderBy, limit, offset } as any,
      "u1",
      {
        status: "approved",
        limit: 10,
        offset: 0,
      },
    );

    expect(result).toEqual(rows);
    expect(limit).toHaveBeenCalledWith(10);
    expect(offset).toHaveBeenCalledWith(0);
  });
});

describe("achievement counts", () => {
  test("returns grouped user counts", async () => {
    const rows = [
      { status: "pending", count: 2 },
      { status: "approved", count: 1 },
    ];
    const groupBy = mock(async () => rows);
    const where = mock(() => ({ groupBy }));
    const from = mock(() => ({ where }));
    const select = mock(() => ({ from }));

    const result = await repo.countByUserId(
      { select, from, where, groupBy } as any,
      "u1",
    );

    expect(result).toEqual(rows);
    expect(groupBy).toHaveBeenCalledTimes(1);
  });

  test("returns grouped counts for all achievements", async () => {
    const rows = [{ status: "rejected", count: 3 }];
    const groupBy = mock(async () => rows);
    const where = mock(() => ({ groupBy }));
    const from = mock(() => ({ where }));
    const select = mock(() => ({ from }));

    const result = await repo.countAll({ select, from, where, groupBy } as any);

    expect(result).toEqual(rows);
    expect(where).toHaveBeenCalledTimes(1);
    expect(groupBy).toHaveBeenCalledTimes(1);
  });
});

describe("insert", () => {
  test("inserts achievement and returns result", async () => {
    const returned = {
      id: "a1",
      userId: "u1",
      eventName: "Math Olympiad",
      category: "academic",
      award: "gold",
      level: "national",
    };
    const conn = { ...makeInsertConn([returned]) } as any;

    const result = await repo.insert(conn, {
      userId: "u1",
      eventName: "Math Olympiad",
      category: "academic",
      award: "gold",
      level: "national",
    });

    expect(result).toEqual(returned);
    expect(conn.insert).toHaveBeenCalledTimes(1);
    expect(conn.values).toHaveBeenCalledTimes(1);
    expect(conn.returning).toHaveBeenCalledTimes(1);
  });

  test("defaults optional fields to null or empty array", async () => {
    const conn = { ...makeInsertConn([{ id: "a2" }]) } as any;

    await repo.insert(conn, {
      userId: "u1",
      eventName: "Science Fair",
      category: "science",
      award: "silver",
      level: "regional",
    });

    expect(conn.values).toHaveBeenCalledWith(
      expect.objectContaining({
        awardingDate: null,
        location: null,
        description: null,
        subjects: [],
        evidenceUrl: null,
        documentationUrl: null,
      }),
    );
  });

  test("passes optional fields when provided", async () => {
    const conn = { ...makeInsertConn([{ id: "a3" }]) } as any;

    await repo.insert(conn, {
      userId: "u1",
      eventName: "Art Show",
      category: "art",
      award: "bronze",
      level: "local",
      awardingDate: "2025-01-01",
      location: "Jakarta",
      description: "Nice work",
      subjects: ["math", "physics"],
      evidenceUrl: "https://img.png",
      documentationUrl: "https://public.png",
    });

    expect(conn.values).toHaveBeenCalledWith(
      expect.objectContaining({
        awardingDate: "2025-01-01",
        location: "Jakarta",
        description: "Nice work",
        subjects: ["math", "physics"],
        evidenceUrl: "https://img.png",
        documentationUrl: "https://public.png",
      }),
    );
  });
});

describe("findByIdForUser", () => {
  test("returns achievement when found", async () => {
    const row = { id: "a1", userId: "u1" };
    const limit = mock(async () => [row]);
    const where = mock(() => ({ limit }));
    const from = mock(() => ({ where }));
    const select = mock(() => ({ from }));

    const result = await repo.findByIdForUser(
      { select, from, where, limit } as any,
      "a1",
      "u1",
    );

    expect(result).toEqual(row);
    expect(limit).toHaveBeenCalledTimes(1);
  });

  test("returns undefined when not found", async () => {
    const limit = mock(async () => []);
    const where = mock(() => ({ limit }));
    const from = mock(() => ({ where }));
    const select = mock(() => ({ from }));

    const result = await repo.findByIdForUser(
      { select, from, where, limit } as any,
      "missing",
      "u1",
    );

    expect(result).toBeUndefined();
  });
});

describe("update", () => {
  test("updates achievement and returns result", async () => {
    const updated = { id: "a1", userId: "u1", eventName: "Updated" };
    const conn = { ...makeUpdateConn([updated]) } as any;

    const result = await repo.update(conn, "a1", "u1", {
      eventName: "Updated",
    });

    expect(result).toEqual(updated);
    expect(conn.update).toHaveBeenCalledTimes(1);
    expect(conn.set).toHaveBeenCalledTimes(1);
    expect(conn.where).toHaveBeenCalledTimes(1);
    expect(conn.returning).toHaveBeenCalledTimes(1);
  });

  test("returns undefined when no row matched", async () => {
    const conn = { ...makeUpdateConn([]) } as any;

    const result = await repo.update(conn, "missing", "u1", {
      eventName: "Nope",
    });

    expect(result).toBeUndefined();
  });
});

function makeAdminListConn(rows: any[]) {
  const offset = mock(() => rows);
  const limit = mock(() => ({ offset }));
  const orderBy = mock(() => ({ limit }));
  const where = mock(() => ({ orderBy }));
  const leftJoin = mock(() => ({ leftJoin, where }));
  const from = mock(() => ({ leftJoin }));
  const select = mock(() => ({ from }));
  return { select, from, leftJoin, where, orderBy, limit, offset };
}

describe("adminList", () => {
  test("passes limit and offset to query", async () => {
    const rows = [{ id: "a1" }, { id: "a2" }];
    const conn = makeAdminListConn(rows);

    const result = await repo.adminList(conn as any, { limit: 50, offset: 0 });

    expect(result).toEqual(rows);
    expect(conn.leftJoin).toHaveBeenCalledTimes(2);
    expect(conn.limit).toHaveBeenCalledWith(50);
    expect(conn.offset).toHaveBeenCalledWith(0);
  });

  test("applies status filter when provided", async () => {
    const rows = [{ id: "a1", status: "approved" }];
    const conn = makeAdminListConn(rows);

    const result = await repo.adminList(conn as any, {
      status: "approved",
      limit: 50,
      offset: 0,
    });

    expect(result).toEqual(rows);
    expect(conn.where).toHaveBeenCalledTimes(1);
  });

  test("uses custom limit and offset", async () => {
    const rows = [{ id: "a3" }];
    const conn = makeAdminListConn(rows);

    await repo.adminList(conn as any, { limit: 10, offset: 20 });

    expect(conn.limit).toHaveBeenCalledWith(10);
    expect(conn.offset).toHaveBeenCalledWith(20);
  });
});

describe("getById", () => {
  test("returns achievement when found", async () => {
    const row = { id: "a1" };
    const limit = mock(async () => [row]);
    const where = mock(() => ({ limit }));
    const from = mock(() => ({ where }));
    const select = mock(() => ({ from }));

    const result = await repo.getById(
      { select, from, where, limit } as any,
      "a1",
    );

    expect(result).toEqual(row);
  });

  test("returns undefined when not found", async () => {
    const limit = mock(async () => []);
    const where = mock(() => ({ limit }));
    const from = mock(() => ({ where }));
    const select = mock(() => ({ from }));

    const result = await repo.getById(
      { select, from, where, limit } as any,
      "missing",
    );

    expect(result).toBeUndefined();
  });
});

describe("soft delete and restore", () => {
  test("soft-deletes an achievement with optimistic locking", async () => {
    const conn = {
      ...makeUpdateConn([{ id: "a1", deletedAt: new Date() }]),
    } as any;

    const result = await repo.softDelete(conn, "a1", 2);

    expect(result).toHaveLength(1);
    expect(conn.set).toHaveBeenCalledWith(
      expect.objectContaining({ deletedAt: expect.any(Date) }),
    );
    expect(conn.where).toHaveBeenCalledTimes(1);
  });

  test("restores an achievement with optimistic locking", async () => {
    const conn = { ...makeUpdateConn([{ id: "a1", deletedAt: null }]) } as any;

    const result = await repo.restore(conn, "a1", 3);

    expect(result).toHaveLength(1);
    expect(conn.set).toHaveBeenCalledWith(
      expect.objectContaining({ deletedAt: null }),
    );
    expect(conn.where).toHaveBeenCalledTimes(1);
  });
});

describe("updateStatus", () => {
  test("updates status and returns result", async () => {
    const updated = { id: "a1", status: "approved" };
    const conn = { ...makeUpdateConn([updated]) } as any;

    const result = await repo.updateStatus(conn, "a1", "approved");

    expect(result).toEqual(updated);
    expect(conn.update).toHaveBeenCalledTimes(1);
    expect(conn.set).toHaveBeenCalledTimes(1);
    expect(conn.where).toHaveBeenCalledTimes(1);
    expect(conn.returning).toHaveBeenCalledTimes(1);
  });

  test("passes adminNote when provided", async () => {
    const conn = { ...makeUpdateConn([{ id: "a1" }]) } as any;

    await repo.updateStatus(conn, "a1", "rejected", "Not eligible");

    expect(conn.set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "rejected",
        adminNote: "Not eligible",
      }),
    );
  });

  test("defaults adminNote to null when not provided", async () => {
    const conn = { ...makeUpdateConn([{ id: "a1" }]) } as any;

    await repo.updateStatus(conn, "a1", "approved");

    expect(conn.set).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "approved",
        adminNote: null,
      }),
    );
  });

  test("returns undefined when no row matched", async () => {
    const conn = { ...makeUpdateConn([]) } as any;

    const result = await repo.updateStatus(conn, "missing", "approved");

    expect(result).toBeUndefined();
  });
});

describe("updateWithVersion", () => {
  test("updates with optimistic lock check and returns rows", async () => {
    const returned = [{ id: "a1", version: 2, eventName: "Updated" }];
    const conn = { ...makeUpdateConn(returned) } as any;

    const result = await repo.updateWithVersion(conn, "a1", "u1", 1, {
      eventName: "Updated",
    });

    expect(result).toEqual(returned);
    expect(conn.update).toHaveBeenCalledTimes(1);
    expect(conn.set).toHaveBeenCalledTimes(1);
  });

  test("returns empty array when version mismatch", async () => {
    const conn = { ...makeUpdateConn([]) } as any;

    const result = await repo.updateWithVersion(conn, "a1", "u1", 99, {
      eventName: "Stale",
    });

    expect(result).toEqual([]);
  });
});

describe("updateByIdWithVersion", () => {
  test("updates an achievement by id with optimistic locking", async () => {
    const returned = [{ id: "a1", version: 2, eventName: "Corrected" }];
    const conn = { ...makeUpdateConn(returned) } as any;

    const result = await repo.updateByIdWithVersion(conn, "a1", 1, {
      eventName: "Corrected",
    });

    expect(result).toEqual(returned);
    expect(conn.update).toHaveBeenCalledTimes(1);
    expect(conn.set).toHaveBeenCalledWith(
      expect.objectContaining({ eventName: "Corrected" }),
    );
    expect(conn.where).toHaveBeenCalledTimes(1);
  });
});

function makeDeleteWithReturningConn(returned: any[] = []) {
  const returning = mock(async () => returned);
  const where = mock(() => ({ returning }));
  const del = mock(() => ({ where }));
  return { delete: del, where, returning };
}

describe("deleteWithVersion", () => {
  test("deletes with optimistic lock and returns rows", async () => {
    const returned = [{ id: "a1" }];
    const conn = makeDeleteWithReturningConn(returned) as any;

    const result = await repo.deleteWithVersion(conn, "a1", "u1", 1);

    expect(result).toEqual(returned);
    expect(conn.delete).toHaveBeenCalledTimes(1);
    expect(conn.where).toHaveBeenCalledTimes(1);
    expect(conn.returning).toHaveBeenCalledTimes(1);
  });

  test("returns empty array when version mismatch", async () => {
    const conn = makeDeleteWithReturningConn([]) as any;

    const result = await repo.deleteWithVersion(conn, "a1", "u1", 99);

    expect(result).toEqual([]);
  });
});

describe("createAchievementRepo", () => {
  test("returns object with all repo methods", () => {
    const r = createAchievementRepo();

    expect(r).toHaveProperty("listByUserId");
    expect(r).toHaveProperty("countByUserId");
    expect(r).toHaveProperty("countAll");
    expect(r).toHaveProperty("insert");
    expect(r).toHaveProperty("findByIdForUser");
    expect(r).toHaveProperty("update");
    expect(r).toHaveProperty("updateWithVersion");
    expect(r).toHaveProperty("updateByIdWithVersion");
    expect(r).toHaveProperty("deleteWithVersion");
    expect(r).toHaveProperty("adminList");
    expect(r).toHaveProperty("getById");
    expect(r).toHaveProperty("updateStatus");
    expect(typeof r.listByUserId).toBe("function");
    expect(typeof r.countByUserId).toBe("function");
    expect(typeof r.countAll).toBe("function");
    expect(typeof r.insert).toBe("function");
    expect(typeof r.findByIdForUser).toBe("function");
    expect(typeof r.update).toBe("function");
    expect(typeof r.updateWithVersion).toBe("function");
    expect(typeof r.updateByIdWithVersion).toBe("function");
    expect(typeof r.deleteWithVersion).toBe("function");
    expect(typeof r.adminList).toBe("function");
    expect(typeof r.getById).toBe("function");
    expect(typeof r.updateStatus).toBe("function");
  });
});
