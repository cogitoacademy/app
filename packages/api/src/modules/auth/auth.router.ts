import { z } from "zod";

import { protectedProcedure, studentProcedure } from "../../procedures";
import {
  deleteAccountInput,
  updateProfileInput,
  searchStudentsInput,
} from "./auth.types";
import type { AuthHandler } from "./auth.handler";

export function createAuthRouter(handler: AuthHandler) {
  return {
    me: protectedProcedure
      .route({
        method: "POST",
        path: "/auth/me",
        tags: ["Auth"],
        summary: "Get current user",
        description:
          "Returns the authenticated user with student profile, tutor profile, and wallet data",
      })
      .input(z.void())
      .handler(handler.me),

    getProfile: protectedProcedure
      .route({
        method: "POST",
        path: "/auth/profile/get",
        tags: ["Auth"],
        summary: "Get student profile",
        description: "Returns the authenticated user's student profile",
      })
      .input(z.void())
      .handler(handler.getProfile),

    updateProfile: protectedProcedure
      .route({
        method: "POST",
        path: "/auth/profile/update",
        tags: ["Auth"],
        summary: "Update student profile",
        description:
          "Creates or updates the authenticated user's student profile",
      })
      .input(updateProfileInput)
      .handler(handler.updateProfile),

    searchStudents: studentProcedure
      .route({
        method: "POST",
        path: "/auth/students/search",
        tags: ["Auth"],
        summary: "Search students",
        description:
          "Student-only: returns up to ten students matching a name or email (F16 — tutors/admins get FORBIDDEN; the lookup exists for the group-booking invite UI)",
      })
      .input(searchStudentsInput)
      .handler(handler.searchStudents),

    deleteAccount: studentProcedure
      .route({
        method: "POST",
        path: "/auth/account/delete",
        tags: ["Auth"],
        summary: "Delete the current student's account",
        description:
          "Permanently deletes a student account with no bookings, payments, Marks, class enrollments, or referral history. Requires the account email and, for password accounts, the current password. Blocked accounts must contact support.",
      })
      .input(deleteAccountInput)
      .handler(handler.deleteAccount),
  };
}
