import type { Context } from "../../context";
import { withDomainMap } from "../../lib/handler-utils";
import { z } from "zod";
import {
  AccountDeletionConfirmationError,
  AccountDeletionInvalidPasswordError,
  AccountDeletionPasswordRequiredError,
  mapAuthError,
  StudentSearchForbiddenError,
} from "./auth.errors";
import type {
  deleteAccountInput,
  updateProfileInput,
  searchStudentsInput,
} from "./auth.types";
import type { AuthService, MeResult } from "./auth.service";
import { USER_ROLE } from "../../shared/constants";

type UpdateProfileInput = z.infer<typeof updateProfileInput>;
type SearchStudentsInput = z.infer<typeof searchStudentsInput>;
type DeleteAccountInput = z.infer<typeof deleteAccountInput>;

export type { MeResult };

export interface AuthHandlerDeps {
  /** Verifies the current session's password when the account has one. */
  verifyPassword?: (input: {
    headers: Headers;
    password: string;
  }) => Promise<boolean>;
}

export type AuthHandler = ReturnType<typeof createAuthHandler>;

export function createAuthHandler(
  authService: AuthService,
  deps: AuthHandlerDeps = {},
) {
  return {
    me: async ({ context }: { context: Context }) => {
      return withDomainMap(async () => {
        const result = await authService.me(context.session!.user.id);
        return {
          user: context.session!.user,
          profile: result.profile,
          tutorProfile: result.tutorProfile,
          wallet: result.wallet,
        };
      }, mapAuthError);
    },

    getProfile: async ({ context }: { context: Context }) => {
      return withDomainMap(
        () => authService.getProfile(context.session!.user.id),
        mapAuthError,
      );
    },

    updateProfile: async ({
      context,
      input,
    }: {
      context: Context;
      input: UpdateProfileInput;
    }) => {
      return withDomainMap(
        () => authService.updateProfile(context.session!.user.id, input),
        mapAuthError,
      );
    },

    searchStudents: async ({
      context,
      input,
    }: {
      context: Context;
      input: SearchStudentsInput;
    }) => {
      return withDomainMap(async () => {
        // Group-booking invites are created by students; tutors/admins have
        // their own surfaces and must not harvest student emails (M8).
        const role = (context.session!.user as { role?: string }).role;
        if (role !== USER_ROLE.STUDENT) {
          throw new StudentSearchForbiddenError(context.session!.user.id);
        }
        const students = await authService.searchStudents(
          context.session!.user.id,
          input.query,
          input.limit,
        );
        // Keep the lookup useful for group invites without turning it into a
        // directory of student email addresses. Email matching happens inside
        // the repository; only the safe identity projection leaves the API.
        return students.map((student) => ({
          id: student.id,
          name: student.name,
          image: student.image,
        }));
      }, mapAuthError);
    },

    deleteAccount: async ({
      context,
      input,
    }: {
      context: Context;
      input: DeleteAccountInput;
    }) => {
      const userId = context.session!.user.id;
      return withDomainMap(async () => {
        const state = await authService.getAccountDeletionState(userId);
        if (
          state.email.trim().toLowerCase() !==
          input.confirmEmail.trim().toLowerCase()
        ) {
          throw new AccountDeletionConfirmationError(userId);
        }

        if (state.hasPassword) {
          if (!input.password) {
            throw new AccountDeletionPasswordRequiredError(userId);
          }
          const verified =
            (await deps
              .verifyPassword?.({
                headers: context.headers,
                password: input.password,
              })
              .catch(() => false)) ?? false;
          if (!verified) {
            throw new AccountDeletionInvalidPasswordError(userId);
          }
        }

        return authService.deleteAccount(userId);
      }, mapAuthError);
    },
  };
}
