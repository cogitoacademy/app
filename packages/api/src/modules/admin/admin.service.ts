import { USER_ROLE, ADMIN_DEFAULT_PAGE_LIMIT } from "../../shared/constants";
import type { DbType } from "../../lib/db";
import type {
  AdminRepo,
  AdminUserListRow,
  UserRow,
  UserRole,
} from "./admin.repo";
import type { AdminAuditPort, AdminWalletPort } from "./index";
import type { BookingPayoutPort, TutorTaxConfigUpdate } from "../booking";
import {
  UserNotFoundError,
  LastAdminError,
  OptimisticLockError,
  WalletNotFoundError,
  InvalidLedgerFilterError,
  EconomyConfigConflictError,
  EconomyCompetitionNotInCatalogError,
  TutorPayoutNotAvailableError,
  SuperAdminProtectedError,
  AdminAlreadyGrantedError,
  AdminRoleChangeForbiddenError,
} from "./admin.errors";
import { isSuperAdminEmail } from "@cogito-app/env/admin";
import type { EconomyService } from "../economy";
import type { CompetitionCatalogService } from "../competition-catalog";
import { lockCompetitionCatalog } from "../competition-catalog/catalog-lock";
import {
  adminSaveV3EconomyInput,
  adminActivateV3EconomyInput,
  adminPreviewV3EconomyInput,
  grantAdminInput,
  revokeAdminInput,
} from "./admin.types";
import type { z } from "zod";

export const DASHBOARD_ANALYTICS_PERIODS = ["7d", "30d", "90d"] as const;
export type DashboardAnalyticsPeriod =
  (typeof DASHBOARD_ANALYTICS_PERIODS)[number];
export type DashboardAnalyticsSelection = DashboardAnalyticsPeriod | "custom";

export interface DashboardAnalyticsInput {
  period?: DashboardAnalyticsPeriod;
  dateFrom?: string;
  dateTo?: string;
}

const DASHBOARD_PERIOD_DAYS: Record<DashboardAnalyticsPeriod, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface DashboardAnalytics {
  period: DashboardAnalyticsSelection;
  periodStart: string;
  periodEnd: string;
  summary: {
    bookings: number;
    completedBookings: number;
    resolvedBookings: number;
    completionRate: number;
    activeLearners: number;
    newStudents: number;
    newTutors: number;
  };
  bookingTrend: Array<{
    date: string;
    bookings: number;
    completed: number;
  }>;
  userTrend: Array<{ date: string; students: number; tutors: number }>;
  stateBreakdown: Array<{ state: string; count: number }>;
  modalityBreakdown: Array<{ modality: string; count: number }>;
  categoryBreakdown: Array<{
    category: string;
    bookings: number;
    completed: number;
  }>;
  operationsSummary: {
    delivered: {
      privateMarks: number;
      privateSessions: number;
      academyMarks: number;
      academySeatSessions: number;
    };
    upcoming: {
      privateFundedMarks: number;
      privateUnfundedMarks: number;
      privateSeatSessions: number;
      academyFundedMarks: number;
      academyUnfundedMarks: number;
      academySeatSessions: number;
    };
    tutorFees: { earnedIdr: number; paidIdr: number; unpaidIdr: number };
    unavailablePrivateRates: number;
    unavailablePaymentDates: number;
    asOf: string;
  };
  funnel: {
    registeredStudents: number;
    bookedStudents: number;
    completedStudents: number;
    paidStudents: number;
  };
  supplyDemand: Array<{
    category: string;
    bookings: number;
    activeTutors: number;
  }>;
  operationalSla: {
    openTickets: number;
    breachedTickets: number;
    dueSoonTickets: number;
    asOf: string;
  };
  businessSummary: {
    totalAccounts: number;
    totalStudents: number;
    totalTutors: number;
    signups: number;
    monthlyActiveUsers: number;
    inactiveUsers: number;
    churnedUsers: number;
    churnRate: number;
    studentsWithMarks: number;
    studentsWithoutMarks: number;
    studentsWithMarksRate: number;
    payingStudents: number;
    paidConversionRate: number;
    grossReceiptsIdr: number;
    refundedIdr: number;
    netReceiptsIdr: number;
  };
}

