"use client";

import { Badge } from "@cogito-app/ui/components/selia/badge";
import { Heading } from "@cogito-app/ui/components/selia/heading";
import { Text } from "@cogito-app/ui/components/selia/text";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from "@cogito-app/ui/components/selia/table";
import { client } from "@/utils/orpc";

type ClassRoster = Awaited<
  ReturnType<typeof client.classes.getAdminClassEnrollments>
>;

const numberFormatter = new Intl.NumberFormat("en");

const PLAN_LABELS: Record<ClassRoster["enrollments"][number]["plan"], string> =
  {
    full: "Full",
    half: "Half",
    single: "Single",
    masterclass: "Masterclass",
  };

const STATUS: Record<
  ClassRoster["enrollments"][number]["state"],
  { label: string; variant: "success" | "warning" | "secondary" | "danger" }
> = {
  active: { label: "Active", variant: "success" },
  checkout_pending: { label: "Checkout pending", variant: "warning" },
  expired: { label: "Expired", variant: "secondary" },
  cancelled: { label: "Cancelled", variant: "danger" },
};

function formatEnrolledAt(value: Date) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

export function ClassRegistrationsPanel({ roster }: { roster: ClassRoster }) {
  const hasRegistrations = roster.enrollments.length > 0;
  return (
    <section
      aria-labelledby="class-registrations-heading"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Heading level={2} size="sm" id="class-registrations-heading">
          Registrations
        </Heading>
        <Text className="text-sm text-muted">
          {numberFormatter.format(roster.activeStudents)} active student
          {roster.activeStudents === 1 ? "" : "s"}
          {roster.pendingCheckouts > 0
            ? ` · ${numberFormatter.format(roster.pendingCheckouts)} checkout pending`
            : ""}
          {" · "}
          {roster.kind === "masterclass"
            ? `${numberFormatter.format(roster.seatsBooked)} / ${numberFormatter.format(roster.capacity)} seats booked`
            : `${numberFormatter.format(roster.seatsBooked)} seat bookings`}
        </Text>
      </div>

      {hasRegistrations ? (
        <TableContainer>
          <Table
            aria-label="Class registrations"
            className="min-w-[48rem] text-sm"
          >
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-48">Student</TableHead>
                <TableHead className="min-w-28">Plan</TableHead>
                <TableHead className="min-w-32">Status</TableHead>
                <TableHead className="min-w-24">Seats</TableHead>
                <TableHead className="min-w-32">Marks</TableHead>
                <TableHead className="min-w-40">Registered</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roster.enrollments.map((enrollment) => {
                const status = STATUS[enrollment.state];
                return (
                  <TableRow key={enrollment.id}>
                    <TableCell className="align-top">
                      <Text className="font-medium">
                        {enrollment.studentName}
                      </Text>
                      <Text className="text-sm text-muted">
                        {enrollment.studentEmail}
                      </Text>
                    </TableCell>
                    <TableCell className="align-top">
                      {PLAN_LABELS[enrollment.plan]}
                    </TableCell>
                    <TableCell className="align-top">
                      <Badge variant={status.variant} size="sm">
                        {status.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="align-top">
                      {numberFormatter.format(enrollment.sessionIds.length)}
                    </TableCell>
                    <TableCell className="align-top">
                      <Text className="text-sm">
                        {numberFormatter.format(enrollment.fundedMarks)} funded
                      </Text>
                      <Text className="text-sm text-muted">
                        {numberFormatter.format(enrollment.spentMarks)} used
                      </Text>
                    </TableCell>
                    <TableCell className="align-top">
                      <Text className="text-sm">
                        {formatEnrolledAt(enrollment.createdAt)}
                      </Text>
                      {enrollment.state === "checkout_pending" &&
                      enrollment.checkoutExpiresAt ? (
                        <Text className="text-sm text-muted">
                          Reserving until{" "}
                          {formatEnrolledAt(enrollment.checkoutExpiresAt)}
                        </Text>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <Text className="text-muted">
          No students have registered for this class yet. Checkout reservations
          and paid enrollments both appear here as soon as they are created.
        </Text>
      )}
    </section>
  );
}
