import { kolCsv } from "./kol-settlement.csv";
import { enqueueOfficeEvent } from "../office/office-events";
import { createReferralUsageReader } from "./referral-usage.repo";
import { calculateKolSettlement, kolMonthRange } from "./kol-settlement.policy";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  lt,
  or,
  sql,
} from "drizzle-orm";
import {
  friendRewardDecision,
  kolCommissionDecision,
  kolSettlementEntry,
  ledgerEntry,
  paymentRecord,
  referralCampaign,
  referralChoice,
  referralCode,
  referralSemesterUsage,
  referralSettingsRevision,
  user,
  studentTermsAcceptance,
} from "@cogito-app/db/schema";
import {
  studentTermsAcceptanceValues,
  studentTermsConsentSchema,
} from "@cogito-app/auth/student-terms";
import type { AuditPort } from "../audit/audit.service";
import type { DbType } from "../../lib/db";
import type { DbOrTx } from "../../lib/tx";
import type { WalletPort } from "../wallet/wallet.service";
import { ReferralError } from "./referral.errors";
import {
  allocateFriendReferralCode,
  friendReferralPrefix,
} from "./referral.friend-code";
import {
  calculateFriendReward,
  calculateKolCommission,
  DEFAULT_REFERRAL_SETTINGS,
  getReferralSemester,
  isKolCampaignActive,
  isKolPurchaseEligible,
  normalizeReferralCode,
} from "./referral.policy";
import type {
  recordKolTransferInput,
  adjustKolCommissionInput,
  CreateKolCampaignInput,
  ExtendKolCampaignInput,
  ListKolCommissionsInput,
  RetireKolCampaignInput,
  SetKolCampaignPausedInput,
  UpdateReferralSettingsInput,
} from "./referral.types";
import {
  decodeKolCommissionCursor,
  encodeKolCommissionCursor,
} from "./referral.pagination";

const INVALID_CODE_MESSAGE =
  "That referral code is invalid or is no longer active.";

export type ReferralCompletionType =
  | "solo"
  | "group"
  | "series_child"
  | "cohort"
  | "masterclass";

export type EligibleReferralCompletion = {
  studentId: string;
  completionType: ReferralCompletionType;
  completionId: string;
  completedAt: Date;
  chargedMarks: number;
};

async function settingsAt(conn: DbOrTx, at: Date) {
  const [row] = await conn
    .select()
    .from(referralSettingsRevision)
    .where(lte(referralSettingsRevision.effectiveAt, at))
    .orderBy(
      desc(referralSettingsRevision.effectiveAt),
      desc(referralSettingsRevision.version),
    )
    .limit(1);
  return row ?? DEFAULT_REFERRAL_SETTINGS;
}

function settlementTotals(
  decision: typeof kolCommissionDecision.$inferSelect,
  entries: (typeof kolSettlementEntry.$inferSelect)[],
) {
  const adjustment = entries
    .filter((row) => row.kind === "adjustment")
    .reduce((sum, row) => sum + row.amountIdr, 0);
  const transferred = entries
    .filter((row) => row.kind === "transfer")
    .reduce((sum, row) => sum + row.amountIdr, 0);
  // Reversal voids the qualifying obligation, while cash and adjustment history survive.
  const voided =
    decision.paymentStatusSnapshot === "REFUNDED" ||
    decision.providerSuccessTimeState === "unresolved";
  return {
    decision,
    entries,
    ...calculateKolSettlement(
      decision.commissionAmountIdr,
      adjustment,
      transferred,
      voided,
    ),
    ...(decision.providerSuccessTimeState === "unresolved"
      ? { status: "held" }
      : {}),
  };
}

async function settlementSnapshot(conn: DbOrTx, decisionId: string) {
  const [decision] = await conn
    .select()
    .from(kolCommissionDecision)
    .where(eq(kolCommissionDecision.id, decisionId));
  if (!decision)
    throw new ReferralError(
      "KOL_SETTLEMENT_INVALID",
      "Commission decision not found.",
    );
  const entries = await conn
    .select()
    .from(kolSettlementEntry)
    .where(eq(kolSettlementEntry.decisionId, decisionId))
    .orderBy(asc(kolSettlementEntry.createdAt), asc(kolSettlementEntry.id));
  return settlementTotals(decision, entries);
}

