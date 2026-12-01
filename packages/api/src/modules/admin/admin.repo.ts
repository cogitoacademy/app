import { getOperationsAnalytics } from "./admin-operations-analytics";
import {
  getFunnelAnalytics,
  getSupportSlaAnalytics,
  getSupplyDemandAnalytics,
} from "./admin-health-analytics";
import {
  asc,
  and,
  count,
  desc,
  eq,
  getTableColumns,
  gte,
  ilike,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import {
  booking,
  paymentRecord,
  refundRecord,
  session,
  studentProfile,
  user,
  wallet,
} from "@cogito-app/db/schema";
import type { DbOrTx } from "../../lib/tx";
import { USER_ROLE } from "../../shared/constants";

export interface DashboardAnalyticsQuery {
  periodStart: Date;
  periodEnd: Date;
  activeSince: Date;
  previousActiveSince: Date;
  now: Date;
}

export type UserRole = "student" | "tutor" | "admin";
export type UserRow = typeof user.$inferSelect;
export type AdminUserSearchRow = Pick<
  UserRow,
  "id" | "name" | "email" | "image" | "role"
>;

export interface AdminUserListFilters {
  query?: string;
  role?: UserRole;
}

export type AdminUserListRow = UserRow & {
  studentProfile: {
    phoneNumber: string | null;
    schoolName: string | null;
    gradeLevel: string | null;
    parentName: string | null;
    parentPhone: string | null;
    parentEmail: string | null;
    allowContactRequests: boolean | null;
  } | null;
};

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function userListWhere(filters?: AdminUserListFilters) {
  const query = filters?.query?.trim();
  const searchPattern = query ? `%${escapeLikePattern(query)}%` : undefined;
  return and(
    filters?.role ? eq(user.role, filters.role) : undefined,
    searchPattern
      ? or(
          ilike(user.name, searchPattern),
          ilike(user.email, searchPattern),
          ilike(user.id, searchPattern),
        )
      : undefined,
  );
}

/**
 * Lists users with pagination, newest first, including student contact
 * details for admin support workflows.
 *
 * @param conn - the database connection or active transaction
 * @param limit - the max number of rows to return
 * @param offset - the number of rows to skip
 * @param filters - optional name/email/ID search and role filter
 * @returns the user rows with their student profile when present
 */
export async function listUsers(
  conn: DbOrTx,
  limit: number,
  offset: number,
  filters?: AdminUserListFilters,
): Promise<AdminUserListRow[]> {
  const rows = await conn
    .select({
      ...getTableColumns(user),
      studentProfile: {
        phoneNumber: studentProfile.phoneNumber,
        schoolName: studentProfile.schoolName,
        gradeLevel: studentProfile.gradeLevel,
        parentName: studentProfile.parentName,
        parentPhone: studentProfile.parentPhone,
        parentEmail: studentProfile.parentEmail,
        allowContactRequests: studentProfile.allowContactRequests,
      },
    })
    .from(user)
    .leftJoin(studentProfile, eq(studentProfile.userId, user.id))
    .where(userListWhere(filters))
    .orderBy(desc(user.createdAt))
    .limit(limit)
    .offset(offset);

  return rows as AdminUserListRow[];
}

/**
 * Searches user identities for admin workflows such as wallet lookup.
 *
 * Name, email, and id are searchable because all three are useful support
 * references. The result is deliberately a small identity projection rather
 * than the complete auth row.
 */
export async function searchUsers(
  conn: DbOrTx,
  query: string,
  limit: number,
  role?: UserRole,
): Promise<AdminUserSearchRow[]> {
  const normalizedQuery = query.trim();
  const searchPattern = `%${escapeLikePattern(normalizedQuery)}%`;
  const exactMatchRank = sql<number>`case
    when lower(${user.email}) = lower(${normalizedQuery}) then 0
    when lower(${user.id}) = lower(${normalizedQuery}) then 0
    when lower(${user.name}) = lower(${normalizedQuery}) then 1
    else 2
  end`;

  return conn
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
    })
    .from(user)
    .where(
      and(
        or(
          ilike(user.name, searchPattern),
          ilike(user.email, searchPattern),
          ilike(user.id, searchPattern),
        ),
        role ? eq(user.role, role) : undefined,
      ),
    )
    .orderBy(asc(exactMatchRank), asc(user.name), desc(user.createdAt))
    .limit(limit);
}

