import { and, eq, ilike, ne, or, sql } from "drizzle-orm";
import {
  account,
  referralCode,
  studentProfile,
  tutorProfile,
  user,
} from "@cogito-app/db/schema";
import type { DbOrTx } from "../../lib/tx";

export interface ProfileInput {
  phoneNumber?: string;
  schoolName?: string;
  gradeLevel?: string;
  parentName?: string;
  parentPhone?: string;
  parentEmail?: string;
  allowContactRequests?: boolean;
}

export type StudentProfileRow = typeof studentProfile.$inferSelect;
export type TutorProfileRow = typeof tutorProfile.$inferSelect;

/**
 * Fetches a user's student profile.
 *
 * @param conn - the database connection or active transaction
 * @param userId - the user id
 * @returns the student profile row, or null
 */
async function getStudentProfile(
  conn: DbOrTx,
  userId: string,
): Promise<StudentProfileRow | null> {
  return (
    (await conn.query.studentProfile.findFirst({
      where: eq(studentProfile.userId, userId),
    })) ?? null
  );
}

/**
 * Fetches a user's tutor profile.
 *
 * @param conn - the database connection or active transaction
 * @param userId - the user id
 * @returns the tutor profile row, or null
 */
async function getTutorProfile(
  conn: DbOrTx,
  userId: string,
): Promise<TutorProfileRow | null> {
  return (
    (await conn.query.tutorProfile.findFirst({
      where: eq(tutorProfile.userId, userId),
    })) ?? null
  );
}

/**
 * Updates an existing student profile with the given input.
 *
 * @param conn - the database connection or active transaction
 * @param userId - the user id
 * @param input - the profile fields to update
 * @returns the updated student profile row
 */
async function upsertProfile(
  conn: DbOrTx,
  userId: string,
  input: ProfileInput,
): Promise<StudentProfileRow> {
  const [updated] = await conn
    .update(studentProfile)
    .set(input)
    .where(eq(studentProfile.userId, userId))
    .returning();
  return updated!;
}

/**
 * Creates a new student profile for a user.
 *
 * @param conn - the database connection or active transaction
 * @param userId - the user id
 * @param input - the initial profile fields
 * @returns the created student profile row
 */
async function createProfile(
  conn: DbOrTx,
  userId: string,
  input: ProfileInput,
): Promise<StudentProfileRow> {
  const [created] = await conn
    .insert(studentProfile)
    .values({ userId, ...input })
    .returning();
  return created!;
}

async function searchStudents(
  conn: DbOrTx,
  query: string,
  excludeUserId: string,
  limit: number,
) {
  return (
    conn
      // Email remains a server-side lookup key for group invites, but is not a
      // public search result. Contact exchange has a separate consent flow.
      .select({ id: user.id, name: user.name, image: user.image })
      .from(user)
      .where(
        and(
          or(ilike(user.name, `%${query}%`), ilike(user.email, `%${query}%`)),
          eq(user.role, "student"),
          ne(user.id, excludeUserId),
        ),
      )
      .limit(limit)
  );
}

export type AccountDeletionBlocker =
  | "bookings"
  | "payments"
  | "marks"
  | "class_enrollments"
  | "referral_choice"
  | "outbound_referrals"
  | "referral_rewards"
  | "referral_usage"
  | "granted_knowledge_bank_access";

export interface UserDeletionState {
  role: string;
  email: string;
  hasPassword: boolean;
}

/**
 * Loads the account state needed to validate and execute self-service deletion.
 *
 * @param conn - the database connection or active transaction
 * @param userId - the user id
 * @returns the role/email plus whether a password credential exists, or null
 */
async function getUserDeletionState(
  conn: DbOrTx,
  userId: string,
): Promise<UserDeletionState | null> {
  const [row] = await conn
    .select({ role: user.role, email: user.email })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row) return null;

  const [credential] = await conn
    .select({ id: account.id })
    .from(account)
    .where(
      and(eq(account.userId, userId), eq(account.providerId, "credential")),
    )
    .limit(1);

  return { ...row, hasPassword: Boolean(credential) };
}

/**
 * Finds records that make a hard delete unsafe or destructive.
 *
 * The self-service flow only deletes accounts with no financial, learning, or
 * referral history. Anything else must go through support so refunds, marks,
 * and counterparties are handled deliberately.
 *
 * @param conn - the database connection or active transaction
 * @param userId - the user id
 * @returns the blocker keys present for this account
 */
