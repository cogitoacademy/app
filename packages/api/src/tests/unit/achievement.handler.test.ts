import { describe, test, expect, mock } from "bun:test";
import { createAchievementHandler } from "../../modules/achievement/achievement.handler";
import { createAchievementService } from "../../modules/achievement/achievement.service";
import {
  validateUpdate,
  validateDelete,
} from "../../modules/achievement/achievement.service";
import { ACHIEVEMENT_STATUS } from "../../shared/constants";
import {
  AchievementNotFoundError,
  AchievementNotEditableError,
  OptimisticLockError,
} from "../../modules/achievement/achievement.errors";

function makeDb() {
  return {
    transaction: mock(async (fn: any) => {
      return fn({
        ...makeDb(),
      });
    }),
  } as any;
}

function makeAchievementRepo(overrides: Record<string, unknown> = {}) {
  return {
    listByUserId: mock(async () => []),
    countByUserId: mock(async () => []),
    countAll: mock(async () => []),
    insert: mock(async () => ({ id: "a1", userId: "u1" })),
    findByIdForUser: mock(async () => ({
      id: "a1",
      userId: "u1",
      status: ACHIEVEMENT_STATUS.PENDING,
      version: 1,
    })),
    update: mock(async () => ({ id: "a1", userId: "u1" })),
    updateWithVersion: mock(async () => [{ id: "a1", userId: "u1" }]),
    updateByIdWithVersion: mock(async () => [{ id: "a1", userId: "u1" }]),
    deleteRow: mock(async () => undefined),
    deleteWithVersion: mock(async () => [{ id: "a1" }]),
    adminList: mock(async () => []),
    getById: mock(async () => ({
      id: "a1",
      eventName: "Olympiad",
      status: ACHIEVEMENT_STATUS.PENDING_REVIEW,
    })),
    updateStatus: mock(async () => ({
      id: "a1",
      status: "approved",
    })),
    ...overrides,
  };
}

function makeAuditPort() {
  return { record: mock(async () => {}) };
}

function makeNotificationPort() {
  return { writeBestEffort: mock(async () => {}) };
}

function makeContext(userId = "u1") {
  return { session: { user: { id: userId } } } as any;
}