/**
 * Counts users, optionally narrowed by the same filters as `listUsers`.
 *
 * @param conn - the database connection or active transaction
 * @param filters - optional name/email/ID search and role filter
 * @returns the total matching user count
 */
export async function countUsers(
  conn: DbOrTx,
  filters?: AdminUserListFilters,
): Promise<number> {
  const [row] = await conn
    .select({ count: count() })
    .from(user)
    .where(userListWhere(filters));
  return row?.count ?? 0;
}

/**
 * Lists admin accounts without paging.
 *
 * The admin roster is intentionally treated as a small operational list;
 * super administrators manage it from a single page.
 */
export async function listAdmins(conn: DbOrTx): Promise<UserRow[]> {
  return conn
    .select({ ...getTableColumns(user) })
    .from(user)
    .where(eq(user.role, USER_ROLE.ADMIN))
    .orderBy(asc(user.createdAt));
}

/**
 * Finds one account by its normalized email address.
 *
 * @param conn - the database connection or active transaction
 * @param email - the email to resolve
 * @returns the matching user row, or null when no account exists
 */
export async function findUserByEmail(
  conn: DbOrTx,
  email: string,
): Promise<UserRow | null> {
  const [row] = await conn
    .select({ ...getTableColumns(user) })
    .from(user)
    .where(sql`lower(${user.email}) = lower(${email})`)
    .limit(1);
  return row ?? null;
}

/**
 * Reads the aggregate rows used by the admin business dashboard.
 *
 * Date-based metrics use booking/user creation time in the requested window.
 * The current booking state mix intentionally has no date filter: it describes
 * the live portfolio an admin has to operate, while the trend rows describe
 * demand and audience movement during the selected period. The funnel and
 * supply-demand reads are also period cohorts; the support SLA summary is a
 * current snapshot because open tickets are live workload.
 */
