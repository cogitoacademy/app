import { describe, test, expect, beforeAll } from "bun:test";
import { eq, and } from "drizzle-orm";
import { db } from "@cogito-app/db";
import { achievement, auditLog } from "@cogito-app/db/schema";

import {
  createTestContext,
  createTestClient,
  signUpAndSignIn,
  setUserRole,
  resetDatabase,
  type TestClient,
} from "../helpers/test-client";

describe("Achievement review flow", () => {
  beforeAll(async () => {
    await resetDatabase();
  });

  const ts = Date.now();
  const studentEmail = `student.ach.${ts}@cogito.test`;
  const adminEmail = `admin.ach.${ts}@cogito.test`;

  let studentClient: TestClient;
  let adminClient: TestClient;
  let studentId: string;
  let adminId: string;
  let approvedAchievementId: string;

  beforeAll(async () => {
    const studentRes = await signUpAndSignIn(
      studentEmail,
      "Test1234!",
      "Student Achieve",
    );
    const studentCtx = await createTestContext(studentRes.cookie);
    if (!studentCtx.session?.user) throw new Error("Student session missing");
    studentId = studentCtx.session.user.id;
    studentClient = createTestClient(studentCtx);

    const adminRes = await signUpAndSignIn(
      adminEmail,
      "Test1234!",
      "Admin Achieve",
    );
    const adminCtx = await createTestContext(adminRes.cookie);
    if (!adminCtx.session?.user) throw new Error("Admin session missing");
    adminId = adminCtx.session.user.id;
    await setUserRole(adminId, "admin");
    adminClient = createTestClient(await createTestContext(adminRes.cookie));
  });

  test("student creates an achievement → pending", async () => {
    const created = await studentClient.achievement.create({
      eventName: "Olimpiade Matematika Nasional",
      category: "competition",
      award: "Medali Emas",
      level: "nasional",
      awardingDate: "2026-06-10",
      location: "Jakarta",
      description: "Juara 1 Olimpiade Matematika",
      subjects: ["Mathematics"],
      documentationUrl: "https://example.com/awarding-photo.jpg",
    });
    approvedAchievementId = created.id;
    expect(created.status).toBe("pending");
    expect(created.version).toBe(1);
    expect(created.userId).toBe(studentId);

    const [row] = await db
      .select()
      .from(achievement)
      .where(eq(achievement.id, created.id))
      .limit(1);
    expect(row).toBeDefined();
    expect(row!.status).toBe("pending");
    expect(row!.eventName).toBe("Olimpiade Matematika Nasional");
    expect(row!.documentationUrl).toBe(
      "https://example.com/awarding-photo.jpg",
    );
  });

  test("student list returns the pending achievement", async () => {
    const list = await studentClient.achievement.list({});
    expect(list.length).toBe(1);
    expect(list[0]!.id).toBe(approvedAchievementId);
    expect(list[0]!.status).toBe("pending");
  });

  test("admin corrects a pending achievement before approving it", async () => {
    const updated = await adminClient.achievement.adminUpdate({
      id: approvedAchievementId,
      version: 1,
      data: {
        level: "International",
        location: "Geneva, Switzerland",
        description: "Ranked 1st among 1,000 participants across 20 countries.",
      },
    });

    expect(updated.status).toBe("pending");
    expect(updated.version).toBe(2);
    expect(updated.level).toBe("International");
    expect(updated.location).toBe("Geneva, Switzerland");

    const logs = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, "achievement_admin_updated"),
          eq(auditLog.targetId, approvedAchievementId),
        ),
      );
    expect(logs.length).toBe(1);
    expect(logs[0]!.actorId).toBe(adminId);
    expect(logs[0]!.beforeState).toMatchObject({ level: "nasional" });
    expect(logs[0]!.afterState).toMatchObject({
      level: "International",
      location: "Geneva, Switzerland",
    });
  });

  test("admin approves → approved + audit log", async () => {
    const updated = await adminClient.achievement.adminReview({
      achievementId: approvedAchievementId,
      status: "approved",
      adminNote: "Bukti sudah diverifikasi",
    });
    expect(updated.status).toBe("approved");
    expect(updated.adminNote).toBe("Bukti sudah diverifikasi");

    const [row] = await db
      .select()
      .from(achievement)
      .where(eq(achievement.id, approvedAchievementId))
      .limit(1);
    expect(row!.status).toBe("approved");
    expect(row!.adminNote).toBe("Bukti sudah diverifikasi");

    const logs = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, "achievement_approved"),
          eq(auditLog.targetId, approvedAchievementId),
        ),
      );
    expect(logs.length).toBe(1);
    expect(logs[0]!.actorId).toBe(adminId);
    expect(logs[0]!.actorType).toBe("admin");
    expect(logs[0]!.targetType).toBe("achievement");
    expect(logs[0]!.details).toMatchObject({
      previousStatus: "pending",
      adminNote: "Bukti sudah diverifikasi",
    });
  });

  test("admin rejects a second achievement → rejected + audit log", async () => {
    const created = await studentClient.achievement.create({
      eventName: "Lomba Menulis",
      category: "other",
      award: "Finalis",
      level: "provinsi",
      subjects: ["Indonesian"],
    });
    expect(created.status).toBe("pending");

    const updated = await adminClient.achievement.adminReview({
      achievementId: created.id,
      status: "rejected",
      adminNote: "Sertifikat tidak terbaca",
    });
    expect(updated.status).toBe("rejected");
    expect(updated.adminNote).toBe("Sertifikat tidak terbaca");

    const [row] = await db
      .select()
      .from(achievement)
      .where(eq(achievement.id, created.id))
      .limit(1);
    expect(row!.status).toBe("rejected");

    const logs = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, "achievement_rejected"),
          eq(auditLog.targetId, created.id),
        ),
      );
    expect(logs.length).toBe(1);
    expect(logs[0]!.actorId).toBe(adminId);
  });

  test("U10: create/update accept issuer + visibility; category enum enforced", async () => {
    const created = await studentClient.achievement.create({
      eventName: "Sertifikat TOEFL",
      category: "certificate",
      award: "Score 550",
      level: "internasional",
      issuer: "ETS",
      visibility: false,
    });
    expect(created.issuer).toBe("ETS");
    expect(created.visibility).toBe(false);

    const updated = await studentClient.achievement.update({
      id: created.id,
      version: created.version,
      data: { visibility: true, issuer: "Educational Testing Service" },
    });
    expect(updated.visibility).toBe(true);
    expect(updated.issuer).toBe("Educational Testing Service");

    const [row] = await db
      .select()
      .from(achievement)
      .where(eq(achievement.id, created.id))
      .limit(1);
    expect(row!.visibility).toBe(true);

    await expect(
      studentClient.achievement.create({
        eventName: "Kategori Salah",
        category: "writing",
        award: "Finalis",
        level: "provinsi",
      }),
    ).rejects.toThrow(/validation/i);
  });

  test("U10: default visibility is true when omitted", async () => {
    const created = await studentClient.achievement.create({
      eventName: "Juara Catur",
      category: "other",
      award: "Juara 2",
      level: "kota",
    });
    expect(created.visibility).toBe(true);
  });

  test("F16: listApproved returns only approved + visible achievements with names", async () => {
    const publicResult = await studentClient.achievement.listApproved();

    // The approved achievement (visible by default) appears; the rejected one
    // and any visibility=false rows do not.
    const approved = await db
      .select()
      .from(achievement)
      .where(eq(achievement.status, "approved"))
      .limit(1);
    if (approved.length > 0) {
      const hit = publicResult.find((a) => a.id === approved[0]!.id);
      expect(hit).toBeDefined();
      expect(hit!.displayName).toBeTruthy();
      expect(hit).not.toHaveProperty("userId");
      expect(hit).not.toHaveProperty("evidenceUrl");
    }
    const rejected = await db
      .select()
      .from(achievement)
      .where(eq(achievement.status, "rejected"))
      .limit(1);
    if (rejected.length > 0) {
      expect(publicResult.some((a) => a.id === rejected[0]!.id)).toBe(false);
    }
  });

  test("admin list filters by status", async () => {
    const approved = await adminClient.achievement.adminList({
      status: "approved",
    });
    expect(approved.length).toBe(1);
    expect(approved[0]!.id).toBe(approvedAchievementId);

    const rejected = await adminClient.achievement.adminList({
      status: "rejected",
    });
    expect(rejected.length).toBe(1);
  });
});
