import { describe, test, expect, mock } from "bun:test";
import { createAuthHandler } from "../../modules/auth/auth.handler";
import {
  AccountDeletionBlockedError,
  AccountDeletionUnsupportedRoleError,
  ProfileNotFoundError,
} from "../../modules/auth/auth.errors";
import { createAuthService } from "../../modules/auth/auth.service";

function makeDb() {
  return {
    transaction: mock(async (fn: any) => {
      return fn({
        ...makeDb(),
      });
    }),
  } as any;
}

function makeAuthRepo(overrides: Record<string, unknown> = {}) {
  return {
    getStudentProfile: mock(async () => ({
      id: "p1",
      userId: "u1",
      phoneNumber: "123",
      schoolName: "School",
      gradeLevel: "10",
      parentName: "Parent",
      parentPhone: "456",
      parentEmail: "p@test.com",
    })),
    getTutorProfile: mock(async () => null),
    upsertProfile: mock(async () => ({
      id: "p1",
      userId: "u1",
      phoneNumber: "123",
    })),
    createProfile: mock(async () => ({
      id: "p1",
      userId: "u1",
      phoneNumber: "123",
    })),
    ...overrides,
  };
}

function makeWalletPort() {
  return {
    getOrCreate: mock(async () => ({
      id: "w1",
      totalBalance: 100,
      heldBalance: 0,
      availableBalance: 100,
    })),
  };
}

