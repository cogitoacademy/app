import type { z } from "zod";
import type { DbType } from "../../lib/db";
import { log } from "../../lib/logger";
import type { AuditPort } from "../audit/audit.service";
import {
  AccountDeletionBlockedError,
  AccountDeletionUnsupportedRoleError,
  ProfileNotFoundError,
} from "./auth.errors";
import type {
  AuthRepo,
  StudentProfileRow,
  TutorProfileRow,
  UserDeletionState,
} from "./auth.repo";
import { updateProfileInput } from "./auth.types";
import type { AuthWalletPort } from "./index";

export type UpdateProfileInput = z.infer<typeof updateProfileInput>;

export interface MeResult {
  profile: StudentProfileRow | null;
  tutorProfile: TutorProfileRow | null;
  wallet: {
    id: string;
    totalBalance: number;
    heldBalance: number;
    availableBalance: number;
  };
}

export type AuthService = ReturnType<typeof createAuthService>;

export function createAuthService(deps: {
  authRepo: AuthRepo;
  walletPort: AuthWalletPort;
  db: DbType;
  audit: AuditPort;
  revokeSessions: (userId: string) => Promise<void>;
}) {
  const { authRepo, walletPort, db, audit, revokeSessions } = deps;

  async function me(userId: string): Promise<MeResult> {
    const [profile, tutorProfile, walletSnapshot] = await Promise.all([
      authRepo.getStudentProfile(db, userId),
      authRepo.getTutorProfile(db, userId),
      walletPort.getOrCreate(userId),
    ]);

    return {
      profile: profile ?? null,
      tutorProfile: tutorProfile ?? null,
      wallet: {
        id: walletSnapshot.id,
        totalBalance: walletSnapshot.totalBalance,
        heldBalance: walletSnapshot.heldBalance,
        availableBalance: walletSnapshot.availableBalance,
      },
    };
  }

  async function getProfile(userId: string): Promise<StudentProfileRow> {
    const profile = await authRepo.getStudentProfile(db, userId);
    if (!profile) throw new ProfileNotFoundError(userId);
    return profile;
  }

  async function updateProfile(
    userId: string,
    input: UpdateProfileInput,
  ): Promise<StudentProfileRow> {
    const existing = await authRepo.getStudentProfile(db, userId);
    if (existing) return authRepo.upsertProfile(db, userId, input);
    return authRepo.createProfile(db, userId, input);
  }

  async function searchStudents(
    requesterId: string,
    query: string,
    limit: number,
  ) {
    return authRepo.searchStudents(db, query.trim(), requesterId, limit);
  }

  async function getAccountDeletionState(
    userId: string,
  ): Promise<UserDeletionState> {
    const state = await authRepo.getUserDeletionState(db, userId);
    if (!state) throw new ProfileNotFoundError(userId);
    return state;
  }

  async function deleteAccount(userId: string): Promise<{ deleted: true }> {
    const state = await getAccountDeletionState(userId);
    if (state.role !== "student") {
      throw new AccountDeletionUnsupportedRoleError(userId, state.role);
    }

    try {
      await db.transaction(async (tx) => {
        // Re-read under a row lock so a concurrent booking/payment cannot add
        // history between the blocker check and the delete.
        const locked = await authRepo.lockUserForDeletion(tx, userId);
        if (!locked) throw new ProfileNotFoundError(userId);
        if (locked.role !== "student") {
          throw new AccountDeletionUnsupportedRoleError(userId, locked.role);
        }

        const blockers = await authRepo.findAccountDeletionBlockers(tx, userId);
        if (blockers.length > 0) {
          throw new AccountDeletionBlockedError(userId, blockers);
        }

        await authRepo.deleteOwnedReferralCodes(tx, userId);
        await authRepo.deleteUser(tx, userId);
        await audit.record({
          db: tx,
          actorId: null,
          actorType: "system",
          action: "account_deleted",
          targetId: userId,
          targetType: "user",
          details: { reason: "self_service", role: state.role },
        });
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new AccountDeletionBlockedError(userId, ["foreign_key"]);
      }
      throw error;
    }

    // Best-effort: the account row is already gone, so a failure here cannot
    // make the deletion unsuccessful. createContext also rejects sessions
    // whose user row no longer exists.
    try {
      await revokeSessions(userId);
    } catch (error) {
      log({
        level: "warn",
        action: "account_delete_session_revoke_failed",
        userId,
        error: { message: String(error) },
      });
    }

    return { deleted: true };
  }

  return {
    me,
    getProfile,
    updateProfile,
    searchStudents,
    getAccountDeletionState,
    deleteAccount,
  };
}

function isForeignKeyViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: unknown; cause?: unknown };
  if (candidate.code === "23503") return true;
  return isForeignKeyViolation(candidate.cause);
}
