import { describe, expect, test } from "bun:test";
import { createAuthRepo } from "../../modules/auth/auth.repo";

function selectRows(rows: unknown[]) {
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => rows,
    for: async () => rows,
  };
  return chain;
}

function queuedSelect(queue: unknown[][]) {
  return () => selectRows(queue.shift() ?? []);
}

describe("auth repo account deletion helpers", () => {
  test("detects a credential account", async () => {
    const repo = createAuthRepo();
    const conn = {
      select: queuedSelect([
        [{ role: "student", email: "student@cogito.test" }],
        [{ id: "account-1" }],
      ]),
    } as any;

    await expect(repo.getUserDeletionState(conn, "u1")).resolves.toEqual({
      role: "student",
      email: "student@cogito.test",
      hasPassword: true,
    });
  });

  test("reports no password for a Google-only account", async () => {
    const repo = createAuthRepo();
    const conn = {
      select: queuedSelect([
        [{ role: "student", email: "student@cogito.test" }],
        [],
      ]),
    } as any;

    await expect(repo.getUserDeletionState(conn, "u1")).resolves.toEqual({
      role: "student",
      email: "student@cogito.test",
      hasPassword: false,
    });
  });

  test("returns null when the user row is missing", async () => {
    const repo = createAuthRepo();
    const conn = { select: queuedSelect([[]]) } as any;

    await expect(repo.getUserDeletionState(conn, "u1")).resolves.toBeNull();
  });

  test("returns every blocker present", async () => {
    const repo = createAuthRepo();
    const conn = {
      execute: async () => ({
        rows: [
          {
            bookings: true,
            payments: true,
            marks: true,
            walletBalance: true,
            classEnrollments: true,
            referralChoice: true,
            outboundReferrals: true,
            referralRewards: true,
            referralUsage: true,
            grantedKnowledgeBankAccess: true,
          },
        ],
      }),
    } as any;

    await expect(repo.findAccountDeletionBlockers(conn, "u1")).resolves.toEqual(
      [
        "bookings",
        "payments",
        "marks",
        "class_enrollments",
        "referral_choice",
        "outbound_referrals",
        "referral_rewards",
        "referral_usage",
        "granted_knowledge_bank_access",
      ],
    );
  });

  test("accepts an array-shaped driver result and returns no blockers", async () => {
    const repo = createAuthRepo();
    const conn = {
      execute: async () => [
        {
          bookings: false,
          payments: false,
          marks: false,
          walletBalance: false,
          classEnrollments: false,
          referralChoice: false,
          outboundReferrals: false,
          referralRewards: false,
          referralUsage: false,
          grantedKnowledgeBankAccess: false,
        },
      ],
    } as any;

    await expect(repo.findAccountDeletionBlockers(conn, "u1")).resolves.toEqual(
      [],
    );
  });

  test("locks a user row and returns null when it is gone", async () => {
    const repo = createAuthRepo();
    const lockedConn = {
      select: () => selectRows([{ id: "u1", role: "student" }]),
    } as any;
    const missingConn = { select: () => selectRows([]) } as any;

    await expect(repo.lockUserForDeletion(lockedConn, "u1")).resolves.toEqual({
      id: "u1",
      role: "student",
    });
    await expect(
      repo.lockUserForDeletion(missingConn, "u1"),
    ).resolves.toBeNull();
  });

  test("deletes owned referral codes and the user row", async () => {
    const repo = createAuthRepo();
    const deleted: string[] = [];
    const conn = {
      delete: () => ({
        where: async () => {
          deleted.push("where");
        },
      }),
    } as any;

    await repo.deleteOwnedReferralCodes(conn, "u1");
    await repo.deleteUser(conn, "u1");
    expect(deleted).toHaveLength(2);
  });
});
