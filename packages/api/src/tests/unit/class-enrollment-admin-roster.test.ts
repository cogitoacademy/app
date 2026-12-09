import { describe, expect, mock, test } from "bun:test";
import { createAdminClassRoster } from "../../modules/class-enrollment/class-enrollment.admin-roster";
import { ClassEnrollmentNotFoundError } from "../../modules/class-enrollment/class-enrollment.errors";

const at = (value: string) => new Date(value);

function chain(rows: unknown[]) {
  const value = {
    // eslint-disable-next-line unicorn/no-thenable -- Mimics Drizzle's awaited query chains.
    then: (
      resolve: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(rows).then(resolve, reject),
  } as Record<string, unknown> & PromiseLike<unknown>;
  for (const method of ["from", "where", "limit", "orderBy", "innerJoin"]) {
    value[method] = () => value;
  }
  return value;
}

function dbWith(...results: unknown[][]) {
  let index = 0;
  return {
    select: mock(() => chain(results[index++] ?? [])),
  } as never;
}

describe("admin class roster", () => {
  const classRow = {
    id: "11111111-1111-4111-8111-111111111111",
    kind: "cohort",
  };
  const sessions = [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      sequenceNumber: 1,
      titleEn: "Opening",
      startAt: at("2027-05-08T00:00:00Z"),
      capacity: 10,
    },
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      sequenceNumber: 2,
      titleEn: "Closing",
      startAt: at("2027-05-09T00:00:00Z"),
      capacity: 5,
    },
    {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      sequenceNumber: 3,
      titleEn: "Empty",
      startAt: at("2027-05-10T00:00:00Z"),
      capacity: 8,
    },
  ];
  const enrollments = [
    {
      id: "10000000-0000-4000-8000-000000000001",
      studentId: "student-1",
      studentName: "Active Student",
      studentEmail: "active@example.test",
      plan: "full",
      state: "active",
      sessionCount: 3,
      totalMarks: 60,
      createdAt: at("2027-05-01T00:00:00Z"),
      checkoutExpiresAt: null,
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      studentId: "student-5",
      studentName: "Older Active Student",
      studentEmail: "older@example.test",
      plan: "single",
      state: "active",
      sessionCount: 1,
      totalMarks: 20,
      createdAt: at("2027-04-01T00:00:00Z"),
      checkoutExpiresAt: null,
    },
    {
      id: "10000000-0000-4000-8000-000000000003",
      studentId: "student-2",
      studentName: "Pending Student",
      studentEmail: "pending@example.test",
      plan: "single",
      state: "checkout_pending",
      sessionCount: 1,
      totalMarks: 10,
      createdAt: at("2027-05-02T00:00:00Z"),
      checkoutExpiresAt: at("2027-05-02T00:15:00Z"),
    },
    {
      id: "10000000-0000-4000-8000-000000000004",
      studentId: "student-3",
      studentName: "Expired Student",
      studentEmail: "expired@example.test",
      plan: "masterclass",
      state: "expired",
      sessionCount: 1,
      totalMarks: 5,
      createdAt: at("2027-04-02T00:00:00Z"),
      checkoutExpiresAt: at("2027-04-02T00:15:00Z"),
    },
    {
      id: "10000000-0000-4000-8000-000000000005",
      studentId: "student-4",
      studentName: "Cancelled Student",
      studentEmail: "cancelled@example.test",
      plan: "half",
      state: "cancelled",
      sessionCount: 3,
      totalMarks: 60,
      createdAt: at("2027-04-03T00:00:00Z"),
      checkoutExpiresAt: null,
    },
  ];
  const allocations = [
    {
      enrollmentId: "10000000-0000-4000-8000-000000000001",
      sessionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      state: "funded",
      fundedMarks: 20,
      spentMarks: 0,
    },
    {
      enrollmentId: "10000000-0000-4000-8000-000000000001",
      sessionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      state: "unfunded_reserved",
      fundedMarks: 0,
      spentMarks: 0,
    },
    {
      enrollmentId: "10000000-0000-4000-8000-000000000003",
      sessionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      state: "checkout_reserved",
      fundedMarks: 0,
      spentMarks: 0,
    },
    {
      enrollmentId: "10000000-0000-4000-8000-000000000004",
      sessionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      state: "released",
      fundedMarks: 0,
      spentMarks: 0,
    },
    {
      enrollmentId: "10000000-0000-4000-8000-000000000005",
      sessionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      state: "funded",
      fundedMarks: 20,
      spentMarks: 0,
    },
    {
      enrollmentId: "10000000-0000-4000-8000-000000000005",
      sessionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      state: "released",
      fundedMarks: 20,
      spentMarks: 20,
    },
    {
      enrollmentId: "10000000-0000-4000-8000-000000000099",
      sessionId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      state: "funded",
      fundedMarks: 20,
      spentMarks: 0,
    },
  ];

  test("builds the roster, held seats, and per-session occupancy", async () => {
    const roster = createAdminClassRoster({
      db: dbWith([classRow], sessions, enrollments, allocations),
    });

    const result = await roster.getEnrollments(
      "11111111-1111-4111-8111-111111111111",
    );

    expect(result).toMatchObject({
      classId: "11111111-1111-4111-8111-111111111111",
      kind: "cohort",
      capacity: 23,
      seatsBooked: 3,
      activeStudents: 2,
      pendingCheckouts: 1,
    });
    expect(result.sessions).toEqual([
      {
        sessionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        sequenceNumber: 1,
        titleEn: "Opening",
        startAt: at("2027-05-08T00:00:00Z"),
        capacity: 10,
        bookedSeats: 2,
        fundedSeats: 1,
      },
      {
        sessionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        sequenceNumber: 2,
        titleEn: "Closing",
        startAt: at("2027-05-09T00:00:00Z"),
        capacity: 5,
        bookedSeats: 1,
        fundedSeats: 0,
      },
      {
        sessionId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        sequenceNumber: 3,
        titleEn: "Empty",
        startAt: at("2027-05-10T00:00:00Z"),
        capacity: 8,
        bookedSeats: 0,
        fundedSeats: 0,
      },
    ]);
    expect(result.enrollments.map((row) => row.id)).toEqual([
      "10000000-0000-4000-8000-000000000001",
      "10000000-0000-4000-8000-000000000002",
      "10000000-0000-4000-8000-000000000003",
      "10000000-0000-4000-8000-000000000004",
      "10000000-0000-4000-8000-000000000005",
    ]);
    expect(result.enrollments.map((row) => row.fundedMarks)).toEqual([
      20, 0, 0, 0, 20,
    ]);
    expect(result.enrollments.map((row) => row.spentMarks)).toEqual([
      0, 0, 0, 0, 0,
    ]);
    expect(result.enrollments.map((row) => row.sessionIds)).toEqual([
      [
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      ],
      [],
      ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
      [],
      ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],
    ]);
  });

  test("throws when the class does not exist", async () => {
    const roster = createAdminClassRoster({ db: dbWith([]) });
    await expect(roster.getEnrollments("missing")).rejects.toBeInstanceOf(
      ClassEnrollmentNotFoundError,
    );
  });

  test("summarizes every class and tolerates missing sessions", async () => {
    const roster = createAdminClassRoster({
      db: dbWith(
        [
          { id: "11111111-1111-4111-8111-111111111111", kind: "cohort" },
          { id: "22222222-2222-4222-8222-222222222222", kind: "masterclass" },
          { id: "33333333-3333-4333-8333-333333333333", kind: "cohort" },
        ],
        [
          {
            classId: "11111111-1111-4111-8111-111111111111",
            state: "funded",
            enrollmentState: "active",
          },
          {
            classId: "11111111-1111-4111-8111-111111111111",
            state: "unfunded_reserved",
            enrollmentState: "active",
          },
          {
            classId: "11111111-1111-4111-8111-111111111111",
            state: "checkout_reserved",
            enrollmentState: "checkout_pending",
          },
          {
            classId: "11111111-1111-4111-8111-111111111111",
            state: "released",
            enrollmentState: "active",
          },
          {
            classId: "22222222-2222-4222-8222-222222222222",
            state: "funded",
            enrollmentState: "active",
          },
        ],
        [
          { classId: "11111111-1111-4111-8111-111111111111", capacity: 10 },
          { classId: "11111111-1111-4111-8111-111111111111", capacity: 5 },
          { classId: "22222222-2222-4222-8222-222222222222", capacity: 8 },
        ],
        [
          {
            classId: "11111111-1111-4111-8111-111111111111",
            studentId: "student-1",
            state: "active",
          },
          {
            classId: "11111111-1111-4111-8111-111111111111",
            studentId: "student-1",
            state: "active",
          },
          {
            classId: "11111111-1111-4111-8111-111111111111",
            studentId: "student-2",
            state: "checkout_pending",
          },
          {
            classId: "22222222-2222-4222-8222-222222222222",
            studentId: "student-3",
            state: "active",
          },
        ],
      ),
    });

    await expect(roster.getSummaries()).resolves.toEqual([
      {
        classId: "11111111-1111-4111-8111-111111111111",
        kind: "cohort",
        capacity: 15,
        activeStudents: 1,
        pendingCheckouts: 1,
        seatsBooked: 3,
      },
      {
        classId: "22222222-2222-4222-8222-222222222222",
        kind: "masterclass",
        capacity: 8,
        activeStudents: 1,
        pendingCheckouts: 0,
        seatsBooked: 1,
      },
      {
        classId: "33333333-3333-4333-8333-333333333333",
        kind: "cohort",
        capacity: 0,
        activeStudents: 0,
        pendingCheckouts: 0,
        seatsBooked: 0,
      },
    ]);
  });

  test("returns no summaries when no classes exist", async () => {
    const roster = createAdminClassRoster({ db: dbWith([]) });
    await expect(roster.getSummaries()).resolves.toEqual([]);
  });
});