describe("AuthHandler", () => {
  describe("me", () => {
    test("returns user, profile, tutorProfile, and wallet from authService", async () => {
      const authService = createAuthService({
        authRepo: makeAuthRepo() as any,
        walletPort: makeWalletPort() as any,
        db: makeDb(),
        audit: { record: mock(async () => {}) },
        revokeSessions: mock(async () => {}),
      });
      const handler = createAuthHandler(authService);
      const context = {
        session: { user: { id: "u1", email: "u1@test.com" } },
      } as any;

      const result = await handler.me({ context });

      expect(result.wallet.id).toBe("w1");
      expect(result.wallet.totalBalance).toBe(100);
      expect(result.user.id).toBe("u1");
    });
  });

  describe("getProfile", () => {
    test("calls authService.getProfile with userId from session", async () => {
      const authService = createAuthService({
        authRepo: makeAuthRepo() as any,
        walletPort: makeWalletPort() as any,
        db: makeDb(),
        audit: { record: mock(async () => {}) },
        revokeSessions: mock(async () => {}),
      });
      const handler = createAuthHandler(authService);
      const context = {
        session: { user: { id: "u1" } },
      } as any;

      const result = await handler.getProfile({ context });

      expect(result.userId).toBe("u1");
    });
  });

  describe("updateProfile", () => {
    test("calls authService.updateProfile with userId and input", async () => {
      const authService = createAuthService({
        authRepo: makeAuthRepo() as any,
        walletPort: makeWalletPort() as any,
        db: makeDb(),
        audit: { record: mock(async () => {}) },
        revokeSessions: mock(async () => {}),
      });
      const handler = createAuthHandler(authService);
      const context = {
        session: { user: { id: "u1" } },
      } as any;

      const result = await handler.updateProfile({
        context,
        input: { phoneNumber: "123" },
      });

      expect(result.userId).toBe("u1");
    });
  });

  describe("deleteAccount", () => {
    const state = {
      role: "student",
      email: "u1@test.com",
      hasPassword: true,
    };
    const context = {
      session: { user: { id: "u1", email: "u1@test.com" } },
      headers: new Headers(),
    } as any;

    test("rejects a mismatched confirmation email before deleting", async () => {
      const getAccountDeletionState = mock(async () => state);
      const deleteAccount = mock(async () => ({ deleted: true }));
      const handler = createAuthHandler(
        { getAccountDeletionState, deleteAccount } as any,
        { verifyPassword: mock(async () => true) },
      );

      await expect(
        handler.deleteAccount({
          context,
          input: { confirmEmail: "other@test.com" },
        } as any),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(deleteAccount).not.toHaveBeenCalled();
    });

    test("requires the current password for password accounts", async () => {
      const getAccountDeletionState = mock(async () => state);
      const deleteAccount = mock(async () => ({ deleted: true }));
      const handler = createAuthHandler(
        { getAccountDeletionState, deleteAccount } as any,
        { verifyPassword: mock(async () => true) },
      );

      await expect(
        handler.deleteAccount({
          context,
          input: { confirmEmail: "u1@test.com" },
        } as any),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(deleteAccount).not.toHaveBeenCalled();
    });

    test("rejects an incorrect password", async () => {
      const getAccountDeletionState = mock(async () => state);
      const deleteAccount = mock(async () => ({ deleted: true }));
      const verifyPassword = mock(async () => false);
      const handler = createAuthHandler(
        { getAccountDeletionState, deleteAccount } as any,
        { verifyPassword },
      );

      await expect(
        handler.deleteAccount({
          context,
          input: { confirmEmail: "u1@test.com", password: "wrong" },
        } as any),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(verifyPassword).toHaveBeenCalledTimes(1);
      expect(deleteAccount).not.toHaveBeenCalled();
    });

    test("deletes a Google account with only the email confirmation", async () => {
      const getAccountDeletionState = mock(async () => ({
        ...state,
        hasPassword: false,
      }));
      const deleteAccount = mock(async () => ({ deleted: true }));
      const verifyPassword = mock(async () => false);
      const handler = createAuthHandler(
        { getAccountDeletionState, deleteAccount } as any,
        { verifyPassword },
      );

      await expect(
        handler.deleteAccount({
          context,
          input: { confirmEmail: "u1@test.com" },
        } as any),
      ).resolves.toEqual({ deleted: true });
      expect(verifyPassword).not.toHaveBeenCalled();
      expect(deleteAccount).toHaveBeenCalledWith("u1");
    });

    test("deletes a password account after a correct password", async () => {
      const getAccountDeletionState = mock(async () => state);
      const deleteAccount = mock(async () => ({ deleted: true }));
      const verifyPassword = mock(async () => true);
      const handler = createAuthHandler(
        { getAccountDeletionState, deleteAccount } as any,
        { verifyPassword },
      );

      await expect(
        handler.deleteAccount({
          context,
          input: { confirmEmail: "u1@test.com", password: "correct" },
        } as any),
      ).resolves.toEqual({ deleted: true });
      expect(verifyPassword).toHaveBeenCalledWith({
        headers: context.headers,
        password: "correct",
      });
      expect(deleteAccount).toHaveBeenCalledWith("u1");
    });

    test("treats a throwing password verifier as an incorrect password", async () => {
      const deleteAccount = mock(async () => ({ deleted: true }));
      const handler = createAuthHandler(
        {
          getAccountDeletionState: mock(async () => state),
          deleteAccount,
        } as any,
        {
          verifyPassword: mock(async () => {
            throw new Error("auth unavailable");
          }),
        },
      );

      await expect(
        handler.deleteAccount({
          context,
          input: { confirmEmail: "u1@test.com", password: "correct" },
        } as any),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(deleteAccount).not.toHaveBeenCalled();
    });

    test("treats a missing password verifier as an incorrect password", async () => {
      const deleteAccount = mock(async () => ({ deleted: true }));
      const handler = createAuthHandler({
        getAccountDeletionState: mock(async () => state),
        deleteAccount,
      } as any);

      await expect(
        handler.deleteAccount({
          context,
          input: { confirmEmail: "u1@test.com", password: "correct" },
        } as any),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(deleteAccount).not.toHaveBeenCalled();
    });

    test("maps a blocked account to CONFLICT", async () => {
      const deleteAccount = mock(async () => {
        throw new AccountDeletionBlockedError("u1");
      });
      const handler = createAuthHandler(
        {
          getAccountDeletionState: mock(async () => state),
          deleteAccount,
        } as any,
        { verifyPassword: mock(async () => true) },
      );

      await expect(
        handler.deleteAccount({
          context,
          input: { confirmEmail: "u1@test.com", password: "correct" },
        } as any),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    test("maps an unsupported role to FORBIDDEN", async () => {
      const deleteAccount = mock(async () => {
        throw new AccountDeletionUnsupportedRoleError("u1", "admin");
      });
      const handler = createAuthHandler(
        {
          getAccountDeletionState: mock(async () => state),
          deleteAccount,
        } as any,
        { verifyPassword: mock(async () => true) },
      );

      await expect(
        handler.deleteAccount({
          context,
          input: { confirmEmail: "u1@test.com", password: "correct" },
        } as any),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });
});

describe("AuthService", () => {
  describe("me", () => {
    test("returns profile, tutorProfile, and wallet from Promise.all", async () => {
      const profile = {
        id: "p1",
        userId: "u1",
        phoneNumber: "123",
        schoolName: "School",
        gradeLevel: "10",
        parentName: "Parent",
        parentPhone: "456",
        parentEmail: "p@test.com",
      };
      const tutorProfile = { id: "t1", userId: "u1" };
      const authRepo = makeAuthRepo({
        getStudentProfile: mock(async () => profile),
        getTutorProfile: mock(async () => tutorProfile),
      });
      const walletPort = makeWalletPort();
      const service = createAuthService({
        authRepo: authRepo as any,
        walletPort: walletPort as any,
        db: makeDb(),
        audit: { record: mock(async () => {}) },
        revokeSessions: mock(async () => {}),
      });

      const result = await service.me("u1");

      expect(result.profile).toEqual(profile);
      expect(result.tutorProfile).toEqual(tutorProfile);
      expect(result.wallet.id).toBe("w1");
      expect(result.wallet.totalBalance).toBe(100);
    });

    test("returns null profile when repo returns null", async () => {
      const authRepo = makeAuthRepo({
        getStudentProfile: mock(async () => null),
        getTutorProfile: mock(async () => null),
      });
      const walletPort = makeWalletPort();
      const service = createAuthService({
        authRepo: authRepo as any,
        walletPort: walletPort as any,
        db: makeDb(),
        audit: { record: mock(async () => {}) },
        revokeSessions: mock(async () => {}),
      });

      const result = await service.me("u1");

      expect(result.profile).toBeNull();
      expect(result.tutorProfile).toBeNull();
    });
  });

  describe("getProfile", () => {
    test("returns profile when found", async () => {
      const profile = {
        id: "p1",
        userId: "u1",
        phoneNumber: "123",
        schoolName: "School",
        gradeLevel: "10",
        parentName: "Parent",
        parentPhone: "456",
        parentEmail: "p@test.com",
      };
      const authRepo = makeAuthRepo({
        getStudentProfile: mock(async () => profile),
      });
      const service = createAuthService({
        authRepo: authRepo as any,
        walletPort: makeWalletPort() as any,
        db: makeDb(),
        audit: { record: mock(async () => {}) },
        revokeSessions: mock(async () => {}),
      });

      const result = await service.getProfile("u1");

      expect(result).toEqual(profile);
    });

    test("throws ProfileNotFoundError when profile is null", async () => {
      const authRepo = makeAuthRepo({
        getStudentProfile: mock(async () => null),
      });
      const service = createAuthService({
        authRepo: authRepo as any,
        walletPort: makeWalletPort() as any,
        db: makeDb(),
        audit: { record: mock(async () => {}) },
        revokeSessions: mock(async () => {}),
      });

      try {
        await service.getProfile("u1");
        expect(true).toBe(false);
      } catch (e: any) {
        expect(e).toBeInstanceOf(ProfileNotFoundError);
        expect(e.code).toBe("PROFILE_NOT_FOUND");
        expect(e.details).toEqual({ userId: "u1" });
      }
    });
  });

  describe("updateProfile", () => {
    test("calls upsertProfile when existing profile found", async () => {
      const existingProfile = {
        id: "p1",
        userId: "u1",
        phoneNumber: "123",
      };
      const upserted = { id: "p1", userId: "u1", phoneNumber: "999" };
      const authRepo = makeAuthRepo({
        getStudentProfile: mock(async () => existingProfile),
        upsertProfile: mock(async () => upserted),
      });
      const service = createAuthService({
        authRepo: authRepo as any,
        walletPort: makeWalletPort() as any,
        db: makeDb(),
        audit: { record: mock(async () => {}) },
        revokeSessions: mock(async () => {}),
      });

      const result = await service.updateProfile("u1", { phoneNumber: "999" });

      expect(authRepo.upsertProfile).toHaveBeenCalledWith(
        expect.anything(),
        "u1",
        { phoneNumber: "999" },
      );
      expect(result).toEqual(upserted);
    });

    test("calls createProfile when no existing profile", async () => {
      const created = { id: "p1", userId: "u1", phoneNumber: "123" };
      const authRepo = makeAuthRepo({
        getStudentProfile: mock(async () => null),
        createProfile: mock(async () => created),
      });
      const service = createAuthService({
        authRepo: authRepo as any,
        walletPort: makeWalletPort() as any,
        db: makeDb(),
        audit: { record: mock(async () => {}) },
        revokeSessions: mock(async () => {}),
      });

      const result = await service.updateProfile("u1", { phoneNumber: "123" });

      expect(authRepo.createProfile).toHaveBeenCalledWith(
        expect.anything(),
        "u1",
        { phoneNumber: "123" },
      );
      expect(result).toEqual(created);
    });
  });
});