describe("AchievementHandler", () => {
  describe("list", () => {
    test("delegates to achievementService.list", async () => {
      const repo = makeAchievementRepo({
        listByUserId: mock(async () => [{ id: "a1" }]),
      });
      const auditPort = makeAuditPort();
      const db = makeDb();
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: auditPort as any,
        notificationPort: makeNotificationPort() as any,
        db,
      });
      const handler = createAchievementHandler({ achievementService: service });

      const result = await handler.list({ context: makeContext() });

      expect(result).toEqual([{ id: "a1" }]);
    });

    test("passes pagination input to achievementService.list", async () => {
      const list = mock(async () => [{ id: "a1" }]);
      const handler = createAchievementHandler({
        achievementService: { list } as any,
      });
      const input = {
        category: "competition" as const,
        status: "pending" as const,
        limit: 10,
        offset: 20,
      };

      await handler.list({ context: makeContext(), input });

      expect(list).toHaveBeenCalledWith("u1", input);
    });
  });

  describe("stats", () => {
    test("returns aggregate student achievement counts", async () => {
      const repo = makeAchievementRepo({
        countByUserId: mock(async () => [
          { status: "pending", count: 2 },
          { status: "pending_review", count: 1 },
          { status: "approved", count: 4 },
          { status: "rejected", count: 1 },
          { status: "archived", count: 2 },
        ]),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      await expect(service.stats("u1")).resolves.toEqual({
        total: 10,
        approved: 4,
        pending: 3,
        rejected: 1,
        archived: 2,
      });
    });

    test("returns aggregate admin achievement counts", async () => {
      const repo = makeAchievementRepo({
        countAll: mock(async () => [{ status: "approved", count: 2 }]),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      await expect(service.adminStats()).resolves.toEqual({
        total: 2,
        approved: 2,
        pending: 0,
        rejected: 0,
        archived: 0,
      });
    });
  });

  describe("stats handlers", () => {
    test("delegates student stats to the service", async () => {
      const stats = mock(async () => ({ total: 1 }));
      const handler = createAchievementHandler({
        achievementService: { stats } as any,
      });

      await expect(handler.stats({ context: makeContext() })).resolves.toEqual({
        total: 1,
      });
      expect(stats).toHaveBeenCalledWith("u1");
    });

    test("delegates admin stats to the service", async () => {
      const adminStats = mock(async () => ({ total: 2 }));
      const handler = createAchievementHandler({
        achievementService: { adminStats } as any,
      });

      await expect(
        handler.adminStats({ context: makeContext() }),
      ).resolves.toEqual({ total: 2 });
      expect(adminStats).toHaveBeenCalledWith();
    });
  });

  describe("create", () => {
    test("delegates to achievementService.create", async () => {
      const repo = makeAchievementRepo({
        insert: mock(async () => ({
          id: "a1",
          userId: "u1",
          eventName: "Test",
        })),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });
      const handler = createAchievementHandler({ achievementService: service });

      const input = {
        eventName: "Test",
        category: "cat",
        award: "1st",
        level: "regional",
      };
      const result = await handler.create({ context: makeContext(), input });

      expect(result.userId).toBe("u1");
    });
  });

  describe("update", () => {
    test("delegates to achievementService.update", async () => {
      const repo = makeAchievementRepo();
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });
      const handler = createAchievementHandler({ achievementService: service });

      const result = await handler.update({
        context: makeContext(),
        input: { id: "a1", version: 1, data: { eventName: "Updated" } },
      });

      expect(result.id).toBe("a1");
    });
  });

  describe("remove", () => {
    test("delegates to achievementService.remove", async () => {
      const repo = makeAchievementRepo();
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });
      const handler = createAchievementHandler({ achievementService: service });

      await handler.remove({
        context: makeContext(),
        input: { id: "a1", version: 1 },
      });

      expect(repo.deleteWithVersion).toHaveBeenCalled();
    });
  });

  describe("adminUpdate", () => {
    test("delegates to achievementService.adminUpdate", async () => {
      const repo = makeAchievementRepo();
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });
      const handler = createAchievementHandler({ achievementService: service });

      const result = await handler.adminUpdate({
        context: makeContext("admin1"),
        input: {
          id: "a1",
          version: 1,
          data: { eventName: "Corrected" },
        },
      });

      expect(result.id).toBe("a1");
      expect(repo.updateByIdWithVersion).toHaveBeenCalledWith(
        expect.anything(),
        "a1",
        1,
        { eventName: "Corrected" },
      );
    });
  });

  describe("adminSetDocumentation", () => {
    test("delegates to achievementService.adminSetDocumentation", async () => {
      const repo = makeAchievementRepo();
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });
      const handler = createAchievementHandler({ achievementService: service });

      const result = await handler.adminSetDocumentation({
        context: makeContext("admin1"),
        input: {
          achievementId: "a1",
          version: 1,
          documentationUrl: "https://example.com/awarding-photo.jpg",
        },
      });

      expect(result.id).toBe("a1");
      expect(repo.updateByIdWithVersion).toHaveBeenCalledWith(
        expect.anything(),
        "a1",
        1,
        { documentationUrl: "https://example.com/awarding-photo.jpg" },
      );
    });
  });

  describe("adminList", () => {
    test("delegates to achievementService.adminList", async () => {
      const repo = makeAchievementRepo({
        adminList: mock(async () => [{ id: "a1" }]),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });
      const handler = createAchievementHandler({ achievementService: service });

      const result = await handler.adminList({
        context: makeContext(),
        input: { limit: 50, offset: 0 },
      });

      expect(result).toEqual([{ id: "a1" }]);
    });
  });

  describe("adminReview", () => {
    test("delegates to achievementService.adminReview", async () => {
      const repo = makeAchievementRepo();
      const auditPort = makeAuditPort();
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: auditPort as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });
      const handler = createAchievementHandler({ achievementService: service });

      const result = await handler.adminReview({
        context: makeContext("admin1"),
        input: {
          achievementId: "a1",
          status: "approved",
        },
      });

      expect(result.id).toBe("a1");
    });
  });
});

