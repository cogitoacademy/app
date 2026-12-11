import { beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { auth } from "@cogito-app/auth";
import { db } from "@cogito-app/db";
import {
  academyClass,
  academyClassEnrollment,
  booking,
  ledgerEntry,
  paymentRecord,
  referralChoice,
  referralCode,
  subjectCategory,
  user,
  wallet,
} from "@cogito-app/db/schema";

import {
  createTestClient,
  createTestContext,
  resetDatabase,
  signUpAndSignIn,
} from "../helpers/test-client";

function newEmail(label: string) {
  return `${label}.${randomUUID()}@cogito.test`;
}

describe("self-service account deletion", () => {
  beforeAll(async () => {
    await resetDatabase();
  }, 30_000);

  test("deletes a clean student, clears sessions, and frees the email", async () => {
    const email = newEmail("delete-clean");
    const password = "Test1234!";
    const { cookie } = await signUpAndSignIn(email, password, "Clean Student");
    const context = await createTestContext(cookie);
    const client = createTestClient(context);
    const userId = context.session!.user.id;

    // A normal dashboard visit lazily creates a zero-balance wallet; it must
    // not count as financial history.
    await client.auth.me();
    // Email signup writes a "none" referral choice. It is not referral history
    // and must not block the re-registration flow.
    await db.insert(referralChoice).values({
      userId,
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
      settingsVersion: 1,
      decidedAt: new Date(),
    });
    await db.insert(referralCode).values({
      code: `DEL${userId.slice(0, 8).toUpperCase()}`,
      kind: "friend",
      referrerUserId: userId,
    });

    await expect(
      client.auth.deleteAccount({ confirmEmail: email }),
    ).resolves.toEqual({ deleted: true });

    expect(
      await db.query.user.findFirst({ where: eq(user.id, userId) }),
    ).toBeUndefined();
    expect(
      await db.query.referralCode.findFirst({
        where: eq(referralCode.referrerUserId, userId),
      }),
    ).toBeUndefined();

    // The server-side session no longer resolves.
    const staleSession = await auth.api.getSession({
      headers: new Headers({ cookie }),
    });
    expect(staleSession).toBeNull();

    // The email is reusable for a new account.
    const again = await signUpAndSignIn(
      email,
      password,
      "Re-registered Student",
    );
    expect(again.cookie).not.toBe("");
    const recreated = await db.query.user.findFirst({
      where: eq(user.email, email),
    });
    expect(recreated?.id).toBeDefined();
    expect(recreated?.id).not.toBe(userId);
  });

  test("rejects a mismatched confirmation email", async () => {
    const email = newEmail("delete-wrong-email");
    const { cookie } = await signUpAndSignIn(email, "Test1234!", "Wrong Email");
    const client = createTestClient(await createTestContext(cookie));

    await expect(
      client.auth.deleteAccount({
        confirmEmail: "someone-else@cogito.test",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    expect(
      await db.query.user.findFirst({ where: eq(user.email, email) }),
    ).toBeDefined();
  });

  test("blocks an account that already saved a friend referral", async () => {
    const referrerEmail = newEmail("delete-referrer");
    await signUpAndSignIn(referrerEmail, "Test1234!", "Referrer");
    const referrer = await db.query.user.findFirst({
      where: eq(user.email, referrerEmail),
    });
    const [code] = await db
      .insert(referralCode)
      .values({
        code: `FRI${randomUUID().slice(0, 8).toUpperCase()}`,
        kind: "friend",
        referrerUserId: referrer!.id,
      })
      .returning();

    const email = newEmail("delete-friend-referral");
    const { cookie } = await signUpAndSignIn(
      email,
      "Test1234!",
      "Referred Student",
    );
    const context = await createTestContext(cookie);
    const client = createTestClient(context);
    const userId = context.session!.user.id;
    await db.insert(referralChoice).values({
      userId,
      kind: "friend",
      codeId: code!.id,
      codeSnapshot: code!.code,
      referrerUserId: referrer!.id,
      campaignId: null,
      welcomeMarksSnapshot: 0,
      friendRewardMarksSnapshot: 0,
      kolFlatAmountIdrSnapshot: null,
      kolPercentBpsSnapshot: null,
      kolAttributionExpiresAt: null,
      settingsVersion: 1,
      decidedAt: new Date(),
    });

    await expect(
      client.auth.deleteAccount({
        confirmEmail: email,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    expect(
      await db.query.user.findFirst({ where: eq(user.id, userId) }),
    ).toBeDefined();
  });

  test("blocks an account with Marks history", async () => {
    const email = newEmail("delete-marks");
    const { cookie } = await signUpAndSignIn(email, "Test1234!", "Has Marks");
    const context = await createTestContext(cookie);
    const client = createTestClient(context);
    const userId = context.session!.user.id;

    const [studentWallet] = await db
      .insert(wallet)
      .values({ userId })
      .returning();
    await db.insert(ledgerEntry).values({
      walletId: studentWallet!.id,
      eventKey: `test-account-deletion-${userId}`,
      entryType: "credit",
      actorType: "system",
      amount: 10,
      beforeBalance: 0,
      afterBalance: 10,
      reason: "Account deletion blocker fixture",
    });

    await expect(
      client.auth.deleteAccount({
        confirmEmail: email,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    expect(
      await db.query.user.findFirst({ where: eq(user.email, email) }),
    ).toBeDefined();
  });

  test("blocks an account with a booking", async () => {
    const tutorEmail = newEmail("delete-booking-tutor");
    await signUpAndSignIn(tutorEmail, "Test1234!", "Booking Tutor");
    const tutor = await db.query.user.findFirst({
      where: eq(user.email, tutorEmail),
    });

    const email = newEmail("delete-booking");
    const { cookie } = await signUpAndSignIn(email, "Test1234!", "Has Booking");
    const context = await createTestContext(cookie);
    const client = createTestClient(context);
    const userId = context.session!.user.id;
    const scheduledStartAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const scheduledEndAt = new Date(
      scheduledStartAt.getTime() + 60 * 60 * 1000,
    );

    await db.insert(booking).values({
      type: "solo",
      modality: "online",
      tutorId: tutor!.id,
      proposerId: userId,
      targetGroupSize: 1,
      scheduledStartAt,
      scheduledEndAt,
      originalMarks: 1,
    });

    await expect(
      client.auth.deleteAccount({
        confirmEmail: email,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    expect(
      await db.query.user.findFirst({ where: eq(user.id, userId) }),
    ).toBeDefined();
  });

  test("blocks an account with a payment record", async () => {
    const email = newEmail("delete-payment");
    const { cookie } = await signUpAndSignIn(email, "Test1234!", "Has Payment");
    const context = await createTestContext(cookie);
    const client = createTestClient(context);
    const userId = context.session!.user.id;

    const [studentWallet] = await db
      .insert(wallet)
      .values({ userId })
      .returning();
    await db.insert(paymentRecord).values({
      userId,
      walletId: studentWallet!.id,
      provider: "stub",
      providerReference: `test-account-deletion-payment-${userId}`,
      amountIdr: 1_000,
      marks: 1,
    });

    await expect(
      client.auth.deleteAccount({
        confirmEmail: email,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    expect(
      await db.query.user.findFirst({ where: eq(user.id, userId) }),
    ).toBeDefined();
  });

  test("blocks an account with an academy class enrollment", async () => {
    const enrollmentEmail = newEmail("delete-enrollment");
    const { cookie } = await signUpAndSignIn(
      enrollmentEmail,
      "Test1234!",
      "Has Enrollment",
    );
    const context = await createTestContext(cookie);
    const client = createTestClient(context);
    const userId = context.session!.user.id;

    const [subject] = await db
      .select({ id: subjectCategory.id })
      .from(subjectCategory)
      .limit(1);
    if (!subject) throw new Error("Test taxonomy is missing");

    const [academyClassRow] = await db
      .insert(academyClass)
      .values({
        kind: "masterclass",
        competitionId: subject.id,
        titleEn: "Account deletion blocker",
        descriptionEn: "Account deletion blocker fixture",
        masterclassRateMarks: 1,
        tutorFeeIdr: 1,
      })
      .returning();
    await db.insert(academyClassEnrollment).values({
      classId: academyClassRow!.id,
      studentId: userId,
      requestKey: `test-account-deletion-enrollment-${userId}`,
      plan: "masterclass",
      sessionCount: 1,
      firstRateMarks: 1,
      secondRateMarks: null,
      firstInstallmentMarks: 1,
      secondInstallmentMarks: 0,
      totalMarks: 1,
    });

    await expect(
      client.auth.deleteAccount({
        confirmEmail: enrollmentEmail,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    expect(
      await db.query.user.findFirst({ where: eq(user.id, userId) }),
    ).toBeDefined();
  });
});