export async function getDashboardAnalytics(
  conn: DbOrTx,
  query: DashboardAnalyticsQuery,
) {
  const periodFilter = and(
    gte(booking.createdAt, query.periodStart),
    lte(booking.createdAt, query.periodEnd),
  );
  const userPeriodFilter = and(
    gte(user.createdAt, query.periodStart),
    lte(user.createdAt, query.periodEnd),
  );
  const bookingDay = sql<string>`to_char(${booking.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`;
  const userDay = sql<string>`to_char(${user.createdAt} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')`;
  const bookingCount = sql<number>`count(*)::int`;
  const completedCount = sql<number>`count(*) FILTER (WHERE ${booking.currentState} = 'completed')::int`;
  const exceptionCount = sql<number>`count(*) FILTER (WHERE ${booking.currentState} IN ('declined', 'cancelled', 'late_cancelled', 'no_show', 'expired'))::int`;
  const studentCount = sql<number>`count(*) FILTER (WHERE ${user.role} = 'student')::int`;
  const tutorCount = sql<number>`count(*) FILTER (WHERE ${user.role} = 'tutor')::int`;
  const successfulPayment = sql`${paymentRecord.providerSuccessAt} IS NOT NULL AND ${paymentRecord.status} in ('PAID', 'SETTLED', 'REFUNDED')`;

  const [
    bookingSummaryRows,
    userSummaryRows,
    bookingTrend,
    userTrend,
    stateBreakdown,
    modalityBreakdown,
    categoryBreakdown,
    accountSummaryRows,
    marksSummaryRows,
    paymentSummaryRows,
    refundSummaryRows,
    operationsSummary,
    funnelSummary,
    supplyDemand,
    supportSla,
  ] = await Promise.all([
    conn
      .select({
        bookings: bookingCount,
        completed: completedCount,
        exceptions: exceptionCount,
        activeLearners: sql<number>`count(distinct ${booking.proposerId})::int`,
      })
      .from(booking)
      .where(periodFilter),
    conn
      .select({
        newStudents: studentCount,
        newTutors: tutorCount,
      })
      .from(user)
      .where(userPeriodFilter),
    conn
      .select({
        date: bookingDay,
        bookings: bookingCount,
        completed: completedCount,
      })
      .from(booking)
      .where(periodFilter)
      .groupBy(bookingDay)
      .orderBy(asc(bookingDay)),
    conn
      .select({
        date: userDay,
        students: studentCount,
        tutors: tutorCount,
      })
      .from(user)
      .where(userPeriodFilter)
      .groupBy(userDay)
      .orderBy(asc(userDay)),
    conn
      .select({ state: booking.currentState, count: bookingCount })
      .from(booking)
      .groupBy(booking.currentState)
      .orderBy(desc(bookingCount)),
    conn
      .select({ modality: booking.modality, count: bookingCount })
      .from(booking)
      .where(periodFilter)
      .groupBy(booking.modality)
      .orderBy(desc(bookingCount)),
    conn
      .select({
        category: sql<string>`coalesce(nullif(${booking.sessionTopic}->>'categoryName', ''), 'Other')`,
        bookings: bookingCount,
        completed: completedCount,
      })
      .from(booking)
      .where(periodFilter)
      .groupBy(
        sql<string>`coalesce(nullif(${booking.sessionTopic}->>'categoryName', ''), 'Other')`,
      )
      .orderBy(desc(bookingCount))
      .limit(5),
    conn
      .select({
        totalAccounts: sql<number>`count(*)::int`,
        totalStudents: studentCount,
        totalTutors: tutorCount,
        signups: sql<number>`count(*) FILTER (WHERE ${and(gte(user.createdAt, query.periodStart), lte(user.createdAt, query.periodEnd))})::int`,
        monthlyActiveUsers: sql<number>`count(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM ${session}
          WHERE "session"."user_id" = "user"."id"
            AND ${gte(session.updatedAt, query.activeSince)}
            AND ${lte(session.updatedAt, query.now)}
        ))::int`,
        inactiveUsers: sql<number>`count(*) FILTER (
          WHERE ${lt(user.createdAt, query.activeSince)}
            AND NOT EXISTS (
              SELECT 1 FROM ${session}
              WHERE "session"."user_id" = "user"."id"
                AND ${gte(session.updatedAt, query.activeSince)}
                AND ${lte(session.updatedAt, query.now)}
            )
        )::int`,
        previousActiveUsers: sql<number>`count(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM ${session}
          WHERE "session"."user_id" = "user"."id"
            AND ${gte(session.updatedAt, query.previousActiveSince)}
            AND ${lt(session.updatedAt, query.activeSince)}
        ))::int`,
        churnedUsers: sql<number>`count(*) FILTER (
          WHERE EXISTS (
            SELECT 1 FROM ${session}
            WHERE "session"."user_id" = "user"."id"
              AND ${gte(session.updatedAt, query.previousActiveSince)}
              AND ${lt(session.updatedAt, query.activeSince)}
          )
          AND NOT EXISTS (
            SELECT 1 FROM ${session}
            WHERE "session"."user_id" = "user"."id"
              AND ${gte(session.updatedAt, query.activeSince)}
              AND ${lte(session.updatedAt, query.now)}
          )
        )::int`,
      })
      .from(user),
    conn
      .select({
        studentsWithMarks: sql<number>`count(*) FILTER (WHERE ${user.role} = 'student' AND coalesce(${wallet.totalBalance}, 0) > 0)::int`,
        studentsWithoutMarks: sql<number>`count(*) FILTER (WHERE ${user.role} = 'student' AND coalesce(${wallet.totalBalance}, 0) = 0)::int`,
      })
      .from(user)
      .leftJoin(wallet, eq(wallet.userId, user.id)),
    conn
      .select({
        payingStudents: sql<number>`count(distinct ${paymentRecord.userId}) FILTER (WHERE ${successfulPayment})::int`,
        grossReceiptsIdr: sql<number>`coalesce(sum(${paymentRecord.amountIdr}) FILTER (
          WHERE ${successfulPayment}
            AND ${gte(paymentRecord.providerSuccessAt, query.periodStart)}
            AND ${lte(paymentRecord.providerSuccessAt, query.periodEnd)}
        ), 0)::bigint`,
      })
      .from(paymentRecord),
    conn
      .select({
        refundedIdr: sql<number>`coalesce(sum(${refundRecord.amountIdr}) FILTER (
          WHERE ${gte(refundRecord.createdAt, query.periodStart)}
            AND ${lte(refundRecord.createdAt, query.periodEnd)}
        ), 0)::bigint`,
      })
      .from(refundRecord),
    getOperationsAnalytics(conn, query),
    getFunnelAnalytics(conn, query),
    getSupplyDemandAnalytics(conn, query),
    getSupportSlaAnalytics(conn, query),
  ]);

  return {
    operationsSummary,
    bookingSummary: bookingSummaryRows[0] ?? {
      bookings: 0,
      completed: 0,
      exceptions: 0,
      activeLearners: 0,
    },
    userSummary: userSummaryRows[0] ?? { newStudents: 0, newTutors: 0 },
    bookingTrend,
    userTrend,
    stateBreakdown,
    modalityBreakdown,
    categoryBreakdown,
    accountSummary: accountSummaryRows[0] ?? {
      totalAccounts: 0,
      totalStudents: 0,
      totalTutors: 0,
      signups: 0,
      monthlyActiveUsers: 0,
      inactiveUsers: 0,
      previousActiveUsers: 0,
      churnedUsers: 0,
    },
    marksSummary: marksSummaryRows[0] ?? {
      studentsWithMarks: 0,
      studentsWithoutMarks: 0,
    },
    paymentSummary: paymentSummaryRows[0] ?? {
      payingStudents: 0,
      grossReceiptsIdr: 0,
    },
    refundSummary: refundSummaryRows[0] ?? { refundedIdr: 0 },
    funnel: funnelSummary,
    supplyDemand,
    supportSla,
  };
}