describe("AchievementService", () => {
  describe("list", () => {
    test("delegates to achievementRepo.listByUserId", async () => {
      const repo = makeAchievementRepo({
        listByUserId: mock(async () => [{ id: "a1" }]),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      const result = await service.list("u1");

      expect(repo.listByUserId).toHaveBeenCalledWith(expect.anything(), "u1");
      expect(result).toEqual([{ id: "a1" }]);
    });
  });

  describe("create", () => {
    test("passes input with userId to repo.insert", async () => {
      const repo = makeAchievementRepo({
        insert: mock(async (_db: any, params: any) => ({
          id: "a1",
          ...params,
        })),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      const input = {
        eventName: "Test",
        category: "cat",
        award: "1st",
        level: "regional",
      };
      await service.create("u1", input);

      expect(repo.insert).toHaveBeenCalledWith(expect.anything(), {
        ...input,
        userId: "u1",
      });
    });

    test("writes an in-app notification without email on submit (G17)", async () => {
      const repo = makeAchievementRepo({
        insert: mock(async (_db: any, params: any) => ({
          id: "a1",
          ...params,
        })),
      });
      const notificationPort = makeNotificationPort();
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: notificationPort as any,
        db: makeDb(),
      });

      await service.create("u1", {
        eventName: "Test",
        category: "cat",
        award: "1st",
        level: "regional",
      });

      expect(notificationPort.writeBestEffort).toHaveBeenCalledTimes(1);
      const params = notificationPort.writeBestEffort.mock.calls[0][0];
      expect(params.category).toBe("achievement");
      expect(params.userId).toBe("u1");
      expect(params.emailRequired).toBeUndefined();
      expect(params.eventKey).toBe("achievement.a1.submitted");
    });
  });

  describe("update", () => {
    test("updates when existing achievement is pending", async () => {
      const repo = makeAchievementRepo({
        findByIdForUser: mock(async () => ({
          id: "a1",
          userId: "u1",
          status: ACHIEVEMENT_STATUS.PENDING,
          version: 1,
        })),
        updateWithVersion: mock(async () => [
          { id: "a1", eventName: "Updated" },
        ]),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      const result = await service.update("u1", {
        id: "a1",
        version: 1,
        data: { eventName: "Updated" },
      });

      expect(repo.updateWithVersion).toHaveBeenCalledWith(
        expect.anything(),
        "a1",
        "u1",
        1,
        { eventName: "Updated" },
      );
      expect(result.id).toBe("a1");
    });

    test("throws AchievementNotEditableError when achievement not found", async () => {
      const repo = makeAchievementRepo({
        findByIdForUser: mock(async () => undefined),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      try {
        await service.update("u1", {
          id: "a1",
          version: 1,
          data: { eventName: "X" },
        });
        expect(true).toBe(false);
      } catch (e: any) {
        expect(e).toBeInstanceOf(AchievementNotEditableError);
      }
    });

    test("throws AchievementNotEditableError when achievement status is not pending", async () => {
      const repo = makeAchievementRepo({
        findByIdForUser: mock(async () => ({
          id: "a1",
          userId: "u1",
          status: ACHIEVEMENT_STATUS.APPROVED,
          version: 1,
        })),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      try {
        await service.update("u1", {
          id: "a1",
          version: 1,
          data: { eventName: "X" },
        });
        expect(true).toBe(false);
      } catch (e: any) {
        expect(e).toBeInstanceOf(AchievementNotEditableError);
      }
    });
  });

  describe("remove", () => {
    test("deletes when existing achievement is pending", async () => {
      const repo = makeAchievementRepo({
        findByIdForUser: mock(async () => ({
          id: "a1",
          userId: "u1",
          status: ACHIEVEMENT_STATUS.PENDING,
          version: 1,
        })),
        deleteWithVersion: mock(async () => [{ id: "a1" }]),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      await service.remove("u1", "a1", 1);

      expect(repo.deleteWithVersion).toHaveBeenCalledWith(
        expect.anything(),
        "a1",
        "u1",
        1,
      );
    });

    test("throws AchievementNotEditableError when achievement not found", async () => {
      const repo = makeAchievementRepo({
        findByIdForUser: mock(async () => undefined),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      try {
        await service.remove("u1", "a1", 1);
        expect(true).toBe(false);
      } catch (e: any) {
        expect(e).toBeInstanceOf(AchievementNotEditableError);
      }
    });

    test("allows deleting a reviewed achievement", async () => {
      const repo = makeAchievementRepo({
        findByIdForUser: mock(async () => ({
          id: "a1",
          userId: "u1",
          status: ACHIEVEMENT_STATUS.REJECTED,
          version: 1,
        })),
        deleteWithVersion: mock(async () => [{ id: "a1" }]),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      await service.remove("u1", "a1", 1);

      expect(repo.deleteWithVersion).toHaveBeenCalledWith(
        expect.anything(),
        "a1",
        "u1",
        1,
      );
    });
  });

  describe("adminList", () => {
    test("delegates to repo with input", async () => {
      const repo = makeAchievementRepo({
        adminList: mock(async () => [{ id: "a1" }]),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      const input = { status: "pending_review", limit: 10 };
      await service.adminList(input);

      expect(repo.adminList).toHaveBeenCalledWith(expect.anything(), {
        status: "pending_review",
        deleted: false,
        limit: 10,
        offset: 0,
      });
    });

    test("uses default empty object when no input", async () => {
      const repo = makeAchievementRepo({
        adminList: mock(async () => []),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      await service.adminList();

      expect(repo.adminList).toHaveBeenCalledWith(expect.anything(), {
        status: undefined,
        deleted: false,
        limit: 50,
        offset: 0,
      });
    });
  });

  describe("adminReview", () => {
    test("throws AchievementNotFoundError when achievement does not exist", async () => {
      const repo = makeAchievementRepo({
        getById: mock(async () => undefined),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      try {
        await service.adminReview("admin1", {
          achievementId: "nonexistent",
          status: "approved",
        });
        expect(true).toBe(false);
      } catch (e: any) {
        expect(e).toBeInstanceOf(AchievementNotFoundError);
      }
    });

    test("rejects an achievement that has already been moderated", async () => {
      const repo = makeAchievementRepo({
        getById: mock(async () => ({
          id: "a1",
          status: ACHIEVEMENT_STATUS.APPROVED,
        })),
      });
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        db: makeDb(),
      });

      expect(
        service.adminReview("admin1", {
          achievementId: "a1",
          status: "rejected",
        }),
      ).rejects.toBeInstanceOf(AchievementNotEditableError);
      expect(repo.updateStatus).not.toHaveBeenCalled();
    });

    test("updates status and records audit in transaction", async () => {
      const existing = {
        id: "a1",
        eventName: "Olympiad",
        status: ACHIEVEMENT_STATUS.PENDING_REVIEW,
      };
      const updated = { id: "a1", status: "approved" };
      const repo = makeAchievementRepo({
        getById: mock(async () => existing),
        updateStatus: mock(async () => updated),
      });
      const auditPort = makeAuditPort();
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: auditPort as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      const result = await service.adminReview("admin1", {
        achievementId: "a1",
        status: "approved",
        adminNote: "Looks good",
      });

      expect(result.id).toBe("a1");
      expect(repo.updateStatus).toHaveBeenCalled();
      expect(auditPort.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "achievement_approved",
          targetId: "a1",
        }),
      );
    });

    test("rejects a moderation decision that lost an optimistic race", async () => {
      const existing = {
        id: "a1",
        userId: "owner1",
        eventName: "Olympiad",
        status: ACHIEVEMENT_STATUS.PENDING_REVIEW,
        version: 4,
      };
      const repo = makeAchievementRepo({
        getById: mock(async () => existing),
        updateStatus: mock(async () => undefined),
      });
      const auditPort = makeAuditPort();
      const notificationPort = makeNotificationPort();
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: auditPort as any,
        notificationPort: notificationPort as any,
        db: makeDb(),
      });

      await expect(
        service.adminReview("admin1", {
          achievementId: "a1",
          status: "approved",
        }),
      ).rejects.toBeInstanceOf(OptimisticLockError);
      expect(auditPort.record).not.toHaveBeenCalled();
      expect(notificationPort.writeBestEffort).not.toHaveBeenCalled();
    });

    test("records audit with rejection action", async () => {
      const existing = {
        id: "a1",
        eventName: "Olympiad",
        status: ACHIEVEMENT_STATUS.PENDING_REVIEW,
      };
      const updated = { id: "a1", status: "rejected" };
      const repo = makeAchievementRepo({
        getById: mock(async () => existing),
        updateStatus: mock(async () => updated),
      });
      const auditPort = makeAuditPort();
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: auditPort as any,
        notificationPort: makeNotificationPort() as any,
        db: makeDb(),
      });

      await service.adminReview("admin1", {
        achievementId: "a1",
        status: "rejected",
      });

      expect(auditPort.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "achievement_rejected",
        }),
      );
    });

    test("writes an in-app review notification to the achievement owner without email (G17)", async () => {
      const existing = {
        id: "a1",
        userId: "owner1",
        eventName: "Olympiad",
        status: ACHIEVEMENT_STATUS.PENDING_REVIEW,
      };
      const repo = makeAchievementRepo({
        getById: mock(async () => existing),
        updateStatus: mock(async () => ({ id: "a1", status: "approved" })),
      });
      const notificationPort = makeNotificationPort();
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: makeAuditPort() as any,
        notificationPort: notificationPort as any,
        db: makeDb(),
      });

      await service.adminReview("admin1", {
        achievementId: "a1",
        status: "approved",
      });

      expect(notificationPort.writeBestEffort).toHaveBeenCalledTimes(1);
      const params = notificationPort.writeBestEffort.mock.calls[0][0];
      expect(params.userId).toBe("owner1");
      expect(params.category).toBe("achievement");
      expect(params.emailRequired).toBeUndefined();
      expect(params.eventKey).toBe("achievement.a1.reviewed");
    });
  });
});

describe("AchievementService validation", () => {
  describe("validateUpdate", () => {
    test("does not throw for pending achievement", () => {
      expect(() =>
        validateUpdate({
          id: "a1",
          userId: "u1",
          status: ACHIEVEMENT_STATUS.PENDING,
        } as any),
      ).not.toThrow();
    });

    test("throws AchievementNotEditableError when achievement is undefined", () => {
      expect(() => validateUpdate(undefined)).toThrow(
        AchievementNotEditableError,
      );
    });

    test("throws AchievementNotEditableError for approved achievement", () => {
      expect(() =>
        validateUpdate({
          id: "a1",
          status: ACHIEVEMENT_STATUS.APPROVED,
        } as any),
      ).toThrow(AchievementNotEditableError);
    });

    test("throws AchievementNotEditableError for rejected achievement", () => {
      expect(() =>
        validateUpdate({
          id: "a1",
          status: ACHIEVEMENT_STATUS.REJECTED,
        } as any),
      ).toThrow(AchievementNotEditableError);
    });
  });

  describe("validateDelete", () => {
    test("does not throw for pending achievement", () => {
      expect(() =>
        validateDelete({
          id: "a1",
          userId: "u1",
          status: ACHIEVEMENT_STATUS.PENDING,
        } as any),
      ).not.toThrow();
    });

    test("throws AchievementNotEditableError when achievement is undefined", () => {
      expect(() => validateDelete(undefined)).toThrow(
        AchievementNotEditableError,
      );
    });

    test("throws AchievementNotEditableError for draft achievement", () => {
      expect(() =>
        validateDelete({
          id: "a1",
          status: ACHIEVEMENT_STATUS.DRAFT,
        } as any),
      ).toThrow(AchievementNotEditableError);
    });

    test("allows deleting an archived achievement", () => {
      expect(() =>
        validateDelete({
          id: "a1",
          status: ACHIEVEMENT_STATUS.ARCHIVED,
        } as any),
      ).not.toThrow();
    });
  });
});
