import { describe, test, expect, mock } from "bun:test";
import {
  validateUpdate,
  validateAdminUpdate,
  validateDelete,
  createAchievementService,
} from "../../modules/achievement/achievement.service";
import {
  AchievementNotEditableError,
  AchievementNotFoundError,
  OptimisticLockError,
} from "../../modules/achievement/achievement.errors";

function makeAchievement(overrides: Partial<{ status: string }> = {}) {
  return { id: "a1", status: "pending", ...overrides } as any;
}

function makeDb() {
  return {
    transaction: mock(async (fn: any) => fn({})),
  } as any;
}

describe("Achievement Service", () => {
  test("does not notify when the insert returns no row", async () => {
    const notification = mock(async () => {});
    const service = createAchievementService({
      achievementRepo: { insert: mock(async () => null) } as any,
      auditPort: { record: mock(async () => {}) } as any,
      notificationPort: { writeBestEffort: notification } as any,
      db: makeDb(),
    });

    await expect(
      service.create("student1", {
        eventName: "Contest",
        category: "competition",
        award: "Gold",
        level: "National",
      } as any),
    ).resolves.toBeNull();
    expect(notification).not.toHaveBeenCalled();
  });

  describe("validateUpdate", () => {
    test("does not throw for pending achievement", () => {
      expect(() =>
        validateUpdate(makeAchievement({ status: "pending" })),
      ).not.toThrow();
    });

    test("throws AchievementNotEditableError for undefined achievement", () => {
      expect(() => validateUpdate(undefined)).toThrow(
        AchievementNotEditableError,
      );
    });

    test("throws AchievementNotEditableError for approved achievement", () => {
      expect(() =>
        validateUpdate(makeAchievement({ status: "approved" })),
      ).toThrow(AchievementNotEditableError);
    });

    test("throws AchievementNotEditableError for rejected achievement", () => {
      expect(() =>
        validateUpdate(makeAchievement({ status: "rejected" })),
      ).toThrow(AchievementNotEditableError);
    });
  });

  describe("validateDelete", () => {
    test("does not throw for pending achievement", () => {
      expect(() =>
        validateDelete(makeAchievement({ status: "pending" })),
      ).not.toThrow();
    });

    test("throws AchievementNotEditableError for undefined achievement", () => {
      expect(() => validateDelete(undefined)).toThrow(
        AchievementNotEditableError,
      );
    });

    test("allows deleting reviewed achievements owned by the student", () => {
      for (const status of [
        "pending_review",
        "approved",
        "rejected",
        "archived",
      ]) {
        expect(() => validateDelete(makeAchievement({ status }))).not.toThrow();
      }
    });

    test("rejects unsupported achievement states", () => {
      expect(() =>
        validateDelete(makeAchievement({ status: "draft" })),
      ).toThrow(AchievementNotEditableError);
    });
  });

  describe("validateAdminUpdate", () => {
    test("allows pending and pending_review achievements", () => {
      expect(() =>
        validateAdminUpdate(makeAchievement({ status: "pending" })),
      ).not.toThrow();
      expect(() =>
        validateAdminUpdate(makeAchievement({ status: "pending_review" })),
      ).not.toThrow();
    });

    test("rejects approved, rejected, and missing achievements", () => {
      expect(() =>
        validateAdminUpdate(makeAchievement({ status: "approved" })),
      ).toThrow(AchievementNotEditableError);
      expect(() =>
        validateAdminUpdate(makeAchievement({ status: "rejected" })),
      ).toThrow(AchievementNotEditableError);
      expect(() => validateAdminUpdate(undefined)).toThrow(
        AchievementNotEditableError,
      );
    });
  });

  describe("adminReview", () => {
    test("escapes eventName in the notification body (R9)", async () => {
      const notificationPort = {
        writeBestEffort: mock(async () => {}),
      };
      const auditPort = { record: mock(async () => {}) };
      const achievementRepo = {
        getById: mock(async () => ({
          id: "a1",
          userId: "u1",
          eventName: '<script>alert("xss")</script>',
          status: "pending",
        })),
        updateStatus: mock(async () => ({ id: "a1" })),
      };
      const service = createAchievementService({
        achievementRepo: achievementRepo as any,
        auditPort: auditPort as any,
        notificationPort: notificationPort as any,
        db: makeDb() as any,
      });

      await service.adminReview("admin1", {
        achievementId: "a1",
        status: "approved",
      });

      expect(notificationPort.writeBestEffort).toHaveBeenCalledTimes(1);
      const body = notificationPort.writeBestEffort.mock.calls[0][0].body;
      expect(body).toContain("&lt;script&gt;");
      expect(body).not.toContain("<script>");
    });

    test("escapes adminNote in the rejection body (R9)", async () => {
      const notificationPort = {
        writeBestEffort: mock(async () => {}),
      };
      const auditPort = { record: mock(async () => {}) };
      const achievementRepo = {
        getById: mock(async () => ({
          id: "a1",
          userId: "u1",
          eventName: "Safe name",
          status: "pending",
        })),
        updateStatus: mock(async () => ({ id: "a1" })),
      };
      const service = createAchievementService({
        achievementRepo: achievementRepo as any,
        auditPort: auditPort as any,
        notificationPort: notificationPort as any,
        db: makeDb() as any,
      });

      await service.adminReview("admin1", {
        achievementId: "a1",
        status: "rejected",
        adminNote: "<img src=x onerror=alert(1)>",
      });

      const body = notificationPort.writeBestEffort.mock.calls[0][0].body;
      expect(body).toContain("&lt;img");
      expect(body).not.toContain("<img");
    });

    test("F12: archives an approved achievement and notifies the owner", async () => {
      const notificationPort = {
        writeBestEffort: mock(async () => {}),
      };
      const auditPort = { record: mock(async () => {}) };
      const achievementRepo = {
        getById: mock(async () => ({
          id: "a1",
          userId: "u1",
          eventName: "Regional Olympiad",
          status: "approved",
        })),
        updateStatus: mock(async () => ({ id: "a1", status: "archived" })),
      };
      const service = createAchievementService({
        achievementRepo: achievementRepo as any,
        auditPort: auditPort as any,
        notificationPort: notificationPort as any,
        db: makeDb() as any,
      });

      const result = await service.adminReview("admin1", {
        achievementId: "a1",
        status: "archived",
      });

      expect(result).toEqual({ id: "a1", status: "archived" });
      expect(achievementRepo.updateStatus).toHaveBeenCalledWith(
        expect.anything(),
        "a1",
        "archived",
        undefined,
        "approved",
        undefined,
      );
      const notif = notificationPort.writeBestEffort.mock.calls[0][0];
      expect(notif.title).toBe("Achievement archived");
      expect(notif.body).toContain("Regional Olympiad");
      expect(auditPort.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "achievement_archived",
          targetId: "a1",
        }),
      );
    });

    test("F12: restores an archived achievement back to approved", async () => {
      const notificationPort = {
        writeBestEffort: mock(async () => {}),
      };
      const auditPort = { record: mock(async () => {}) };
      const achievementRepo = {
        getById: mock(async () => ({
          id: "a1",
          userId: "u1",
          eventName: "Regional Olympiad",
          status: "archived",
        })),
        updateStatus: mock(async () => ({ id: "a1", status: "approved" })),
      };
      const service = createAchievementService({
        achievementRepo: achievementRepo as any,
        auditPort: auditPort as any,
        notificationPort: notificationPort as any,
        db: makeDb() as any,
      });

      const result = await service.adminReview("admin1", {
        achievementId: "a1",
        status: "approved",
      });

      expect(result).toEqual({ id: "a1", status: "approved" });
      expect(achievementRepo.updateStatus).toHaveBeenCalledWith(
        expect.anything(),
        "a1",
        "approved",
        undefined,
        "archived",
        undefined,
      );
      const notif = notificationPort.writeBestEffort.mock.calls[0][0];
      expect(notif.title).toBe("Achievement approved");
    });

    test("F12: rejects review transitions from unrelated states (e.g. rejected → archived is allowed, draft → archived is not)", async () => {
      const achievementRepo = {
        getById: mock(async () => ({
          id: "a1",
          userId: "u1",
          eventName: "Draft",
          status: "draft",
        })),
        updateStatus: mock(async () => ({ id: "a1", status: "archived" })),
      };
      const service = createAchievementService({
        achievementRepo: achievementRepo as any,
        auditPort: { record: mock(async () => {}) } as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: makeDb() as any,
      });

      await expect(
        service.adminReview("admin1", {
          achievementId: "a1",
          status: "archived",
        }),
      ).rejects.toThrow(AchievementNotEditableError);
    });
  });

  describe("admin soft deletion", () => {
    test("rejects a missing record and a lost delete version race", async () => {
      const transaction = mock(async (fn: any) => fn({ id: "tx" }));
      const service = createAchievementService({
        achievementRepo: {
          getById: mock(async () => null),
          softDelete: mock(async () => null),
        } as any,
        auditPort: { record: mock(async () => {}) } as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: { transaction } as any,
      });

      await expect(
        service.adminDelete("admin1", "missing"),
      ).rejects.toBeInstanceOf(AchievementNotFoundError);
      const racedService = createAchievementService({
        achievementRepo: {
          getById: mock(async () => ({ ...makeAchievement(), version: 3 })),
          softDelete: mock(async () => null),
        } as any,
        auditPort: { record: mock(async () => {}) } as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: { transaction } as any,
      });
      await expect(
        racedService.adminDelete("admin1", "a1"),
      ).rejects.toBeInstanceOf(OptimisticLockError);
    });

    test("deletes and audits in the same transaction", async () => {
      const tx = { id: "tx" };
      const transaction = mock(async (fn: any) => fn(tx));
      const softDelete = mock(async () => ({
        id: "a1",
        deletedAt: new Date(),
      }));
      const record = mock(async () => {});
      const service = createAchievementService({
        achievementRepo: {
          getById: mock(async () => makeAchievement()),
          softDelete,
        } as any,
        auditPort: { record } as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: { transaction } as any,
      });

      await service.adminDelete("admin1", "a1");

      expect(softDelete).toHaveBeenCalledWith(tx, "a1", undefined);
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ db: tx, action: "achievement_deleted" }),
      );
    });

    test("propagates audit failure through the delete transaction", async () => {
      const tx = { id: "tx" };
      let rolledBack = false;
      const transaction = mock(async (fn: any) => {
        try {
          return await fn(tx);
        } catch (error) {
          rolledBack = true;
          throw error;
        }
      });
      const softDelete = mock(async () => ({
        id: "a1",
        deletedAt: new Date(),
      }));
      const record = mock(async () => {
        throw new Error("audit failed");
      });
      const service = createAchievementService({
        achievementRepo: {
          getById: mock(async () => makeAchievement()),
          softDelete,
        } as any,
        auditPort: { record } as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: { transaction } as any,
      });

      await expect(service.adminDelete("admin1", "a1")).rejects.toThrow(
        "audit failed",
      );

      expect(softDelete).toHaveBeenCalledWith(tx, "a1", undefined);
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ db: tx, action: "achievement_deleted" }),
      );
      expect(rolledBack).toBe(true);
    });

    test("restores and audits in the same transaction", async () => {
      const tx = { id: "tx" };
      const transaction = mock(async (fn: any) => fn(tx));
      const restore = mock(async () => ({ id: "a1", deletedAt: null }));
      const record = mock(async () => {});
      const service = createAchievementService({
        achievementRepo: {
          getById: mock(async () => makeAchievement()),
          restore,
        } as any,
        auditPort: { record } as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: { transaction } as any,
      });

      await service.adminRestore("admin1", "a1");

      expect(restore).toHaveBeenCalledWith(tx, "a1", undefined);
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ db: tx, action: "achievement_restored" }),
      );
    });

    test("rejects a missing record and a lost restore version race", async () => {
      const transaction = mock(async (fn: any) => fn({ id: "tx" }));
      const dependencies = {
        auditPort: { record: mock(async () => {}) } as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: { transaction } as any,
      };
      const missingService = createAchievementService({
        ...dependencies,
        achievementRepo: {
          getById: mock(async () => null),
          restore: mock(async () => null),
        } as any,
      });
      await expect(
        missingService.adminRestore("admin1", "missing"),
      ).rejects.toBeInstanceOf(AchievementNotFoundError);

      const racedService = createAchievementService({
        ...dependencies,
        achievementRepo: {
          getById: mock(async () => ({ ...makeAchievement(), version: 3 })),
          restore: mock(async () => null),
        } as any,
      });
      await expect(
        racedService.adminRestore("admin1", "a1"),
      ).rejects.toBeInstanceOf(OptimisticLockError);
    });
  });

  describe("adminUpdate", () => {
    test("updates pending content and records before/after audit state", async () => {
      const auditPort = {
        record: mock(async () => {}),
      };
      const repo = {
        getById: mock(async () => ({
          id: "a1",
          userId: "u1",
          eventName: "Old name",
          category: "competition",
          award: "Gold",
          level: "National",
          subjects: null,
          status: "pending",
          version: 4,
        })),
        updateByIdWithVersion: mock(async () => [
          {
            id: "a1",
            userId: "u1",
            eventName: "Corrected name",
            category: "competition",
            award: "Gold",
            level: "International",
            location: "Geneva, Switzerland",
            description:
              "Ranked 1st among 1,000 participants across 20 countries.",
            status: "pending",
            version: 5,
          },
        ]),
      };
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: auditPort as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: makeDb(),
      });

      const result = await service.adminUpdate("admin1", {
        id: "a1",
        version: 4,
        data: {
          eventName: "Corrected name",
          level: "International",
          location: "Geneva, Switzerland",
          description:
            "Ranked 1st among 1,000 participants across 20 countries.",
        },
      });

      expect(result.version).toBe(5);
      expect(repo.updateByIdWithVersion).toHaveBeenCalledWith(
        expect.anything(),
        "a1",
        4,
        {
          eventName: "Corrected name",
          level: "International",
          location: "Geneva, Switzerland",
          description:
            "Ranked 1st among 1,000 participants across 20 countries.",
        },
      );
      expect(auditPort.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: "admin1",
          action: "achievement_admin_updated",
          targetId: "a1",
          targetType: "achievement",
          beforeState: expect.objectContaining({
            eventName: "Old name",
            subjects: null,
          }),
          afterState: expect.objectContaining({
            eventName: "Corrected name",
            level: "International",
          }),
          details: { previousStatus: "pending" },
        }),
      );
    });

    test("throws on a stale admin correction", async () => {
      const repo = {
        getById: mock(async () => ({
          id: "a1",
          userId: "u1",
          status: "pending",
          version: 4,
        })),
        updateByIdWithVersion: mock(async () => []),
      };
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: { record: mock(async () => {}) } as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: makeDb(),
      });

      await expect(
        service.adminUpdate("admin1", {
          id: "a1",
          version: 4,
          data: { eventName: "Stale correction" },
        }),
      ).rejects.toThrow(/modified by another transaction/i);
    });
  });

  describe("adminSetDocumentation", () => {
    test("updates an approved achievement photo and records before/after state", async () => {
      const auditPort = { record: mock(async () => {}) };
      const repo = {
        getById: mock(async () => ({
          id: "a1",
          userId: "u1",
          status: "approved",
          documentationUrl: null,
          version: 4,
        })),
        updateByIdWithVersion: mock(async () => [
          {
            id: "a1",
            userId: "u1",
            status: "approved",
            documentationUrl: "https://example.com/awarding-photo.jpg",
            version: 5,
          },
        ]),
      };
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: auditPort as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: makeDb(),
      });

      const result = await service.adminSetDocumentation("admin1", {
        achievementId: "a1",
        version: 4,
        documentationUrl: "https://example.com/awarding-photo.jpg",
      });

      expect(result.version).toBe(5);
      expect(repo.updateByIdWithVersion).toHaveBeenCalledWith(
        expect.anything(),
        "a1",
        4,
        { documentationUrl: "https://example.com/awarding-photo.jpg" },
      );
      expect(auditPort.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: "admin1",
          action: "achievement_documentation_updated",
          targetId: "a1",
          targetType: "achievement",
          beforeState: { documentationUrl: null },
          afterState: {
            documentationUrl: "https://example.com/awarding-photo.jpg",
          },
          details: { previousStatus: "approved" },
        }),
      );
    });

    test("rejects a missing achievement", async () => {
      const repo = {
        getById: mock(async () => undefined),
        updateByIdWithVersion: mock(async () => []),
      };
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: { record: mock(async () => {}) } as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: makeDb(),
      });

      await expect(
        service.adminSetDocumentation("admin1", {
          achievementId: "missing",
          version: 1,
          documentationUrl: null,
        }),
      ).rejects.toThrow(/achievement not found/i);
    });

    test("rejects a soft-deleted achievement", async () => {
      const repo = {
        getById: mock(async () => ({
          id: "a1",
          userId: "u1",
          status: "approved",
          documentationUrl: null,
          deletedAt: new Date(),
          version: 4,
        })),
        updateByIdWithVersion: mock(async () => []),
      };
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: { record: mock(async () => {}) } as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: makeDb(),
      });

      await expect(
        service.adminSetDocumentation("admin1", {
          achievementId: "a1",
          version: 4,
          documentationUrl: null,
        }),
      ).rejects.toThrow(/achievement not found/i);
    });

    test("throws on a stale photo update", async () => {
      const repo = {
        getById: mock(async () => ({
          id: "a1",
          userId: "u1",
          status: "approved",
          documentationUrl: null,
          version: 4,
        })),
        updateByIdWithVersion: mock(async () => []),
      };
      const service = createAchievementService({
        achievementRepo: repo as any,
        auditPort: { record: mock(async () => {}) } as any,
        notificationPort: { writeBestEffort: mock(async () => {}) } as any,
        db: makeDb(),
      });

      await expect(
        service.adminSetDocumentation("admin1", {
          achievementId: "a1",
          version: 3,
          documentationUrl: "https://example.com/awarding-photo.jpg",
        }),
      ).rejects.toThrow(/modified by another transaction/i);
    });
  });
});
