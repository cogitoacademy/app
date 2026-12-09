import {
  academyClass,
  academyClassEnrollment,
  academyClassEnrollmentAllocation,
  academyClassSession,
  user,
} from "@cogito-app/db/schema";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { DbType } from "../../lib/db";
import { ClassEnrollmentNotFoundError } from "./class-enrollment.errors";
import {
  adminClassEnrollmentSummariesOutput,
  adminClassEnrollmentsOutput,
} from "./class-enrollment.types";

const COUNTED_ENROLLMENT_STATES = ["checkout_pending", "active"] as const;

const ENROLLMENT_STATE_ORDER = [
  "active",
  "checkout_pending",
  "expired",
  "cancelled",
] as const;

function isCountedEnrollmentState(state: string) {
  return (COUNTED_ENROLLMENT_STATES as readonly string[]).includes(state);
}

function isHeldAllocation(state: string) {
  return state !== "released";
}

/**
 * Admin-only read model for class registrations. It only counts held seats
 * (funded, unfunded, and checkout reservations) and keeps expired or cancelled
 * enrollments visible so support can explain a student's history.
 */
export function createAdminClassRoster(deps: { db: DbType }) {
  async function getEnrollments(classId: string) {
    const [classRecord] = await deps.db
      .select({ id: academyClass.id, kind: academyClass.kind })
      .from(academyClass)
      .where(eq(academyClass.id, classId))
      .limit(1);
    if (!classRecord) throw new ClassEnrollmentNotFoundError();

    const [sessions, enrollmentRows, allocationRows] = await Promise.all([
      deps.db
        .select({
          id: academyClassSession.id,
          sequenceNumber: academyClassSession.sequenceNumber,
          titleEn: academyClassSession.titleEn,
          startAt: academyClassSession.startAt,
          capacity: academyClassSession.capacity,
        })
        .from(academyClassSession)
        .where(eq(academyClassSession.classId, classId))
        .orderBy(asc(academyClassSession.sequenceNumber)),
      deps.db
        .select({
          id: academyClassEnrollment.id,
          studentId: academyClassEnrollment.studentId,
          studentName: user.name,
          studentEmail: user.email,
          plan: academyClassEnrollment.plan,
          state: academyClassEnrollment.state,
          sessionCount: academyClassEnrollment.sessionCount,
          totalMarks: academyClassEnrollment.totalMarks,
          createdAt: academyClassEnrollment.createdAt,
          checkoutExpiresAt: academyClassEnrollment.checkoutExpiresAt,
        })
        .from(academyClassEnrollment)
        .innerJoin(user, eq(user.id, academyClassEnrollment.studentId))
        .where(eq(academyClassEnrollment.classId, classId))
        .orderBy(desc(academyClassEnrollment.createdAt)),
      deps.db
        .select({
          enrollmentId: academyClassEnrollmentAllocation.enrollmentId,
          sessionId: academyClassEnrollmentAllocation.sessionId,
          state: academyClassEnrollmentAllocation.state,
          fundedMarks: academyClassEnrollmentAllocation.fundedMarks,
          spentMarks: academyClassEnrollmentAllocation.spentMarks,
        })
        .from(academyClassEnrollmentAllocation)
        .where(eq(academyClassEnrollmentAllocation.classId, classId)),
    ]);

    const enrollmentStateById = new Map(
      enrollmentRows.map((enrollment) => [enrollment.id, enrollment.state]),
    );
    const countedAllocations = allocationRows.filter(
      (allocation) =>
        isHeldAllocation(allocation.state) &&
        isCountedEnrollmentState(
          enrollmentStateById.get(allocation.enrollmentId) ?? "",
        ),
    );
    const bookedSeatsBySession = new Map<string, number>();
    const fundedSeatsBySession = new Map<string, number>();
    for (const allocation of countedAllocations) {
      bookedSeatsBySession.set(
        allocation.sessionId,
        (bookedSeatsBySession.get(allocation.sessionId) ?? 0) + 1,
      );
      if (allocation.fundedMarks > 0) {
        fundedSeatsBySession.set(
          allocation.sessionId,
          (fundedSeatsBySession.get(allocation.sessionId) ?? 0) + 1,
        );
      }
    }

    const activeStudentIds = new Set<string>();
    const pendingStudentIds = new Set<string>();
    for (const enrollment of enrollmentRows) {
      if (enrollment.state === "active") {
        activeStudentIds.add(enrollment.studentId);
      } else if (enrollment.state === "checkout_pending") {
        pendingStudentIds.add(enrollment.studentId);
      }
    }

    const allocationsByEnrollment = new Map<string, typeof allocationRows>();
    for (const allocation of allocationRows) {
      if (!isHeldAllocation(allocation.state)) continue;
      const rows = allocationsByEnrollment.get(allocation.enrollmentId);
      if (rows) rows.push(allocation);
      else allocationsByEnrollment.set(allocation.enrollmentId, [allocation]);
    }

    const enrollments = enrollmentRows
      .toSorted((left, right) => {
        const stateOrder =
          ENROLLMENT_STATE_ORDER.indexOf(
            left.state as (typeof ENROLLMENT_STATE_ORDER)[number],
          ) -
          ENROLLMENT_STATE_ORDER.indexOf(
            right.state as (typeof ENROLLMENT_STATE_ORDER)[number],
          );
        return stateOrder !== 0
          ? stateOrder
          : right.createdAt.getTime() - left.createdAt.getTime();
      })
      .map((enrollment) => {
        const held = allocationsByEnrollment.get(enrollment.id) ?? [];
        return {
          id: enrollment.id,
          studentId: enrollment.studentId,
          studentName: enrollment.studentName,
          studentEmail: enrollment.studentEmail,
          plan: enrollment.plan as "full" | "half" | "single" | "masterclass",
          state: enrollment.state as
            | "checkout_pending"
            | "active"
            | "expired"
            | "cancelled",
          sessionCount: enrollment.sessionCount,
          totalMarks: enrollment.totalMarks,
          createdAt: enrollment.createdAt,
          checkoutExpiresAt: enrollment.checkoutExpiresAt,
          fundedMarks: held.reduce((sum, row) => sum + row.fundedMarks, 0),
          spentMarks: held.reduce((sum, row) => sum + row.spentMarks, 0),
          sessionIds: held.map((row) => row.sessionId),
        };
      });

    return adminClassEnrollmentsOutput.parse({
      classId: classRecord.id,
      kind: classRecord.kind,
      capacity: sessions.reduce((sum, session) => sum + session.capacity, 0),
      seatsBooked: countedAllocations.length,
      activeStudents: activeStudentIds.size,
      pendingCheckouts: pendingStudentIds.size,
      sessions: sessions.map((session) => ({
        sessionId: session.id,
        sequenceNumber: session.sequenceNumber,
        titleEn: session.titleEn,
        startAt: session.startAt,
        capacity: session.capacity,
        bookedSeats: bookedSeatsBySession.get(session.id) ?? 0,
        fundedSeats: fundedSeatsBySession.get(session.id) ?? 0,
      })),
      enrollments,
    });
  }

  async function getSummaries() {
    const classes = await deps.db
      .select({ id: academyClass.id, kind: academyClass.kind })
      .from(academyClass);
    if (classes.length === 0) return [];

    const classIds = classes.map((item) => item.id);
    const [allocations, sessions, enrollments] = await Promise.all([
      deps.db
        .select({
          classId: academyClassEnrollmentAllocation.classId,
          state: academyClassEnrollmentAllocation.state,
          enrollmentState: academyClassEnrollment.state,
        })
        .from(academyClassEnrollmentAllocation)
        .innerJoin(
          academyClassEnrollment,
          eq(
            academyClassEnrollment.id,
            academyClassEnrollmentAllocation.enrollmentId,
          ),
        )
        .where(
          and(
            inArray(academyClassEnrollmentAllocation.classId, classIds),
            inArray(academyClassEnrollment.state, [
              ...COUNTED_ENROLLMENT_STATES,
            ]),
          ),
        ),
      deps.db
        .select({
          classId: academyClassSession.classId,
          capacity: academyClassSession.capacity,
        })
        .from(academyClassSession)
        .where(inArray(academyClassSession.classId, classIds)),
      deps.db
        .select({
          classId: academyClassEnrollment.classId,
          studentId: academyClassEnrollment.studentId,
          state: academyClassEnrollment.state,
        })
        .from(academyClassEnrollment)
        .where(
          and(
            inArray(academyClassEnrollment.classId, classIds),
            inArray(academyClassEnrollment.state, [
              ...COUNTED_ENROLLMENT_STATES,
            ]),
          ),
        ),
    ]);

    const capacityByClass = new Map<string, number>();
    for (const session of sessions) {
      capacityByClass.set(
        session.classId,
        (capacityByClass.get(session.classId) ?? 0) + session.capacity,
      );
    }

    const perClass = new Map<
      string,
      {
        activeStudents: Set<string>;
        pendingStudents: Set<string>;
        seatsBooked: number;
      }
    >();
    const entryFor = (classId: string) => {
      const existing = perClass.get(classId);
      if (existing) return existing;
      const created = {
        activeStudents: new Set<string>(),
        pendingStudents: new Set<string>(),
        seatsBooked: 0,
      };
      perClass.set(classId, created);
      return created;
    };

    for (const enrollment of enrollments) {
      const entry = entryFor(enrollment.classId);
      if (enrollment.state === "active") {
        entry.activeStudents.add(enrollment.studentId);
      } else {
        entry.pendingStudents.add(enrollment.studentId);
      }
    }
    for (const allocation of allocations) {
      if (!isHeldAllocation(allocation.state)) continue;
      entryFor(allocation.classId).seatsBooked += 1;
    }

    return adminClassEnrollmentSummariesOutput.parse(
      classes.map((item) => {
        const entry = perClass.get(item.id);
        return {
          classId: item.id,
          kind: item.kind,
          capacity: capacityByClass.get(item.id) ?? 0,
          activeStudents: entry?.activeStudents.size ?? 0,
          pendingCheckouts: entry?.pendingStudents.size ?? 0,
          seatsBooked: entry?.seatsBooked ?? 0,
        };
      }),
    );
  }

  return { getEnrollments, getSummaries };
}

export type AdminClassRoster = ReturnType<typeof createAdminClassRoster>;
