import { describe, test, expect, mock } from "bun:test";
import { createAuthService } from "../../modules/auth/auth.service";
import {
  AccountDeletionBlockedError,
  AccountDeletionUnsupportedRoleError,
  ProfileNotFoundError,
} from "../../modules/auth/auth.errors";

type RepoOverrides = Partial<{
  getUserDeletionState: () => Promise<unknown>;
  findAccountDeletionBlockers: () => Promise<string[]>;
  lockUserForDeletion: () => Promise<unknown>;
  deleteOwnedReferralCodes: () => Promise<void>;
  deleteUser: () => Promise<void>;
  revokeSessions: () => Promise<void>;
}>;

function makeAuthService(overrides: RepoOverrides = {}) {
  const authRepo = {
    getStudentProfile: async () => null,
    getTutorProfile: async () => null,
    upsertProfile: async (
      _db: unknown,
      _userId: string,
      input: Record<string, unknown>,
    ) => input,
    createProfile: async (
      _db: unknown,
      _userId: string,
      input: Record<string, unknown>,
    ) => input,
    searchStudents: async (
      _db: unknown,
      query: string,
      excludeUserId: string,
      _limit: number,
    ) =>
      query === "friend"
        ? [
            {
              id: "friend1",
              name: "Friend",
              email: "friend@example.com",
              excludeUserId,
            },
          ]
        : [],
    getUserDeletionState:
      overrides.getUserDeletionState ??
      (async () => ({
        id: "u1",
        role: "student",
        email: "u1@example.com",
        hasPassword: true,
      })),
    findAccountDeletionBlockers:
      overrides.findAccountDeletionBlockers ?? (async () => []),
    lockUserForDeletion:
      overrides.lockUserForDeletion ??
      (async () => ({
        id: "u1",
        role: "student",
      })),
    deleteOwnedReferralCodes:
      overrides.deleteOwnedReferralCodes ?? (async () => {}),
    deleteUser: overrides.deleteUser ?? (async () => {}),
  };
  const walletPort = {
    getOrCreate: async () => ({
      id: "w1",
      totalBalance: 0,
      heldBalance: 0,
      availableBalance: 0,
    }),
  };
  const audit = { record: mock(async () => {}) };
  const revokeSessions = mock(overrides.revokeSessions ?? (async () => {}));
  const db = {
    transaction: async (run: (tx: unknown) => Promise<unknown>) => run({}),
  } as any;
  return {
    service: createAuthService({
      authRepo: authRepo as any,
      walletPort,
      db,
      audit,
      revokeSessions,
    }),
    audit,
    revokeSessions,
    authRepo,
  };
}

describe("Auth Service", () => {
  describe("updateProfile (blank string validation handled by Zod)", () => {
    const { service } = makeAuthService();

    test("does not throw for valid non-empty fields", async () => {
      await expect(
        service.updateProfile("u1", {
          phoneNumber: "0812345678",
          schoolName: "SMA 1",
        }),
      ).resolves.toBeDefined();
    });

    test("does not throw for undefined optional fields", async () => {
      await expect(
        service.updateProfile("u1", {
          phoneNumber: undefined,
          schoolName: undefined,
        }),
      ).resolves.toBeDefined();
    });

    test("does not throw for valid string fields alongside undefined", async () => {
      await expect(
        service.updateProfile("u1", {
          phoneNumber: "123",
          schoolName: undefined,
        }),
      ).resolves.toBeDefined();
    });
  });

  describe("searchStudents", () => {
    const { service } = makeAuthService();

    test("returns matching students", async () => {
      const result = await service.searchStudents("u1", " friend ", 5);
      expect(result[0]?.id).toBe("friend1");
      expect(result[0]?.excludeUserId).toBe("u1");
    });

    test("returns null when no student matches", async () => {
      expect(service.searchStudents("u1", "missing", 5)).resolves.toEqual([]);
    });
  });

  describe("deleteAccount", () => {
    test("deletes a clean student account, audits it, and revokes sessions", async () => {
      const { service, audit, revokeSessions } = makeAuthService();

      await expect(service.deleteAccount("u1")).resolves.toEqual({
        deleted: true,
      });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "account_deleted",
          targetId: "u1",
          targetType: "user",
          actorId: null,
          actorType: "system",
        }),
      );
      expect(revokeSessions).toHaveBeenCalledWith("u1");
    });

    test("refuses when the account has financial or referral history", async () => {
      const { service, revokeSessions } = makeAuthService({
        findAccountDeletionBlockers: async () => ["payments", "marks"],
      });

      await expect(service.deleteAccount("u1")).rejects.toBeInstanceOf(
        AccountDeletionBlockedError,
      );
      expect(revokeSessions).not.toHaveBeenCalled();
    });

    test("refuses non-student roles", async () => {
      const { service } = makeAuthService({
        getUserDeletionState: async () => ({
          id: "u1",
          role: "tutor",
          email: "t1@example.com",
          hasPassword: true,
        }),
      });

      await expect(service.deleteAccount("u1")).rejects.toBeInstanceOf(
        AccountDeletionUnsupportedRoleError,
      );
    });

    test("treats a foreign-key violation as a blocked deletion", async () => {
      const { service } = makeAuthService({
        deleteUser: async () => {
          throw Object.assign(new Error("fk"), { code: "23503" });
        },
      });

      await expect(service.deleteAccount("u1")).rejects.toBeInstanceOf(
        AccountDeletionBlockedError,
      );
    });

    test("detects a foreign-key violation nested in the error cause", async () => {
      const { service } = makeAuthService({
        deleteUser: async () => {
          throw new Error("wrapped", {
            cause: Object.assign(new Error("fk"), { code: "23503" }),
          });
        },
      });

      await expect(service.deleteAccount("u1")).rejects.toBeInstanceOf(
        AccountDeletionBlockedError,
      );
    });

    test("rethrows unrelated deletion errors", async () => {
      const failure = new Error("connection reset");
      const { service } = makeAuthService({
        deleteUser: async () => {
          throw failure;
        },
      });

      await expect(service.deleteAccount("u1")).rejects.toBe(failure);
    });

    test("returns not found when the state row disappears", async () => {
      const { service } = makeAuthService({
        getUserDeletionState: async () => null,
      });

      await expect(service.deleteAccount("u1")).rejects.toBeInstanceOf(
        ProfileNotFoundError,
      );
    });

    test("returns not found when the locked row disappears", async () => {
      const { service } = makeAuthService({
        lockUserForDeletion: async () => null,
      });

      await expect(service.deleteAccount("u1")).rejects.toBeInstanceOf(
        ProfileNotFoundError,
      );
    });

    test("rechecks the role under the row lock", async () => {
      const { service } = makeAuthService({
        lockUserForDeletion: async () => ({ id: "u1", role: "admin" }),
      });

      await expect(service.deleteAccount("u1")).rejects.toBeInstanceOf(
        AccountDeletionUnsupportedRoleError,
      );
    });

    test("still succeeds when session revocation fails", async () => {
      const { service } = makeAuthService({
        revokeSessions: async () => {
          throw new Error("redis unavailable");
        },
      });

      await expect(service.deleteAccount("u1")).resolves.toEqual({
        deleted: true,
      });
    });
  });
});