/**
 * Fetches a user by id.
 *
 * @param conn - the database connection or active transaction
 * @param userId - the user id
 * @returns the user row, or null
 */
export async function getById(
  conn: DbOrTx,
  userId: string,
): Promise<UserRow | null> {
  const [row] = await conn
    .select({ ...getTableColumns(user) })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return row ?? null;
}

/**
 * Counts admin-role users.
 *
 * @param conn - the database connection or active transaction
 * @returns the admin user count
 */
export async function countAdmins(conn: DbOrTx): Promise<number> {
  const [row] = await conn
    .select({ count: count() })
    .from(user)
    .where(eq(user.role, USER_ROLE.ADMIN));
  return row?.count ?? 0;
}

/**
 * Locks all admin rows for the remainder of the transaction. Concurrent
 * demotions of the last admins serialize on these rows, so the
 * count-and-check inside a transaction can never observe a stale snapshot.
 *
 * @param conn - the database connection or active transaction
 */
export async function lockAdminRows(conn: DbOrTx): Promise<void> {
  await conn
    .select({ id: user.id })
    .from(user)
    .where(eq(user.role, USER_ROLE.ADMIN))
    .for("update");
}

/**
 * Updates a user's role only when the current role matches expectedRole (optimistic).
 *
 * @param conn - the database connection or active transaction
 * @param userId - the user id
 * @param role - the new role
 * @param expectedRole - the role the user must currently have
 * @returns the updated rows (empty when the expected role did not match)
 */
export async function updateRoleWithExpected(
  conn: DbOrTx,
  userId: string,
  role: UserRole,
  expectedRole: string,
): Promise<UserRow[]> {
  return conn
    .update(user)
    .set({ role })
    .where(and(eq(user.id, userId), eq(user.role, expectedRole)))
    .returning();
}

export function createAdminRepo() {
  return {
    listUsers,
    searchUsers,
    countUsers,
    listAdmins,
    findUserByEmail,
    getDashboardAnalytics,
    getById,
    countAdmins,
    lockAdminRows,
    updateRoleWithExpected,
  };
}

export type AdminRepo = ReturnType<typeof createAdminRepo>;