export interface ListUsersInput {
  limit?: number;
  offset?: number;
  query?: string;
  role?: UserRole;
}

export interface ListUsersResult {
  users: AdminUserListRow[];
  total: number;
  limit: number;
  offset: number;
}

export interface SearchUsersInput {
  query: string;
  limit?: number;
  role?: UserRole;
}

export interface SetRoleInput {
  userId: string;
  role: UserRole;
  expectedRole: string;
}

export interface AdminRosterEntry {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isSuperAdmin: boolean;
  createdAt: Date;
}

export interface TargetUser {
  id: string;
  role: string;
}

export function validateRoleChange(
  target: TargetUser | null,
  newRole: UserRole,
  adminCount: number,
  userId: string,
): { previousRole: string } {
  if (!target) {
    throw new UserNotFoundError(userId);
  }

  const previousRole = target.role;

  if (
    previousRole === USER_ROLE.ADMIN &&
    newRole !== USER_ROLE.ADMIN &&
    adminCount <= 1
  ) {
    throw new LastAdminError(target.id);
  }

  return { previousRole };
}

function assertValidDateFilter(value: string, field: string): Date {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new InvalidLedgerFilterError(`${field} must be a valid ISO datetime`);
  }
  return parsed;
}

function toNumber(value: number | string | null | undefined): number {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

function getWibDayStart(date: Date): Date {
  const wibDate = new Date(date.getTime() + WIB_OFFSET_MS);
  wibDate.setUTCHours(0, 0, 0, 0);
  return new Date(wibDate.getTime() - WIB_OFFSET_MS);
}

function getWibDateKey(date: Date): string {
  const wibDate = new Date(date.getTime() + WIB_OFFSET_MS);
  return [
    wibDate.getUTCFullYear(),
    String(wibDate.getUTCMonth() + 1).padStart(2, "0"),
    String(wibDate.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function buildPeriodDateKeys(periodStart: Date, periodEnd: Date): string[] {
  const todayStart = getWibDayStart(periodEnd).getTime();
  const keys: string[] = [];
  for (
    let cursor = periodStart.getTime();
    cursor <= todayStart;
    cursor += DAY_MS
  ) {
    keys.push(getWibDateKey(new Date(cursor)));
  }
  return keys;
}

function toAnalyticsWindow(
  input: DashboardAnalyticsInput,
  now: Date,
): {
  period: DashboardAnalyticsSelection;
  periodStart: Date;
  periodEnd: Date;
} {
  if (input.dateFrom && input.dateTo) {
    return {
      period: "custom",
      periodStart: new Date(`${input.dateFrom}T00:00:00+07:00`),
      periodEnd: new Date(`${input.dateTo}T23:59:59.999+07:00`),
    };
  }
  const period = input.period ?? "30d";
  const periodEnd = new Date(now);
  const periodStart = new Date(
    getWibDayStart(periodEnd).getTime() -
      (DASHBOARD_PERIOD_DAYS[period] - 1) * DAY_MS,
  );
  return { period, periodStart, periodEnd };
}

export interface GetTutorPayoutsInput {
  tutorId: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface GetTutorPayoutReportInput {
  dateFrom?: string;
  dateTo?: string;
}

export function createAdminService(deps: {
  adminRepo: AdminRepo;
  auditPort: AdminAuditPort;
  db: DbType;
  wallet: AdminWalletPort;
  payout: BookingPayoutPort;
  economy?: EconomyService;
  competitionCatalog?: Pick<CompetitionCatalogService, "listParents">;
}) {
  const { adminRepo, auditPort, db, wallet, payout, economy } = deps;

  async function listUsers(
    input: ListUsersInput = {},
  ): Promise<ListUsersResult> {
    const limit = input.limit ?? ADMIN_DEFAULT_PAGE_LIMIT;
    const offset = input.offset ?? 0;
    const query = input.query?.trim() || undefined;
    const filters =
      query || input.role ? { query, role: input.role } : undefined;

    const [users, total] = await Promise.all([
      filters
        ? adminRepo.listUsers(db, limit, offset, filters)
        : adminRepo.listUsers(db, limit, offset),
      filters ? adminRepo.countUsers(db, filters) : adminRepo.countUsers(db),
    ]);

    return { users, total, limit, offset };
  }

  async function searchUsers(input: SearchUsersInput) {
    return adminRepo.searchUsers(
      db,
      input.query.trim(),
      input.limit ?? 10,
      input.role,
    );
  }

  async function getDashboardAnalytics(
    input: DashboardAnalyticsInput = {},
  ): Promise<DashboardAnalytics> {
    const now = new Date();
    const { period, periodStart, periodEnd } = toAnalyticsWindow(input, now);
    const activeSince = new Date(now.getTime() - 30 * DAY_MS);
    const previousActiveSince = new Date(now.getTime() - 60 * DAY_MS);
    const raw = await adminRepo.getDashboardAnalytics(db, {
      periodStart,
      periodEnd,
      activeSince,
      previousActiveSince,
      now,
    });
    const bookingSummary = raw.bookingSummary;
    const userSummary = raw.userSummary;
    const bookings = toNumber(bookingSummary.bookings);
    const completedBookings = toNumber(bookingSummary.completed);
    const exceptionBookings = toNumber(bookingSummary.exceptions);
    const resolvedBookings = completedBookings + exceptionBookings;
    const totalStudents = toNumber(raw.accountSummary.totalStudents);
    const previousActiveUsers = toNumber(
      raw.accountSummary.previousActiveUsers,
    );
    const churnedUsers = toNumber(raw.accountSummary.churnedUsers);
    const studentsWithMarks = toNumber(raw.marksSummary.studentsWithMarks);
    const studentsWithoutMarks = toNumber(
      raw.marksSummary.studentsWithoutMarks,
    );
    const studentsWithWalletState = studentsWithMarks + studentsWithoutMarks;
    const payingStudents = toNumber(raw.paymentSummary.payingStudents);
    const grossReceiptsIdr = toNumber(raw.paymentSummary.grossReceiptsIdr);
    const refundedIdr = toNumber(raw.refundSummary.refundedIdr);
    const dateKeys = buildPeriodDateKeys(periodStart, periodEnd);
    const bookingTrendByDate = new Map(
      raw.bookingTrend.map((row) => [row.date, row]),
    );
    const userTrendByDate = new Map(
      raw.userTrend.map((row) => [row.date, row]),
    );

    return {
      period,
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
      summary: {
        bookings,
        completedBookings,
        resolvedBookings,
        completionRate:
          resolvedBookings > 0
            ? Math.round((completedBookings / resolvedBookings) * 1000) / 10
            : 0,
        activeLearners: toNumber(bookingSummary.activeLearners),
        newStudents: toNumber(userSummary.newStudents),
        newTutors: toNumber(userSummary.newTutors),
      },
      bookingTrend: dateKeys.map((date) => {
        const row = bookingTrendByDate.get(date);
        return {
          date,
          bookings: toNumber(row?.bookings),
          completed: toNumber(row?.completed),
        };
      }),
      userTrend: dateKeys.map((date) => {
        const row = userTrendByDate.get(date);
        return {
          date,
          students: toNumber(row?.students),
          tutors: toNumber(row?.tutors),
        };
      }),
      stateBreakdown: raw.stateBreakdown.map((row) => ({
        state: row.state,
        count: toNumber(row.count),
      })),
      modalityBreakdown: raw.modalityBreakdown.map((row) => ({
        modality: row.modality,
        count: toNumber(row.count),
      })),
      categoryBreakdown: raw.categoryBreakdown.map((row) => ({
        category: row.category,
        bookings: toNumber(row.bookings),
        completed: toNumber(row.completed),
      })),
      operationsSummary: {
        delivered: {
          privateMarks: toNumber(raw.operationsSummary.privateMarks),
          privateSessions: toNumber(raw.operationsSummary.privateSessions),
          academyMarks: toNumber(raw.operationsSummary.academyMarks),
          academySeatSessions: toNumber(
            raw.operationsSummary.academySeatSessions,
          ),
        },
        upcoming: {
          privateFundedMarks: toNumber(
            raw.operationsSummary.privateFundedMarks,
          ),
          privateUnfundedMarks: toNumber(
            raw.operationsSummary.privateUnfundedMarks,
          ),
          privateSeatSessions: toNumber(
            raw.operationsSummary.privateSeatSessions,
          ),
          academyFundedMarks: toNumber(
            raw.operationsSummary.academyFundedMarks,
          ),
          academyUnfundedMarks: toNumber(
            raw.operationsSummary.academyUnfundedMarks,
          ),
          academySeatSessions: toNumber(
            raw.operationsSummary.academyUpcomingSeatSessions,
          ),
        },
        tutorFees: {
          earnedIdr: toNumber(raw.operationsSummary.earnedIdr),
          paidIdr: toNumber(raw.operationsSummary.paidIdr),
          unpaidIdr: toNumber(raw.operationsSummary.unpaidIdr),
        },
        unavailablePrivateRates: toNumber(
          raw.operationsSummary.unavailablePrivateRates,
        ),
        unavailablePaymentDates: toNumber(
          raw.operationsSummary.unavailablePaymentDates,
        ),
        asOf: now.toISOString(),
      },
      funnel: {
        registeredStudents: toNumber(raw.funnel?.registeredStudents),
        bookedStudents: toNumber(raw.funnel?.bookedStudents),
        completedStudents: toNumber(raw.funnel?.completedStudents),
        paidStudents: toNumber(raw.funnel?.paidStudents),
      },
      supplyDemand: (raw.supplyDemand ?? []).map((row) => ({
        category: row.category,
        bookings: toNumber(row.bookings),
        activeTutors: toNumber(row.activeTutors),
      })),
      operationalSla: {
        openTickets: toNumber(raw.supportSla?.openTickets),
        breachedTickets: toNumber(raw.supportSla?.breachedTickets),
        dueSoonTickets: toNumber(raw.supportSla?.dueSoonTickets),
        asOf: now.toISOString(),
      },
      businessSummary: {
        totalAccounts: toNumber(raw.accountSummary.totalAccounts),
        totalStudents,
        totalTutors: toNumber(raw.accountSummary.totalTutors),
        signups: toNumber(raw.accountSummary.signups),
        monthlyActiveUsers: toNumber(raw.accountSummary.monthlyActiveUsers),
        inactiveUsers: toNumber(raw.accountSummary.inactiveUsers),
        churnedUsers,
        churnRate:
          previousActiveUsers > 0
            ? Math.round((churnedUsers / previousActiveUsers) * 1000) / 10
            : 0,
        studentsWithMarks,
        studentsWithoutMarks,
        studentsWithMarksRate:
          studentsWithWalletState > 0
            ? Math.round((studentsWithMarks / studentsWithWalletState) * 1000) /
              10
            : 0,
        payingStudents,
        paidConversionRate:
          totalStudents > 0
            ? Math.round((payingStudents / totalStudents) * 1000) / 10
            : 0,
        grossReceiptsIdr,
        refundedIdr,
        netReceiptsIdr: grossReceiptsIdr - refundedIdr,
      },
    };
  }

  async function setRole(
    adminId: string,
    input: SetRoleInput,
  ): Promise<UserRow> {
    return db.transaction(async (tx) => {
      const target = await adminRepo.getById(tx, input.userId);
      if (!target) throw new UserNotFoundError(input.userId);
      const previousRole = target.role;

      if (isSuperAdminEmail(target.email ?? "")) {
        throw new SuperAdminProtectedError(target.email);
      }
      const changesAdminRole =
        previousRole === USER_ROLE.ADMIN || input.role === USER_ROLE.ADMIN;
      if (changesAdminRole) {
        const actor = await adminRepo.getById(tx, adminId);
        if (!actor || !isSuperAdminEmail(actor.email ?? "")) {
          throw new AdminRoleChangeForbiddenError();
        }
      }

      // The last-admin guard must be evaluated inside the transaction after
      // locking the admin rows: a stale pre-transaction count would let two
      // concurrent demotions of the last two admins both succeed (H6).
      if (previousRole === USER_ROLE.ADMIN && input.role !== USER_ROLE.ADMIN) {
        await adminRepo.lockAdminRows(tx);
        const adminCount = await adminRepo.countAdmins(tx);
        if (adminCount <= 1) throw new LastAdminError(input.userId);
      }

      const rows = await adminRepo.updateRoleWithExpected(
        tx,
        input.userId,
        input.role,
        input.expectedRole,
      );
      if (rows.length === 0)
        throw new OptimisticLockError(input.userId, input.expectedRole);
      const row = rows[0]!;

      await auditPort.record({
        db: tx,
        actorId: adminId,
        actorType: USER_ROLE.ADMIN,
        action: "user_role_changed",
        targetId: input.userId,
        targetType: "user",
        beforeState: { role: previousRole },
        afterState: { role: input.role },
      });

      return row;
    });
  }

  async function listAdmins(): Promise<AdminRosterEntry[]> {
    const rows = await adminRepo.listAdmins(db);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role as UserRole,
      isSuperAdmin: isSuperAdminEmail(row.email),
      createdAt: row.createdAt,
    }));
  }

  async function grantAdmin(
    adminId: string,
    input: z.infer<typeof grantAdminInput>,
  ): Promise<UserRow> {
    return db.transaction(async (tx) => {
      const actor = await adminRepo.getById(tx, adminId);
      if (!actor || !isSuperAdminEmail(actor.email ?? "")) {
        throw new AdminRoleChangeForbiddenError();
      }

      const target = await adminRepo.findUserByEmail(tx, input.email);
      if (!target) throw new UserNotFoundError(input.email);
      if (isSuperAdminEmail(target.email ?? "")) {
        throw new SuperAdminProtectedError(target.email);
      }
      if (target.role === USER_ROLE.ADMIN) {
        throw new AdminAlreadyGrantedError(target.email);
      }

      const rows = await adminRepo.updateRoleWithExpected(
        tx,
        target.id,
        USER_ROLE.ADMIN,
        target.role,
      );
      if (rows.length === 0) {
        throw new OptimisticLockError(target.id, target.role);
      }
      const row = rows[0]!;

      await auditPort.record({
        db: tx,
        actorId: adminId,
        actorType: USER_ROLE.ADMIN,
        action: "user_role_changed",
        targetId: target.id,
        targetType: "user",
        beforeState: { role: target.role },
        afterState: { role: USER_ROLE.ADMIN },
      });

      return row;
    });
  }

  async function revokeAdmin(
    adminId: string,
    input: z.infer<typeof revokeAdminInput>,
  ): Promise<UserRow> {
    return db.transaction(async (tx) => {
      const actor = await adminRepo.getById(tx, adminId);
      if (!actor || !isSuperAdminEmail(actor.email ?? "")) {
        throw new AdminRoleChangeForbiddenError();
      }

      const target = await adminRepo.getById(tx, input.userId);
      if (!target) throw new UserNotFoundError(input.userId);
      if (isSuperAdminEmail(target.email ?? "")) {
        throw new SuperAdminProtectedError(target.email);
      }
      if (target.role !== USER_ROLE.ADMIN) {
        throw new OptimisticLockError(target.id, USER_ROLE.ADMIN);
      }

      await adminRepo.lockAdminRows(tx);
      const adminCount = await adminRepo.countAdmins(tx);
      if (adminCount <= 1) throw new LastAdminError(input.userId);

      const rows = await adminRepo.updateRoleWithExpected(
        tx,
        target.id,
        USER_ROLE.STUDENT,
        target.role,
      );
      if (rows.length === 0) {
        throw new OptimisticLockError(target.id, target.role);
      }
      const row = rows[0]!;

      await auditPort.record({
        db: tx,
        actorId: adminId,
        actorType: USER_ROLE.ADMIN,
        action: "user_role_changed",
        targetId: target.id,
        targetType: "user",
        beforeState: { role: target.role },
        afterState: { role: USER_ROLE.STUDENT },
      });

      return row;
    });
  }

  async function getWallet(input: { userId: string }) {
    const w = await wallet.getByUserId(db, input.userId);
    if (!w) throw new WalletNotFoundError(input.userId);
    return {
      id: w.id,
      totalBalance: w.totalBalance,
      heldBalance: w.heldBalance,
      availableBalance: w.availableBalance,
    };
  }

  async function listLedgerEntries(input: {
    walletId?: string;
    userId?: string;
    limit?: number;
    cursor?: string;
    bookingId?: string;
    entryType?: string;
    dateFrom?: string;
    dateTo?: string;
  }) {
    if (input.walletId && input.userId) {
      throw new InvalidLedgerFilterError(
        "Provide either walletId or userId, not both",
      );
    }
    let walletId = input.walletId;
    if (!walletId && input.userId) {
      const w = await wallet.getByUserId(db, input.userId);
      if (!w) throw new WalletNotFoundError(input.userId);
      walletId = w.id;
    }
    if (!walletId) {
      throw new InvalidLedgerFilterError("walletId or userId is required");
    }
    const dateFrom = input.dateFrom
      ? assertValidDateFilter(input.dateFrom, "dateFrom")
      : undefined;
    const dateTo = input.dateTo
      ? assertValidDateFilter(input.dateTo, "dateTo")
      : undefined;
    if (dateFrom && dateTo && dateFrom.getTime() > dateTo.getTime()) {
      throw new InvalidLedgerFilterError("dateFrom must not be after dateTo");
    }

    return wallet.listLedger(walletId, {
      limit: input.limit,
      cursor: input.cursor,
      bookingId: input.bookingId,
      entryType: input.entryType,
      dateFrom: dateFrom?.toISOString(),
      dateTo: dateTo?.toISOString(),
    });
  }

  async function getTutorPayouts(input: GetTutorPayoutsInput) {
    if (input.dateFrom && Number.isNaN(Date.parse(input.dateFrom))) {
      throw new InvalidLedgerFilterError(
        "dateFrom must be a valid ISO datetime",
      );
    }
    if (input.dateTo && Number.isNaN(Date.parse(input.dateTo))) {
      throw new InvalidLedgerFilterError("dateTo must be a valid ISO datetime");
    }
    return payout.getTutorPayouts({
      tutorId: input.tutorId,
      dateFrom: input.dateFrom ? new Date(input.dateFrom) : undefined,
      dateTo: input.dateTo ? new Date(input.dateTo) : undefined,
    });
  }

  async function getTutorPayoutReport(input: GetTutorPayoutReportInput = {}) {
    if (!payout.getTutorPayoutReport) {
      throw new TutorPayoutNotAvailableError("report");
    }
    const dateFrom = input.dateFrom
      ? assertValidDateFilter(input.dateFrom, "dateFrom")
      : undefined;
    const dateTo = input.dateTo
      ? assertValidDateFilter(input.dateTo, "dateTo")
      : undefined;
    if (dateFrom && dateTo && dateFrom > dateTo) {
      throw new InvalidLedgerFilterError("dateFrom must be before dateTo");
    }
    return payout.getTutorPayoutReport({ dateFrom, dateTo });
  }

  async function getPendingTutorPayouts(input: { tutorId: string }) {
    if (!payout.getPendingTutorPayouts) {
      throw new TutorPayoutNotAvailableError(input.tutorId);
    }
    return payout.getPendingTutorPayouts(input.tutorId);
  }

  async function getTutorPayoutAllocations(input: { payoutId: string }) {
    if (!payout.getTutorPayoutAllocations) {
      throw new TutorPayoutNotAvailableError(input.payoutId);
    }
    return payout.getTutorPayoutAllocations(input.payoutId);
  }

  async function previewTutorPayout(input: {
    tutorId: string;
    sourceKeys: string[];
  }) {
    if (!payout.previewTutorPayout) {
      throw new TutorPayoutNotAvailableError(input.tutorId);
    }
    return payout.previewTutorPayout(input.tutorId, input.sourceKeys);
  }

  async function prepareTutorPayout(
    adminId: string,
    input: {
      tutorId: string;
      sourceKeys: string[];
      previewVersion: string;
      operationId: string;
    },
  ) {
    if (!payout.prepareTutorPayout) {
      throw new TutorPayoutNotAvailableError(input.tutorId);
    }
    return payout.prepareTutorPayout(adminId, input);
  }

  async function recordTutorPayoutTransfer(
    adminId: string,
    input: {
      payoutId: string;
      previewVersion: string;
      actualAmountIdr: number;
      paidAt: string;
      reference?: string;
      proofUrl?: string;
    },
  ) {
    if (!payout.recordTutorPayoutTransfer) {
      throw new TutorPayoutNotAvailableError(input.payoutId);
    }
    return payout.recordTutorPayoutTransfer(adminId, {
      ...input,
      paidAt: assertValidDateFilter(input.paidAt, "paidAt"),
    });
  }

  async function voidTutorPayout(
    adminId: string,
    input: { payoutId: string; reason: string },
  ) {
    if (!payout.voidTutorPayout) {
      throw new TutorPayoutNotAvailableError(input.payoutId);
    }
    return payout.voidTutorPayout(adminId, input);
  }

  async function resolveTutorPayoutReconciliation(
    adminId: string,
    input: { payoutId: string; reason: string },
  ) {
    if (!payout.resolveTutorPayoutReconciliation) {
      throw new TutorPayoutNotAvailableError(input.payoutId);
    }
    return payout.resolveTutorPayoutReconciliation(adminId, input);
  }

  async function getTutorTaxConfig() {
    if (!payout.getTutorTaxConfig) {
      throw new TutorPayoutNotAvailableError("tax config");
    }
    return payout.getTutorTaxConfig();
  }

  async function updateTutorTaxConfig(
    adminId: string,
    input: TutorTaxConfigUpdate,
  ) {
    if (!payout.updateTutorTaxConfig) {
      throw new TutorPayoutNotAvailableError("tax config");
    }
    return payout.updateTutorTaxConfig(adminId, input);
  }

  async function setTutorTaxRateOverride(
    adminId: string,
    input: { tutorId: string; rateBps: number | null; reason: string },
  ) {
    if (!payout.setTutorTaxRateOverride) {
      throw new TutorPayoutNotAvailableError(input.tutorId);
    }
    return payout.setTutorTaxRateOverride(adminId, input);
  }

  async function getV3EconomySettings() {
    if (!economy) throw new Error("Economy service is not configured");
    if (!deps.competitionCatalog)
      throw new Error("Competition catalog service is not configured");
    const [settings, parents, active] = await Promise.all([
      economy.getV3Config(db),
      deps.competitionCatalog.listParents(db),
      economy.getActiveV3Config(db),
    ]);
    return {
      ...settings,
      activeRevision: active?.version ?? null,
      activeValues: active?.values ?? null,
      competitions: parents.map((parent) => ({
        id: parent.id,
        slug: parent.slug,
        name: parent.name,
        isActive: parent.isActive,
        rateConfigured: parent.rateConfigured,
        rate: settings.values.competitionRates[parent.slug] ?? null,
      })),
    };
  }

  function previewV3EconomySettings(
    input: z.infer<typeof adminPreviewV3EconomyInput>,
  ) {
    if (!economy) throw new Error("Economy service is not configured");
    const parsed = adminPreviewV3EconomyInput.parse(input);
    return economy.previewV3Config(parsed.values, parsed.exactMarks);
  }

  async function saveV3EconomySettings(
    adminId: string,
    input: z.infer<typeof adminSaveV3EconomyInput>,
  ) {
    if (!economy) throw new Error("Economy service is not configured");
    if (!deps.competitionCatalog)
      throw new Error("Competition catalog service is not configured");
    const competitionCatalog = deps.competitionCatalog;
    const parsed = adminSaveV3EconomyInput.parse(input);
    return db.transaction(async (tx) => {
      await lockCompetitionCatalog(tx);
      const parentSlugs = new Set(
        (await competitionCatalog.listParents(tx)).map((parent) => parent.slug),
      );
      for (const slug of Object.keys(parsed.values.competitionRates)) {
        if (!parentSlugs.has(slug)) {
          throw new EconomyCompetitionNotInCatalogError(slug);
        }
      }
      const before = await economy.getV3Config(tx);
      const result = await economy.saveV3Config(tx, {
        ...parsed,
        createdBy: adminId,
      });
      if (!result) throw new EconomyConfigConflictError(parsed.expectedVersion);
      await auditPort.record({
        db: tx,
        actorId: adminId,
        actorType: USER_ROLE.ADMIN,
        action: "economy_v3_revision_created",
        targetType: "economy_v3_revision",
        targetId: String(result.version),
        beforeState: { version: before.version, values: before.values },
        afterState: { version: result.version, values: result.values },
        details: { reason: parsed.reason, status: "draft" },
      });
      return { ...result, status: "draft" as const };
    });
  }

  async function activateV3EconomySettings(
    adminId: string,
    input: z.infer<typeof adminActivateV3EconomyInput>,
  ) {
    if (!economy || !deps.competitionCatalog)
      throw new Error("Economy services are not configured");
    const catalog = deps.competitionCatalog;
    const parsed = adminActivateV3EconomyInput.parse(input);
    return db.transaction(async (tx) => {
      await lockCompetitionCatalog(tx);
      const revision = await economy.getV3ConfigByVersion(parsed.version, tx);
      if (!revision) throw new EconomyConfigConflictError(parsed.version);
      const parents = await catalog.listParents(tx);
      const slugs = new Set(parents.map((parent) => parent.slug));
      for (const slug of Object.keys(revision.values.competitionRates)) {
        if (!slugs.has(slug))
          throw new EconomyCompetitionNotInCatalogError(slug);
      }
      const result = await economy.activateV3Config(tx, {
        ...parsed,
        updatedBy: adminId,
      });
      if (!result) throw new EconomyConfigConflictError(parsed.version);
      await auditPort.record({
        db: tx,
        actorId: adminId,
        actorType: USER_ROLE.ADMIN,
        action: "economy_v3_revision_activated",
        targetType: "economy_v3_revision",
        targetId: String(parsed.version),
        beforeState: { activeRevision: parsed.expectedActiveRevision },
        afterState: { activeRevision: parsed.version },
        details: { reason: parsed.reason },
      });
      return { activeRevision: parsed.version };
    });
  }

  return {
    activateV3EconomySettings,
    listUsers,
    searchUsers,
    getDashboardAnalytics,
    setRole,
    listAdmins,
    grantAdmin,
    revokeAdmin,
    getWallet,
    listLedgerEntries,
    getTutorPayouts,
    getTutorPayoutReport,
    getPendingTutorPayouts,
    getTutorPayoutAllocations,
    previewTutorPayout,
    prepareTutorPayout,
    recordTutorPayoutTransfer,
    voidTutorPayout,
    resolveTutorPayoutReconciliation,
    getTutorTaxConfig,
    updateTutorTaxConfig,
    setTutorTaxRateOverride,
    getV3EconomySettings,
    previewV3EconomySettings,
    saveV3EconomySettings,
  };
}

export type AdminService = ReturnType<typeof createAdminService>;