export function createReferralService(deps: {
  db: DbType;
  wallet: Pick<WalletPort, "getOrCreate" | "credit">;
  audit: AuditPort;
  clock?: () => Date;
}) {
  const { db, wallet, audit } = deps;
  const now = () => deps.clock?.() ?? new Date();

  async function saveChoice(
    conn: DbOrTx,
    input: { userId: string; code?: string | null; decidedAt: Date },
  ) {
    const [account] = await conn
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(eq(user.id, input.userId))
      .limit(1);
    if (!account)
      throw new ReferralError(
        "REFERRAL_STUDENT_ONLY",
        "Student account was not found.",
      );
    if (account.role !== "student") {
      if (input.code?.trim()) {
        throw new ReferralError(
          "REFERRAL_STUDENT_ONLY",
          "Referral codes are available to student accounts.",
        );
      }
      return null;
    }

    const [existingChoice] = await conn
      .select()
      .from(referralChoice)
      .where(eq(referralChoice.userId, input.userId))
      .limit(1);
    if (existingChoice) return existingChoice;

    const rawCode = input.code?.trim() ?? "";
    const code = rawCode ? normalizeReferralCode(rawCode) : null;
    if (rawCode && !code) {
      throw new ReferralError("INVALID_REFERRAL_CODE", INVALID_CODE_MESSAGE);
    }

    const config = await settingsAt(conn, input.decidedAt);
    let values: typeof referralChoice.$inferInsert;
    if (!code) {
      values = {
        userId: input.userId,
        kind: "none",
        codeId: null,
        codeSnapshot: null,
        referrerUserId: null,
        campaignId: null,
        welcomeMarksSnapshot: 0,
        friendRewardMarksSnapshot: null,
        kolFlatAmountIdrSnapshot: null,
        kolPercentBpsSnapshot: null,
        kolAttributionExpiresAt: null,
        settingsVersion: config.version,
        decidedAt: input.decidedAt,
      };
    } else {
      const [codeRow] = await conn
        .select()
        .from(referralCode)
        .where(eq(referralCode.code, code))
        .limit(1);
      if (!codeRow) {
        throw new ReferralError("INVALID_REFERRAL_CODE", INVALID_CODE_MESSAGE);
      }

      if (codeRow.kind === "friend" && codeRow.referrerUserId) {
        if (codeRow.referrerUserId === input.userId) {
          throw new ReferralError(
            "SELF_REFERRAL",
            "You cannot use your own referral code.",
          );
        }
        const [referrer] = await conn
          .select({ role: user.role })
          .from(user)
          .where(eq(user.id, codeRow.referrerUserId))
          .limit(1);
        if (!referrer || referrer.role !== "student") {
          throw new ReferralError(
            "INVALID_REFERRAL_CODE",
            INVALID_CODE_MESSAGE,
          );
        }
        values = {
          userId: input.userId,
          kind: "friend",
          codeId: codeRow.id,
          codeSnapshot: code,
          referrerUserId: codeRow.referrerUserId,
          campaignId: null,
          welcomeMarksSnapshot: config.welcomeMarks,
          friendRewardMarksSnapshot: config.friendRewardMarks,
          kolFlatAmountIdrSnapshot: null,
          kolPercentBpsSnapshot: null,
          kolAttributionExpiresAt: null,
          settingsVersion: config.version,
          decidedAt: input.decidedAt,
        };
      } else if (codeRow.kind === "kol" && codeRow.campaignId) {
        const [campaign] = await conn
          .select()
          .from(referralCampaign)
          .where(eq(referralCampaign.id, codeRow.campaignId))
          .limit(1);
        if (!campaign || !isKolCampaignActive(campaign, input.decidedAt)) {
          throw new ReferralError(
            "INVALID_REFERRAL_CODE",
            INVALID_CODE_MESSAGE,
          );
        }
        values = {
          userId: input.userId,
          kind: "kol",
          codeId: codeRow.id,
          codeSnapshot: code,
          referrerUserId: null,
          campaignId: campaign.id,
          welcomeMarksSnapshot: campaign.welcomeMarks,
          friendRewardMarksSnapshot: null,
          kolFlatAmountIdrSnapshot: campaign.flatAmountIdr,
          kolPercentBpsSnapshot: campaign.percentBps,
          kolAttributionExpiresAt: new Date(
            input.decidedAt.getTime() +
              campaign.attributionWindowDays * 24 * 60 * 60 * 1000,
          ),
          settingsVersion: config.version,
          decidedAt: input.decidedAt,
        };
      } else {
        throw new ReferralError("INVALID_REFERRAL_CODE", INVALID_CODE_MESSAGE);
      }
    }

    const [savedChoice] = await conn
      .insert(referralChoice)
      .values(values)
      .returning();
    if (!savedChoice) throw new Error("Referral choice was not saved.");

    if (savedChoice.welcomeMarksSnapshot > 0) {
      const studentWallet = await wallet.getOrCreate(input.userId, conn);
      const eventKey = `referral.signup.${input.userId}`;
      await wallet.credit(conn, {
        walletId: studentWallet.id,
        amount: savedChoice.welcomeMarksSnapshot,
        eventKey,
        sourceReference: savedChoice.id,
        actorType: "system",
        reason: "Referral signup welcome reward",
      });
      const [ledger] = await conn
        .select({ id: ledgerEntry.id })
        .from(ledgerEntry)
        .where(
          and(
            eq(ledgerEntry.walletId, studentWallet.id),
            eq(ledgerEntry.eventKey, eventKey),
            eq(ledgerEntry.sourceReference, savedChoice.id),
          ),
        )
        .limit(1);
      if (ledger) {
        await conn
          .update(referralChoice)
          .set({ welcomeLedgerEntryId: ledger.id })
          .where(eq(referralChoice.id, savedChoice.id));
        savedChoice.welcomeLedgerEntryId = ledger.id;
      }
    }
    return savedChoice;
  }

  async function applyEmailSignupChoice(
    conn: DbOrTx,
    input: { userId: string; code?: string | null },
  ) {
    return saveChoice(conn, { ...input, decidedAt: now() });
  }

  async function saveGoogleChoice(
    userId: string,
    input: { code: string | null; consent: unknown },
  ) {
    const consent = studentTermsConsentSchema.parse(input.consent);
    return db.transaction(async (tx) => {
      const [account] = await tx
        .select({
          id: user.id,
          role: user.role,
          referralChoicePending: user.referralChoicePending,
        })
        .from(user)
        .where(eq(user.id, userId))
        .for("update");
      if (!account) {
        throw new ReferralError(
          "REFERRAL_STUDENT_ONLY",
          "Student account was not found.",
        );
      }

      const [existingChoice] = await tx
        .select()
        .from(referralChoice)
        .where(eq(referralChoice.userId, userId))
        .limit(1);
      if (existingChoice && !account.referralChoicePending)
        return existingChoice;
      if (existingChoice) {
        throw new ReferralError(
          "REFERRAL_CHOICE_REQUIRED",
          "This account has an incomplete signup. Contact support.",
        );
      }
      if (account.role !== "student") {
        throw new ReferralError(
          "REFERRAL_STUDENT_ONLY",
          "Referral codes are available to student accounts.",
        );
      }
      if (!account.referralChoicePending) {
        throw new ReferralError(
          "REFERRAL_CHOICE_REQUIRED",
          "This account is not waiting for a referral choice.",
        );
      }

      await tx
        .insert(studentTermsAcceptance)
        .values(studentTermsAcceptanceValues(userId, consent));

      const savedChoice = await saveChoice(tx, {
        userId,
        code: input.code,
        decidedAt: now(),
      });
      if (!savedChoice) throw new Error("Referral choice was not saved.");
      await tx
        .update(user)
        .set({ referralChoicePending: false })
        .where(eq(user.id, userId));
      return savedChoice;
    });
  }

  async function ensureFriendCode(userId: string, name: string) {
    const [existing] = await db
      .select({ code: referralCode.code })
      .from(referralCode)
      .where(eq(referralCode.referrerUserId, userId))
      .limit(1);
    if (existing) return existing.code;

    const prefix = friendReferralPrefix(name, userId);
    const occupied = await db
      .select({ code: referralCode.code })
      .from(referralCode)
      .where(
        sql`${referralCode.code} >= ${`${prefix}000`} AND ${referralCode.code} <= ${`${prefix}999`}`,
      );
    return allocateFriendReferralCode(
      prefix,
      new Set(occupied.map((row) => row.code)),
      async (code) => {
        await db
          .insert(referralCode)
          .values({
            code,
            kind: "friend",
            referrerUserId: userId,
            campaignId: null,
          })
          .onConflictDoNothing();
        const [createdOrRaced] = await db
          .select({ code: referralCode.code })
          .from(referralCode)
          .where(eq(referralCode.referrerUserId, userId))
          .limit(1);
        return createdOrRaced?.code;
      },
    ).catch(async (error: unknown) => {
      if (
        !(error instanceof ReferralError) ||
        error.code !== "REFERRAL_CODE_EXHAUSTED"
      )
        throw error;
      // A concurrent request for this owner may have filled the last slot in our snapshot.
      const [winner] = await db
        .select({ code: referralCode.code })
        .from(referralCode)
        .where(eq(referralCode.referrerUserId, userId))
        .limit(1);
      if (winner) return winner.code;
      throw error;
    });
  }

  async function getMine(userId: string) {
    const [account] = await db
      .select({ role: user.role, name: user.name })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    if (account?.role !== "student") {
      throw new ReferralError(
        "REFERRAL_STUDENT_ONLY",
        "Referral details are available to student accounts.",
      );
    }

    const at = now();
    const semester = getReferralSemester(at);
    const [usage] = await db
      .select({ creditedMarks: referralSemesterUsage.creditedMarks })
      .from(referralSemesterUsage)
      .where(
        and(
          eq(referralSemesterUsage.referrerUserId, userId),
          eq(referralSemesterUsage.semesterKey, semester.key),
        ),
      )
      .limit(1);
    const config = await settingsAt(db, at);
    const friends = await db
      .select({
        id: referralChoice.id,
        name: user.name,
        joinedAt: user.createdAt,
        completedAt: friendRewardDecision.completedAt,
        creditedMarks: friendRewardDecision.creditedMarks,
      })
      .from(referralChoice)
      .innerJoin(user, eq(user.id, referralChoice.userId))
      .leftJoin(
        friendRewardDecision,
        eq(friendRewardDecision.choiceId, referralChoice.id),
      )
      .where(
        and(
          eq(referralChoice.referrerUserId, userId),
          eq(referralChoice.kind, "friend"),
        ),
      )
      .orderBy(desc(referralChoice.decidedAt), desc(referralChoice.id));
    const earnedMarks = usage?.creditedMarks ?? 0;
    return {
      friends,
      code: await ensureFriendCode(userId, account.name),
      settings: {
        welcomeMarks: config.welcomeMarks,
        friendRewardMarks: config.friendRewardMarks,
      },
      semester: {
        key: semester.key,
        startsAt: semester.startsAt,
        endsAt: semester.endsAt,
        earnedMarks,
        capMarks: config.semesterCapMarks,
        remainingMarks: Math.max(0, config.semesterCapMarks - earnedMarks),
      },
    };
  }

  async function getSettings() {
    return settingsAt(db, now());
  }

  async function updateSettings(
    adminId: string,
    input: UpdateReferralSettingsInput,
  ) {
    return db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended('cogito-referral-settings', 0))`,
      );
      const at = now();
      const current = await settingsAt(tx, at);
      if (current.version !== input.expectedVersion) {
        throw new ReferralError(
          "REFERRAL_SETTINGS_CONFLICT",
          "Referral settings changed. Reload and try again.",
        );
      }
      const [revision] = await tx
        .insert(referralSettingsRevision)
        .values({
          version: current.version + 1,
          welcomeMarks: input.welcomeMarks,
          friendRewardMarks: input.friendRewardMarks,
          semesterCapMarks: input.semesterCapMarks,
          effectiveAt: at,
          changedBy: adminId,
          reason: input.reason,
        })
        .returning();
      if (!revision) throw new Error("Referral settings were not saved.");
      await audit.record({
        db: tx,
        actorId: adminId,
        actorType: "admin",
        action: "referral_settings_updated",
        targetId: revision.id,
        targetType: "referral_settings_revision",
        beforeState: current,
        afterState: revision,
        details: { reason: input.reason },
      });
      return revision;
    });
  }

  async function createKolCampaign(
    adminId: string | null,
    input: CreateKolCampaignInput,
  ) {
    const activatedAt = input.activationAt ?? now();
    if (input.expiresAt <= activatedAt) {
      throw new ReferralError(
        "REFERRAL_CAMPAIGN_INVALID",
        "Campaign expiry must be after activation.",
      );
    }
    try {
      return await db.transaction(async (tx) => {
        const [campaign] = await tx
          .insert(referralCampaign)
          .values({
            name: input.name,
            welcomeMarks: input.welcomeMarks,
            campaignType: input.campaignType ?? "kol",
            partnerName: input.partnerName?.trim() || null,
            bankName: input.bankName?.trim() || null,
            bankAccountNumber: input.bankAccountNumber?.trim() || null,
            bankAccountHolderName: input.bankAccountHolderName?.trim() || null,
            notes: input.notes?.trim() || null,
            activationAt: activatedAt,
            expiresAt: input.expiresAt,
            attributionWindowDays: input.attributionWindowDays,
            flatAmountIdr: input.flatAmountIdr,
            percentBps: input.percentBps,
            createdBy: adminId,
          })
          .returning();
        if (!campaign) throw new Error("KOL campaign was not saved.");
        const [code] = await tx
          .insert(referralCode)
          .values({
            code: input.code,
            kind: "kol",
            referrerUserId: null,
            campaignId: campaign.id,
          })
          .returning();
        if (!code) throw new Error("KOL campaign code was not saved.");
        await audit.record({
          db: tx,
          actorId: adminId,
          actorType: "admin",
          action: "kol_referral_campaign_created",
          targetId: campaign.id,
          targetType: "referral_campaign",
          beforeState: {},
          afterState: { ...campaign, code: code.code },
          details: {},
        });
        return { ...campaign, code: code.code };
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505"
      ) {
        throw new ReferralError(
          "REFERRAL_CODE_TAKEN",
          "That referral code is already in use.",
        );
      }
      throw error;
    }
  }

  async function listKolCampaigns() {
    return db
      .select({
        id: referralCampaign.id,
        name: referralCampaign.name,
        welcomeMarks: referralCampaign.welcomeMarks,
        campaignType: referralCampaign.campaignType,
        partnerName: referralCampaign.partnerName,
        bankName: referralCampaign.bankName,
        bankAccountNumber: referralCampaign.bankAccountNumber,
        bankAccountHolderName: referralCampaign.bankAccountHolderName,
        notes: referralCampaign.notes,
        code: referralCode.code,
        activationAt: referralCampaign.activationAt,
        expiresAt: referralCampaign.expiresAt,
        pausedAt: referralCampaign.pausedAt,
        retiredAt: referralCampaign.retiredAt,
        attributionWindowDays: referralCampaign.attributionWindowDays,
        flatAmountIdr: referralCampaign.flatAmountIdr,
        percentBps: referralCampaign.percentBps,
        createdAt: referralCampaign.createdAt,
      })
      .from(referralCampaign)
      .innerJoin(referralCode, eq(referralCode.campaignId, referralCampaign.id))
      .orderBy(desc(referralCampaign.createdAt));
  }

  async function setKolCampaignPaused(
    adminId: string,
    input: SetKolCampaignPausedInput,
  ) {
    return db.transaction(async (tx) => {
      const [campaign] = await tx
        .select()
        .from(referralCampaign)
        .where(eq(referralCampaign.id, input.id))
        .for("update");
      if (!campaign) {
        throw new ReferralError(
          "REFERRAL_CAMPAIGN_INVALID",
          "Campaign not found.",
        );
      }
      if (campaign.retiredAt)
        throw new ReferralError(
          "REFERRAL_CAMPAIGN_INVALID",
          "Retired campaigns cannot be changed.",
        );
      if (input.paused && campaign.pausedAt) return campaign;
      if (!input.paused && !campaign.pausedAt) return campaign;
      const pausedAt = input.paused ? now() : null;
      const updated = (
        await tx
          .update(referralCampaign)
          .set({ pausedAt })
          .where(eq(referralCampaign.id, campaign.id))
          .returning()
      )[0]!;
      await audit.record({
        db: tx,
        actorId: adminId,
        actorType: "admin",
        action: input.paused
          ? "kol_referral_campaign_paused"
          : "kol_referral_campaign_resumed",
        targetId: updated.id,
        targetType: "referral_campaign",
        beforeState: { pausedAt: campaign.pausedAt },
        afterState: { pausedAt: updated.pausedAt },
        details: { reason: input.reason },
      });
      return updated;
    });
  }

  async function extendKolCampaign(
    adminId: string,
    input: ExtendKolCampaignInput,
  ) {
    return db.transaction(async (tx) => {
      const [campaign] = await tx
        .select()
        .from(referralCampaign)
        .where(eq(referralCampaign.id, input.id))
        .for("update");
      if (!campaign) {
        throw new ReferralError(
          "REFERRAL_CAMPAIGN_INVALID",
          "Campaign not found.",
        );
      }
      if (campaign.retiredAt)
        throw new ReferralError(
          "REFERRAL_CAMPAIGN_INVALID",
          "Retired campaigns cannot be changed.",
        );
      if (input.expiresAt <= campaign.expiresAt) {
        throw new ReferralError(
          "REFERRAL_CAMPAIGN_INVALID",
          "The new expiry must be later than the current expiry.",
        );
      }
      if (input.expiresAt <= now()) {
        throw new ReferralError(
          "REFERRAL_CAMPAIGN_INVALID",
          "The new expiry must be in the future.",
        );
      }
      const updated = (
        await tx
          .update(referralCampaign)
          .set({ expiresAt: input.expiresAt })
          .where(eq(referralCampaign.id, campaign.id))
          .returning()
      )[0]!;
      await audit.record({
        db: tx,
        actorId: adminId,
        actorType: "admin",
        action: "kol_referral_campaign_extended",
        targetId: updated.id,
        targetType: "referral_campaign",
        beforeState: { expiresAt: campaign.expiresAt },
        afterState: { expiresAt: updated.expiresAt },
        details: { reason: input.reason },
      });
      return updated;
    });
  }

  async function retireKolCampaign(
    adminId: string,
    input: RetireKolCampaignInput,
  ) {
    return db.transaction(async (tx) => {
      const [campaign] = await tx
        .select()
        .from(referralCampaign)
        .where(eq(referralCampaign.id, input.id))
        .for("update");
      if (!campaign) {
        throw new ReferralError(
          "REFERRAL_CAMPAIGN_INVALID",
          "Campaign not found.",
        );
      }
      if (campaign.retiredAt) return campaign;
      const updated = (
        await tx
          .update(referralCampaign)
          .set({ retiredAt: now() })
          .where(eq(referralCampaign.id, campaign.id))
          .returning()
      )[0]!;
      await audit.record({
        db: tx,
        actorId: adminId,
        actorType: "admin",
        action: "kol_referral_campaign_retired",
        targetId: updated.id,
        targetType: "referral_campaign",
        beforeState: { retiredAt: campaign.retiredAt },
        afterState: { retiredAt: updated.retiredAt },
        details: { reason: input.reason },
      });
      return updated;
    });
  }

  async function retireKolCampaignByCode(code: string) {
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({ campaign: referralCampaign })
        .from(referralCampaign)
        .innerJoin(
          referralCode,
          eq(referralCode.campaignId, referralCampaign.id),
        )
        .where(eq(referralCode.code, code.trim().toUpperCase()))
        .for("update");
      if (!row)
        throw new ReferralError(
          "REFERRAL_CAMPAIGN_INVALID",
          "Campaign not found.",
        );
      if (row.campaign.retiredAt) return row.campaign;
      const [updated] = await tx
        .update(referralCampaign)
        .set({ retiredAt: now() })
        .where(eq(referralCampaign.id, row.campaign.id))
        .returning();
      return updated!;
    });
  }

  // Student top-ups are Midtrans-only. KOL commission follows a successful
  // provider payment; manual bank-transfer top-ups are out of scope.
  async function recordSuccessfulKolTopUp(
    conn: DbOrTx,
    input: {
      paymentId: string;
      providerSuccessTimeStatus?: "verified" | "unavailable";
    },
  ) {
    const [payment] = await conn
      .select({
        id: paymentRecord.id,
        userId: paymentRecord.userId,
        amountIdr: paymentRecord.amountIdr,
        status: paymentRecord.status,
        providerSuccessAt: paymentRecord.providerSuccessAt,
        providerRefundKind: paymentRecord.providerRefundKind,
        providerRefundAmountIdr: paymentRecord.providerRefundAmountIdr,
        providerRefundIdentity: paymentRecord.providerRefundIdentity,
      })
      .from(paymentRecord)
      .where(eq(paymentRecord.id, input.paymentId))
      .limit(1);
    if (
      !payment ||
      (payment.status !== "PAID" &&
        payment.status !== "SETTLED" &&
        payment.status !== "REFUNDED" &&
        payment.providerRefundKind !== "partial")
    ) {
      return null;
    }

    // Serialize successful payments for this attribution before choosing the
    // earliest provider success. The unique decision index is the backstop.
    const [choice] = await conn
      .select()
      .from(referralChoice)
      .where(eq(referralChoice.userId, payment.userId))
      .for("update");
    if (
      !choice ||
      choice.kind !== "kol" ||
      !choice.campaignId ||
      !choice.kolAttributionExpiresAt
    ) {
      return null;
    }

    const [account] = await conn
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(eq(user.id, payment.userId))
      .for("share");
    if (!account || account.role !== "student") return null;

    const providerSuccessAt =
      payment.providerSuccessAt instanceof Date &&
      Number.isFinite(payment.providerSuccessAt.getTime())
        ? payment.providerSuccessAt
        : null;
    if (
      !providerSuccessAt &&
      input.providerSuccessTimeStatus !== "unavailable"
    ) {
      throw new Error(
        "An unresolved KOL purchase must be explicitly marked as missing provider time.",
      );
    }

    const [existing] = await conn
      .select()
      .from(kolCommissionDecision)
      .where(eq(kolCommissionDecision.referredUserId, payment.userId))
      .for("update");

    const [unresolvedPayment] = await conn
      .select({
        id: paymentRecord.id,
        amountIdr: paymentRecord.amountIdr,
        status: paymentRecord.status,
        providerRefundKind: paymentRecord.providerRefundKind,
        providerRefundAmountIdr: paymentRecord.providerRefundAmountIdr,
        providerRefundIdentity: paymentRecord.providerRefundIdentity,
      })
      .from(paymentRecord)
      .where(
        and(
          eq(paymentRecord.userId, payment.userId),
          or(
            inArray(paymentRecord.status, ["PAID", "SETTLED", "REFUNDED"]),
            eq(paymentRecord.providerRefundKind, "partial"),
          ),
          isNull(paymentRecord.providerSuccessAt),
        ),
      )
      .orderBy(asc(paymentRecord.id))
      .limit(1);

    const termsSnapshot = {
      flatAmountIdrSnapshot: choice.kolFlatAmountIdrSnapshot ?? 0,
      percentBpsSnapshot: choice.kolPercentBpsSnapshot ?? 0,
    };

    if (unresolvedPayment) {
      const afterState = {
        paymentId: unresolvedPayment.id,
        providerSuccessAt: null,
        providerSuccessTimeState: "unresolved" as const,
        purchaseAmountIdr: unresolvedPayment.amountIdr,
        paymentStatus: unresolvedPayment.status,
        refundReconciliationState:
          unresolvedPayment.providerRefundKind === "partial"
            ? ("partial_refund" as const)
            : ("none" as const),
        providerRefundAmountIdr:
          unresolvedPayment.providerRefundAmountIdr ?? null,
        providerRefundIdentity:
          unresolvedPayment.providerRefundIdentity ?? null,
        commissionAmountIdr: 0,
      };
      const refundReconciliationState = afterState.refundReconciliationState;
      if (existing) {
        const changed =
          existing.paymentId !== unresolvedPayment.id ||
          existing.providerSuccessTimeState !== "unresolved" ||
          existing.purchaseAmountIdrSnapshot !== unresolvedPayment.amountIdr ||
          existing.paymentStatusSnapshot !== unresolvedPayment.status ||
          existing.refundReconciliationState !== refundReconciliationState ||
          existing.providerRefundAmountIdrSnapshot !==
            afterState.providerRefundAmountIdr ||
          existing.providerRefundIdentitySnapshot !==
            afterState.providerRefundIdentity ||
          existing.commissionAmountIdr !== 0;
        if (!changed) return existing;
        const [held] = await conn
          .update(kolCommissionDecision)
          .set({
            paymentId: unresolvedPayment.id,
            providerSuccessAt: null,
            providerSuccessTimeState: "unresolved",
            paymentStatusSnapshot: unresolvedPayment.status,
            refundReconciliationState,
            providerRefundAmountIdrSnapshot:
              unresolvedPayment.providerRefundAmountIdr ?? null,
            providerRefundIdentitySnapshot:
              unresolvedPayment.providerRefundIdentity ?? null,
            purchaseAmountIdrSnapshot: unresolvedPayment.amountIdr,
            ...termsSnapshot,
            commissionAmountIdr: 0,
            updatedAt: now(),
          })
          .where(eq(kolCommissionDecision.id, existing.id))
          .returning();
        if (!held) throw new Error("KOL commission hold was not saved.");
        const action =
          existing.paymentStatusSnapshot !== "REFUNDED" &&
          unresolvedPayment.status === "REFUNDED"
            ? "kol_commission_refund_invalidation"
            : refundReconciliationState === "partial_refund"
              ? "kol_commission_partial_refund_reconciliation"
              : "kol_commission_provider_time_unresolved";
        const reason =
          action === "kol_commission_refund_invalidation"
            ? "A full refund changed the reserved first purchase; its zero commission and first-event reservation were audited."
            : action === "kol_commission_partial_refund_reconciliation"
              ? "A partial refund requires manual reconciliation; the historical commission remains zero while provider time is unresolved."
              : "Provider confirms a successful or refunded purchase but exposes no authoritative success time; commission is held pending ordering evidence.";
        await audit.record({
          db: conn,
          actorId: null,
          actorType: "system",
          action,
          targetId: existing.id,
          targetType: "kol_commission_decision",
          beforeState: {
            paymentId: existing.paymentId,
            providerSuccessAt: existing.providerSuccessAt,
            providerSuccessTimeState: existing.providerSuccessTimeState,
            purchaseAmountIdr: existing.purchaseAmountIdrSnapshot,
            paymentStatus: existing.paymentStatusSnapshot,
            refundReconciliationState: existing.refundReconciliationState,
            providerRefundAmountIdr: existing.providerRefundAmountIdrSnapshot,
            providerRefundIdentity: existing.providerRefundIdentitySnapshot,
            commissionAmountIdr: existing.commissionAmountIdr,
          },
          afterState,
          details: { reason },
        });
        return held;
      }
      const [held] = await conn
        .insert(kolCommissionDecision)
        .values({
          referredUserId: payment.userId,
          choiceId: choice.id,
          paymentId: unresolvedPayment.id,
          providerSuccessAt: null,
          providerSuccessTimeState: "unresolved",
          paymentStatusSnapshot: unresolvedPayment.status,
          refundReconciliationState,
          providerRefundAmountIdrSnapshot:
            unresolvedPayment.providerRefundAmountIdr ?? null,
          providerRefundIdentitySnapshot:
            unresolvedPayment.providerRefundIdentity ?? null,
          purchaseAmountIdrSnapshot: unresolvedPayment.amountIdr,
          ...termsSnapshot,
          commissionAmountIdr: 0,
        })
        .returning();
      if (!held) throw new Error("KOL commission hold was not saved.");
      await audit.record({
        db: conn,
        actorId: null,
        actorType: "system",
        action: "kol_commission_provider_time_unresolved",
        targetId: held.id,
        targetType: "kol_commission_decision",
        afterState,
        details: {
          choiceId: choice.id,
          reason:
            "Provider confirms a successful or refunded purchase but exposes no authoritative success time; commission is held pending ordering evidence.",
        },
      });
      return held;
    }

    const [earliestEligible] = await conn
      .select({
        id: paymentRecord.id,
        amountIdr: paymentRecord.amountIdr,
        status: paymentRecord.status,
        providerRefundKind: paymentRecord.providerRefundKind,
        providerRefundAmountIdr: paymentRecord.providerRefundAmountIdr,
        providerRefundIdentity: paymentRecord.providerRefundIdentity,
        providerSuccessAt: paymentRecord.providerSuccessAt,
      })
      .from(paymentRecord)
      .where(
        and(
          eq(paymentRecord.userId, payment.userId),
          or(
            inArray(paymentRecord.status, ["PAID", "SETTLED", "REFUNDED"]),
            eq(paymentRecord.providerRefundKind, "partial"),
          ),
          isNotNull(paymentRecord.providerSuccessAt),
          lt(paymentRecord.providerSuccessAt, choice.kolAttributionExpiresAt),
        ),
      )
      .orderBy(asc(paymentRecord.providerSuccessAt), asc(paymentRecord.id))
      .limit(1);

    let winner = earliestEligible;
    if (!winner && existing?.providerSuccessTimeState === "unresolved") {
      const [resolvedReservation] = await conn
        .select({
          id: paymentRecord.id,
          amountIdr: paymentRecord.amountIdr,
          status: paymentRecord.status,
          providerRefundKind: paymentRecord.providerRefundKind,
          providerRefundAmountIdr: paymentRecord.providerRefundAmountIdr,
          providerRefundIdentity: paymentRecord.providerRefundIdentity,
          providerSuccessAt: paymentRecord.providerSuccessAt,
        })
        .from(paymentRecord)
        .where(eq(paymentRecord.id, existing.paymentId))
        .limit(1);
      winner = resolvedReservation;
    }
    if (!winner || !(winner.providerSuccessAt instanceof Date)) {
      return existing ?? null;
    }

    const isEligible = isKolPurchaseEligible(
      winner.providerSuccessAt,
      choice.kolAttributionExpiresAt,
    );
    if (!isEligible && !existing) {
      return null;
    }

    const commissionAmountIdr =
      winner.status === "REFUNDED" || !isEligible
        ? 0
        : calculateKolCommission({
            purchaseAmountIdr: winner.amountIdr,
            flatAmountIdr: termsSnapshot.flatAmountIdrSnapshot,
            percentBps: termsSnapshot.percentBpsSnapshot,
          });
    const refundReconciliationState =
      winner.providerRefundKind === "partial" ? "partial_refund" : "none";
    const purchaseSnapshot = {
      paymentId: winner.id,
      paymentStatus: winner.status,
      providerSuccessAt: winner.providerSuccessAt,
      providerSuccessTimeState: "verified" as const,
      purchaseAmountIdr: winner.amountIdr,
      refundReconciliationState,
      providerRefundAmountIdr: winner.providerRefundAmountIdr ?? null,
      providerRefundIdentity: winner.providerRefundIdentity ?? null,
      commissionAmountIdr,
    };

    if (existing) {
      const changed =
        existing.paymentId !== winner.id ||
        existing.providerSuccessAt?.getTime() !==
          winner.providerSuccessAt.getTime() ||
        existing.providerSuccessTimeState !== "verified" ||
        existing.paymentStatusSnapshot !== winner.status ||
        existing.refundReconciliationState !== refundReconciliationState ||
        existing.providerRefundAmountIdrSnapshot !==
          (winner.providerRefundAmountIdr ?? null) ||
        existing.providerRefundIdentitySnapshot !==
          (winner.providerRefundIdentity ?? null) ||
        existing.purchaseAmountIdrSnapshot !== winner.amountIdr ||
        existing.commissionAmountIdr !== commissionAmountIdr;
      if (!changed) return existing;

      const [corrected] = await conn
        .update(kolCommissionDecision)
        .set({
          paymentId: winner.id,
          providerSuccessAt: winner.providerSuccessAt,
          providerSuccessTimeState: "verified",
          paymentStatusSnapshot: winner.status,
          refundReconciliationState,
          providerRefundAmountIdrSnapshot:
            winner.providerRefundAmountIdr ?? null,
          providerRefundIdentitySnapshot: winner.providerRefundIdentity ?? null,
          purchaseAmountIdrSnapshot: winner.amountIdr,
          ...termsSnapshot,
          commissionAmountIdr,
          updatedAt: now(),
        })
        .where(eq(kolCommissionDecision.id, existing.id))
        .returning();
      if (!corrected)
        throw new Error("KOL commission correction was not saved.");
      let action: string = "kol_commission_earlier_purchase_correction";
      if (existing.providerSuccessTimeState === "unresolved") {
        action = "kol_commission_provider_time_resolved";
      } else if (refundReconciliationState === "partial_refund") {
        action = "kol_commission_partial_refund_reconciliation";
      } else if (winner.status === "REFUNDED") {
        action =
          existing.paymentId === winner.id
            ? "kol_commission_refund_invalidation"
            : "kol_commission_earlier_refunded_purchase_correction";
      }
      const reason =
        action === "kol_commission_refund_invalidation"
          ? "Refund invalidated the commission while preserving the first-purchase reservation."
          : action === "kol_commission_earlier_refunded_purchase_correction"
            ? "A late earlier verified purchase was found refunded; the first-event decision moved to it with zero commission."
            : action === "kol_commission_provider_time_resolved" && !isEligible
              ? "A verified provider success time resolved the hold, but the payment was at or after attribution expiry and receives zero commission."
              : action === "kol_commission_provider_time_resolved"
                ? "A verified provider success time resolved the previous hold and all known purchase times were re-evaluated."
                : "Late earlier provider success callback; candidate ordering re-evaluated by provider time and payment ID.";
      await audit.record({
        db: conn,
        actorId: null,
        actorType: "system",
        action,
        targetId: existing.id,
        targetType: "kol_commission_decision",
        beforeState: {
          paymentId: existing.paymentId,
          providerSuccessAt: existing.providerSuccessAt,
          providerSuccessTimeState: existing.providerSuccessTimeState,
          paymentStatus: existing.paymentStatusSnapshot,
          refundReconciliationState: existing.refundReconciliationState,
          providerRefundAmountIdr: existing.providerRefundAmountIdrSnapshot,
          providerRefundIdentity: existing.providerRefundIdentitySnapshot,
          purchaseAmountIdr: existing.purchaseAmountIdrSnapshot,
          commissionAmountIdr: existing.commissionAmountIdr,
        },
        afterState: purchaseSnapshot,
        details: { reason },
      });
      return corrected;
    }

    const [decision] = await conn
      .insert(kolCommissionDecision)
      .values({
        referredUserId: payment.userId,
        choiceId: choice.id,
        paymentId: winner.id,
        providerSuccessAt: winner.providerSuccessAt,
        providerSuccessTimeState: "verified",
        paymentStatusSnapshot: winner.status,
        refundReconciliationState,
        providerRefundAmountIdrSnapshot: winner.providerRefundAmountIdr ?? null,
        providerRefundIdentitySnapshot: winner.providerRefundIdentity ?? null,
        purchaseAmountIdrSnapshot: winner.amountIdr,
        ...termsSnapshot,
        commissionAmountIdr,
      })
      .returning();
    if (!decision) throw new Error("KOL commission decision was not saved.");
    await audit.record({
      db: conn,
      actorId: null,
      actorType: "system",
      action:
        refundReconciliationState === "partial_refund"
          ? "kol_commission_partial_refund_reconciliation"
          : winner.status === "REFUNDED"
            ? "kol_commission_first_refunded_purchase_reserved"
            : "kol_commission_first_purchase_recorded",
      targetId: decision.id,
      targetType: "kol_commission_decision",
      afterState: purchaseSnapshot,
      details: {
        choiceId: choice.id,
        ...(winner.status === "REFUNDED"
          ? { reason: "First eligible purchase was already refunded." }
          : {}),
      },
    });
    return decision;
  }

  async function getKolSettlement(input: { decisionId: string }) {
    return db.transaction(async (tx) => {
      await tx
        .select({ id: kolCommissionDecision.id })
        .from(kolCommissionDecision)
        .where(eq(kolCommissionDecision.id, input.decisionId))
        .for("update");
      const snapshot = await settlementSnapshot(tx, input.decisionId);
      const [campaign] = await tx
        .select({
          name: referralCampaign.name,
          campaignType: referralCampaign.campaignType,
          partnerName: referralCampaign.partnerName,
          bankName: referralCampaign.bankName,
          bankAccountNumber: referralCampaign.bankAccountNumber,
          bankAccountHolderName: referralCampaign.bankAccountHolderName,
          notes: referralCampaign.notes,
        })
        .from(referralChoice)
        .innerJoin(
          referralCampaign,
          eq(referralCampaign.id, referralChoice.campaignId),
        )
        .where(eq(referralChoice.id, snapshot.decision.choiceId));
      return { ...snapshot, campaign: campaign ?? null };
    });
  }

  async function writeKolSettlement(
    actorId: string,
    input:
      | typeof recordKolTransferInput._output
      | typeof adjustKolCommissionInput._output,
    kind: "transfer" | "adjustment",
  ) {
    return db.transaction(async (tx) => {
      // Provider reconciliation takes this same lock; settlement never acquires payment/wallet locks.
      await tx
        .select({ id: kolCommissionDecision.id })
        .from(kolCommissionDecision)
        .where(eq(kolCommissionDecision.id, input.decisionId))
        .for("update");
      const before = await settlementSnapshot(tx, input.decisionId);
      const [prior] = await tx
        .select()
        .from(kolSettlementEntry)
        .where(eq(kolSettlementEntry.operationId, input.operationId));
      const paidAt = "paidAt" in input ? input.paidAt : null;
      const reference = "reference" in input ? input.reference : null;
      const reason = "reason" in input ? input.reason : null;
      const expectedObligationIdr =
        "expectedObligationIdr" in input ? input.expectedObligationIdr : null;
      if (prior) {
        if (
          prior.decisionId !== input.decisionId ||
          prior.createdBy !== actorId ||
          prior.kind !== kind ||
          prior.amountIdr !== input.amountIdr ||
          prior.paidAt?.getTime() !== paidAt?.getTime() ||
          prior.reference !== reference ||
          prior.reason !== reason ||
          prior.expectedObligationIdr !== expectedObligationIdr
        )
          throw new ReferralError(
            "KOL_SETTLEMENT_CONFLICT",
            "Operation ID already used with different values.",
          );
        return before;
      }
      if (kind === "adjustment") {
        if (
          !("expectedObligationIdr" in input) ||
          before.obligationIdr !== input.expectedObligationIdr
        )
          throw new ReferralError(
            "KOL_SETTLEMENT_CONFLICT",
            "Commission changed. Review the current obligation.",
          );
        if (
          before.decision.paymentStatusSnapshot === "REFUNDED" ||
          before.decision.providerSuccessTimeState === "unresolved" ||
          before.obligationIdr + input.amountIdr < 0
        )
          throw new ReferralError(
            "KOL_SETTLEMENT_INVALID",
            "Cannot adjust a void/unresolved commission or create a negative obligation.",
          );
      }
      if (paidAt && paidAt > now())
        throw new ReferralError(
          "KOL_SETTLEMENT_INVALID",
          "Payment date cannot be in the future.",
        );
      const inserted = await tx
        .insert(kolSettlementEntry)
        .values({
          decisionId: input.decisionId,
          operationId: input.operationId,
          kind,
          amountIdr: input.amountIdr,
          expectedObligationIdr,
          paidAt,
          reference,
          reason,
          createdBy: actorId,
        })
        .onConflictDoNothing()
        .returning();
      if (!inserted.length)
        throw new ReferralError(
          "KOL_SETTLEMENT_CONFLICT",
          "Operation ID already used. Reload before retrying.",
        );
      const after = await settlementSnapshot(tx, input.decisionId);
      await audit.record({
        db: tx,
        actorId,
        actorType: "admin",
        action:
          kind === "transfer"
            ? "kol_external_transfer_recorded"
            : "kol_commission_adjusted",
        targetType: "kol_commission_decision",
        targetId: input.decisionId,
        beforeState: {
          obligationIdr: before.obligationIdr,
          transferredIdr: before.transferredIdr,
          outstandingIdr: before.outstandingIdr,
          overpaymentIdr: before.overpaymentIdr,
        },
        afterState: {
          obligationIdr: after.obligationIdr,
          transferredIdr: after.transferredIdr,
          outstandingIdr: after.outstandingIdr,
          overpaymentIdr: after.overpaymentIdr,
        },
        details: {
          amountIdr: input.amountIdr,
          entryId: inserted[0]!.id,
          operationId: input.operationId,
          reason,
          paidAt,
          reference,
        },
      });
      return after;
    });
  }

  const recordKolTransfer = (
    actorId: string,
    input: typeof recordKolTransferInput._output,
  ) => writeKolSettlement(actorId, input, "transfer");
  const adjustKolCommission = (
    actorId: string,
    input: typeof adjustKolCommissionInput._output,
  ) => writeKolSettlement(actorId, input, "adjustment");

  async function exportKolMonthly(input: { month: string }) {
    const { from, to } = kolMonthRange(input.month);
    // Current reconciliation, selected by purchase/transfer/adjustment activity in the WIB month.
    return db.transaction(
      async (tx) => {
        const rows = await tx
          .select({
            id: kolCommissionDecision.id,
            decision: kolCommissionDecision,
            name: user.name,
            email: user.email,
            campaign: referralCampaign.name,
            campaignType: referralCampaign.campaignType,
            partnerName: referralCampaign.partnerName,
            bankName: referralCampaign.bankName,
            bankAccountNumber: referralCampaign.bankAccountNumber,
            bankAccountHolderName: referralCampaign.bankAccountHolderName,
            notes: referralCampaign.notes,
            code: referralChoice.codeSnapshot,
          })
          .from(kolCommissionDecision)
          .innerJoin(user, eq(user.id, kolCommissionDecision.referredUserId))
          .innerJoin(
            referralChoice,
            eq(referralChoice.id, kolCommissionDecision.choiceId),
          )
          .innerJoin(
            referralCampaign,
            eq(referralCampaign.id, referralChoice.campaignId),
          )
          .where(
            sql`(${kolCommissionDecision.providerSuccessAt} >= ${from.toISOString()}::timestamptz AND ${kolCommissionDecision.providerSuccessAt} < ${to.toISOString()}::timestamptz) OR (${kolCommissionDecision.providerSuccessAt} IS NULL AND ${kolCommissionDecision.createdAt} >= ${from.toISOString()}::timestamptz AND ${kolCommissionDecision.createdAt} < ${to.toISOString()}::timestamptz) OR EXISTS (SELECT 1 FROM ${kolSettlementEntry} WHERE ${kolSettlementEntry.decisionId} = ${kolCommissionDecision.id} AND coalesce(${kolSettlementEntry.paidAt}, ${kolSettlementEntry.createdAt}) >= ${from.toISOString()}::timestamptz AND coalesce(${kolSettlementEntry.paidAt}, ${kolSettlementEntry.createdAt}) < ${to.toISOString()}::timestamptz)`,
          )
          .orderBy(asc(kolCommissionDecision.id))
          .limit(5001);
        if (rows.length > 5000)
          throw new ReferralError(
            "KOL_SETTLEMENT_INVALID",
            "Export exceeds 5000 decisions; contact support for a scoped export.",
          );
        const csvRows: unknown[][] = [
          [
            "Activity month (WIB)",
            "Row type",
            "Decision ID",
            "Campaign",
            "Code",
            "Campaign type",
            "Partner / KOL",
            "Bank",
            "Bank account number",
            "Bank account holder",
            "Campaign notes",
            "Student",
            "Email",
            "Qualifying payment ID",
            "Purchase IDR",
            "Provider success UTC",
            "Provider time state",
            "Payment status",
            "Refund reconciliation",
            "Calculated IDR (current)",
            "Adjustments IDR (lifetime)",
            "Obligation IDR (current)",
            "Transferred IDR (lifetime)",
            "Outstanding IDR (current)",
            "Overpayment IDR (current)",
            "Entry ID",
            "Entry amount IDR",
            "Paid at UTC",
            "Reference",
            "Reason",
            "Actor",
            "Recorded at UTC",
          ],
        ];
        const entries = rows.length
          ? await tx
              .select()
              .from(kolSettlementEntry)
              .where(
                inArray(
                  kolSettlementEntry.decisionId,
                  rows.map((row) => row.id),
                ),
              )
              .orderBy(
                asc(kolSettlementEntry.createdAt),
                asc(kolSettlementEntry.id),
              )
          : [];
        const byDecision = new Map<
          string,
          (typeof kolSettlementEntry.$inferSelect)[]
        >();
        for (const entry of entries) {
          const group = byDecision.get(entry.decisionId) ?? [];
          group.push(entry);
          byDecision.set(entry.decisionId, group);
        }
        for (const row of rows) {
          const snapshot = settlementTotals(
            row.decision,
            byDecision.get(row.id) ?? [],
          );
          const d = snapshot.decision;
          const prefix = [
            input.month,
            "summary",
            row.id,
            row.campaign,
            row.code,
            row.campaignType,
            row.partnerName,
            row.bankName,
            row.bankAccountNumber,
            row.bankAccountHolderName,
            row.notes,
            row.name,
            row.email,
            d.paymentId,
            d.purchaseAmountIdrSnapshot,
            d.providerSuccessAt,
            d.providerSuccessTimeState,
            d.paymentStatusSnapshot,
            d.refundReconciliationState,
            snapshot.calculatedIdr,
            snapshot.adjustmentIdr,
            snapshot.obligationIdr,
            snapshot.transferredIdr,
            snapshot.outstandingIdr,
            snapshot.overpaymentIdr,
          ];
          csvRows.push([...prefix, "", "", "", "", "", "", ""]);
          for (const entry of snapshot.entries) {
            const activityAt = entry.paidAt ?? entry.createdAt;
            if (activityAt < from || activityAt >= to) continue;
            csvRows.push([
              ...prefix.map((value, index) =>
                index === 1 ? entry.kind : value,
              ),
              entry.id,
              entry.amountIdr,
              entry.paidAt,
              entry.reference,
              entry.reason,
              entry.createdBy,
              entry.createdAt,
            ]);
          }
        }
        return {
          filename: `kol-reconciliation-${input.month}.csv`,
          csv: kolCsv(csvRows),
        };
      },
      { isolationLevel: "repeatable read" },
    );
  }

  async function listKolCommissions(input: ListKolCommissionsInput) {
    const cursor = input.cursor
      ? decodeKolCommissionCursor(input.cursor)
      : undefined;
    const rows = await db
      .select({
        id: kolCommissionDecision.id,
        referredUserId: kolCommissionDecision.referredUserId,
        referredUserName: user.name,
        referredUserEmail: user.email,
        campaignName: referralCampaign.name,
        campaignType: referralCampaign.campaignType,
        partnerName: referralCampaign.partnerName,
        bankName: referralCampaign.bankName,
        bankAccountNumber: referralCampaign.bankAccountNumber,
        bankAccountHolderName: referralCampaign.bankAccountHolderName,
        notes: referralCampaign.notes,
        code: referralCode.code,
        paymentId: paymentRecord.id,
        paymentReference: paymentRecord.providerReference,
        paymentStatus: paymentRecord.status,
        paymentStatusSnapshot: kolCommissionDecision.paymentStatusSnapshot,
        refundReconciliationState:
          kolCommissionDecision.refundReconciliationState,
        providerRefundAmountIdr:
          kolCommissionDecision.providerRefundAmountIdrSnapshot,
        providerSuccessAt: kolCommissionDecision.providerSuccessAt,
        providerSuccessTimeState:
          kolCommissionDecision.providerSuccessTimeState,
        purchaseAmountIdr: kolCommissionDecision.purchaseAmountIdrSnapshot,
        flatAmountIdr: kolCommissionDecision.flatAmountIdrSnapshot,
        percentBps: kolCommissionDecision.percentBpsSnapshot,
        commissionAmountIdr: kolCommissionDecision.commissionAmountIdr,
        createdAt: kolCommissionDecision.createdAt,
        cursorCreatedAt: sql<string>`to_char(
          ${kolCommissionDecision.createdAt} AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
        )`,
        cursorId: kolCommissionDecision.id,
        updatedAt: kolCommissionDecision.updatedAt,
      })
      .from(kolCommissionDecision)
      .innerJoin(user, eq(user.id, kolCommissionDecision.referredUserId))
      .innerJoin(
        referralChoice,
        eq(referralChoice.id, kolCommissionDecision.choiceId),
      )
      .innerJoin(
        referralCampaign,
        eq(referralCampaign.id, referralChoice.campaignId),
      )
      .innerJoin(
        paymentRecord,
        eq(paymentRecord.id, kolCommissionDecision.paymentId),
      )
      .innerJoin(referralCode, eq(referralCode.id, referralChoice.codeId))
      .where(
        cursor
          ? or(
              sql`${kolCommissionDecision.createdAt} < ${cursor.createdAt}::timestamptz`,
              and(
                sql`${kolCommissionDecision.createdAt} = ${cursor.createdAt}::timestamptz`,
                lt(kolCommissionDecision.id, cursor.id),
              ),
            )
          : undefined,
      )
      .orderBy(
        desc(kolCommissionDecision.createdAt),
        desc(kolCommissionDecision.id),
      )
      .limit(input.limit + 1);
    const hasNext = rows.length > input.limit;
    const items = rows.slice(0, input.limit);
    const last = items.at(-1);
    const nextCursor =
      hasNext && last
        ? encodeKolCommissionCursor(last.cursorCreatedAt, last.cursorId)
        : null;
    return {
      items: items.map(
        ({ cursorCreatedAt: _cursorCreatedAt, cursorId: _cursorId, ...item }) =>
          item,
      ),
      nextCursor,
    };
  }

  async function recordEligibleFirstCompletion(
    conn: DbOrTx,
    input: EligibleReferralCompletion,
  ) {
    if (input.chargedMarks <= 0) return null;
    const [choice] = await conn
      .select()
      .from(referralChoice)
      .where(eq(referralChoice.userId, input.studentId))
      .for("update");
    if (choice)
      await enqueueOfficeEvent(
        conn,
        "referral.converted",
        { id: choice.id },
        `referral-converted-${choice.id}`,
      );
    if (!choice || choice.kind !== "friend" || !choice.referrerUserId) {
      return null;
    }

    const [existing] = await conn
      .select()
      .from(friendRewardDecision)
      .where(eq(friendRewardDecision.referredUserId, input.studentId))
      .limit(1);
    if (existing) return existing;

    // Share locks coordinate reward eligibility with ordinary user role updates.
    const participants = await conn
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(inArray(user.id, [input.studentId, choice.referrerUserId]))
      .orderBy(asc(user.id))
      .for("share");
    if (
      participants.length !== 2 ||
      participants.some((row) => row.role !== "student")
    ) {
      return null;
    }

    const semester = getReferralSemester(input.completedAt);
    const config = await settingsAt(conn, input.completedAt);
    await conn
      .insert(referralSemesterUsage)
      .values({
        referrerUserId: choice.referrerUserId,
        semesterKey: semester.key,
        creditedMarks: 0,
      })
      .onConflictDoNothing();
    const [usage] = await conn
      .select()
      .from(referralSemesterUsage)
      .where(
        and(
          eq(referralSemesterUsage.referrerUserId, choice.referrerUserId),
          eq(referralSemesterUsage.semesterKey, semester.key),
        ),
      )
      .for("update");
    if (!usage) throw new Error("Referral semester usage was not locked.");

    const rewardSnapshot = choice.friendRewardMarksSnapshot ?? 0;
    const creditedMarks = calculateFriendReward({
      rewardMarks: rewardSnapshot,
      capMarks: config.semesterCapMarks,
      alreadyCreditedMarks: usage.creditedMarks,
    });
    const [decision] = await conn
      .insert(friendRewardDecision)
      .values({
        referredUserId: input.studentId,
        choiceId: choice.id,
        referrerUserId: choice.referrerUserId,
        completionType: input.completionType,
        completionId: input.completionId,
        completedAt: input.completedAt,
        semesterKey: semester.key,
        rewardMarksSnapshot: rewardSnapshot,
        semesterCapMarks: config.semesterCapMarks,
        creditedMarks,
      })
      .returning();
    if (!decision) throw new Error("Friend reward decision was not saved.");

    if (creditedMarks > 0) {
      await conn
        .update(referralSemesterUsage)
        .set({ creditedMarks: usage.creditedMarks + creditedMarks })
        .where(eq(referralSemesterUsage.id, usage.id));
      const referrerWallet = await wallet.getOrCreate(
        choice.referrerUserId,
        conn,
      );
      const eventKey = `referral.friend.${input.studentId}`;
      await wallet.credit(conn, {
        walletId: referrerWallet.id,
        amount: creditedMarks,
        eventKey,
        sourceReference: decision.id,
        actorType: "system",
        reason: "Friend referral completion reward",
      });
      const [ledger] = await conn
        .select({ id: ledgerEntry.id })
        .from(ledgerEntry)
        .where(
          and(
            eq(ledgerEntry.walletId, referrerWallet.id),
            eq(ledgerEntry.eventKey, eventKey),
            eq(ledgerEntry.sourceReference, decision.id),
          ),
        )
        .limit(1);
      if (ledger) {
        await conn
          .update(friendRewardDecision)
          .set({ ledgerEntryId: ledger.id })
          .where(eq(friendRewardDecision.id, decision.id));
        decision.ledgerEntryId = ledger.id;
      }
    }
    return decision;
  }

  return {
    applyEmailSignupChoice,
    listUsage: createReferralUsageReader(deps.db),
    saveGoogleChoice,
    getMine,
    getSettings,
    updateSettings,
    createKolCampaign,
    retireKolCampaign,
    retireKolCampaignByCode,
    extendKolCampaign,
    listKolCampaigns,
    setKolCampaignPaused,
    recordSuccessfulKolTopUp,
    listKolCommissions,
    exportKolMonthly,
    getKolSettlement,
    recordKolTransfer,
    adjustKolCommission,
    recordEligibleFirstCompletion,
  };
}

export type ReferralService = ReturnType<typeof createReferralService>;