async function findAccountDeletionBlockers(
  conn: DbOrTx,
  userId: string,
): Promise<AccountDeletionBlocker[]> {
  // One round trip; raw column names keep this independent of Drizzle's
  // builder typing while still using parameter binding.
  const result = await conn.execute(sql`
    SELECT
      EXISTS(SELECT 1 FROM booking WHERE proposer_id = ${userId} OR tutor_id = ${userId}) AS bookings,
      EXISTS(SELECT 1 FROM payment_record WHERE user_id = ${userId}) AS payments,
      EXISTS(
        SELECT 1 FROM ledger_entry le
        JOIN wallet w ON w.id = le.wallet_id
        WHERE w.user_id = ${userId}
      ) AS marks,
      EXISTS(
        SELECT 1 FROM wallet
        WHERE user_id = ${userId}
          AND (total_balance <> 0 OR held_balance <> 0)
      ) AS "walletBalance",
      EXISTS(SELECT 1 FROM academy_class_enrollment WHERE student_id = ${userId}) AS "classEnrollments",
      EXISTS(
        SELECT 1 FROM referral_choice
        WHERE user_id = ${userId} AND kind <> 'none'
      ) AS "referralChoice",
      EXISTS(SELECT 1 FROM referral_choice WHERE referrer_user_id = ${userId}) AS "outboundReferrals",
      EXISTS(SELECT 1 FROM friend_reward_decision WHERE referrer_user_id = ${userId}) AS "referralRewards",
      EXISTS(SELECT 1 FROM referral_semester_usage WHERE referrer_user_id = ${userId}) AS "referralUsage",
      EXISTS(SELECT 1 FROM knowledge_bank_access_grant WHERE granted_by_user_id = ${userId}) AS "grantedKnowledgeBankAccess"
  `);
  const [row] = readRows(result);
  const blockers: AccountDeletionBlocker[] = [];
  if (row?.bookings) blockers.push("bookings");
  if (row?.payments) blockers.push("payments");
  if (row?.marks || row?.walletBalance) blockers.push("marks");
  if (row?.classEnrollments) blockers.push("class_enrollments");
  if (row?.referralChoice) blockers.push("referral_choice");
  if (row?.outboundReferrals) blockers.push("outbound_referrals");
  if (row?.referralRewards) blockers.push("referral_rewards");
  if (row?.referralUsage) blockers.push("referral_usage");
  if (row?.grantedKnowledgeBankAccess)
    blockers.push("granted_knowledge_bank_access");
  return blockers;
}

function readRows(result: unknown): Record<string, unknown>[] {
  return Array.isArray(result)
    ? (result as Record<string, unknown>[])
    : (result as { rows: Record<string, unknown>[] }).rows;
}

/**
 * Locks the user row so deletion cannot race a booking or payment write.
 *
 * @param conn - the transaction client
 * @param userId - the user id
 * @returns the locked row, or null when the account is already gone
 */
async function lockUserForDeletion(conn: DbOrTx, userId: string) {
  const [row] = await conn
    .select({ id: user.id, role: user.role })
    .from(user)
    .where(eq(user.id, userId))
    .for("update");
  return row ?? null;
}

/**
 * Removes the friend referral code owned by the user. The user link is
 * `restrict`, so it must be cleared before deleting the account; callers only
 * reach this after confirming the code was never used.
 */
async function deleteOwnedReferralCodes(conn: DbOrTx, userId: string) {
  await conn
    .delete(referralCode)
    .where(eq(referralCode.referrerUserId, userId));
}

/**
 * Hard-deletes the user row. Related auth, profile, wallet, notification, and
 * content rows cascade; financial and referral blockers are checked first.
 */
async function deleteUser(conn: DbOrTx, userId: string) {
  await conn.delete(user).where(eq(user.id, userId));
}

export function createAuthRepo() {
  return {
    getStudentProfile,
    getTutorProfile,
    upsertProfile,
    createProfile,
    searchStudents,
    getUserDeletionState,
    findAccountDeletionBlockers,
    lockUserForDeletion,
    deleteOwnedReferralCodes,
    deleteUser,
  };
}

export type AuthRepo = ReturnType<typeof createAuthRepo>;
