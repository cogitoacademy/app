"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  IconCalendar,
  IconCopy,
  IconMail,
  IconPhone,
  IconSchool,
  IconSearch,
  IconUser,
  IconUsers,
} from "@tabler/icons-react";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@cogito-app/ui/components/selia/avatar";
import { Button } from "@cogito-app/ui/components/selia/button";
import {
  Card,
  CardBody,
  CardHeader,
  CardTitle,
} from "@cogito-app/ui/components/selia/card";
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerDescription,
  DrawerHeader,
  DrawerPopup,
  DrawerTitle,
} from "@cogito-app/ui/components/selia/drawer";
import { Field, FieldLabel } from "@cogito-app/ui/components/selia/field";
import { Heading } from "@cogito-app/ui/components/selia/heading";
import { Input } from "@cogito-app/ui/components/selia/input";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from "@cogito-app/ui/components/selia/table";
import { Text } from "@cogito-app/ui/components/selia/text";
import { toastManager } from "@cogito-app/ui/components/selia/toast";
import { cn } from "@cogito-app/ui/lib/utils";

import { EmptyState } from "@/components/empty-state";
import Loader from "@/components/loader";
import { TablePagination } from "@/components/table-pagination";
import { getUserFacingError } from "@/lib/error-message";
import { client, orpc } from "@/utils/orpc";

const STUDENTS_PAGE_SIZE = 10;

type AdminStudent = Awaited<
  ReturnType<typeof client.admin.listUsers>
>["users"][number];

export function AdminStudentsPage() {
  const [search, setSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [page, setPage] = useState(0);
  const [selectedStudent, setSelectedStudent] = useState<AdminStudent | null>(
    null,
  );

  const studentsQuery = useQuery({
    ...orpc.admin.listUsers.queryOptions({
      input: {
        limit: STUDENTS_PAGE_SIZE,
        offset: page * STUDENTS_PAGE_SIZE,
        role: "student",
        ...(submittedSearch ? { query: submittedSearch } : {}),
      },
    }),
    placeholderData: keepPreviousData,
  });

  const students = studentsQuery.data?.users ?? [];
  const total = studentsQuery.data?.total ?? 0;
  const hasNext = page * STUDENTS_PAGE_SIZE + students.length < total;

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmittedSearch(search.trim());
    setPage(0);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Heading level={1} size="md">
            Find a student
          </Heading>
          <Text className="max-w-full text-muted">
            See account contact details so you can follow up on achievements,
            bookings, and support requests.
          </Text>
        </div>
        <form
          className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row"
          onSubmit={submitSearch}
        >
          <Field className="min-w-0 flex-1 sm:w-64">
            <FieldLabel className="sr-only" htmlFor="admin-student-search">
              Search students
            </FieldLabel>
            <Input
              id="admin-student-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name, email, or user ID"
              autoComplete="off"
            />
          </Field>
          <Button
            type="submit"
            progress={studentsQuery.isFetching}
            disabled={studentsQuery.isFetching}
          >
            <IconSearch /> Search
          </Button>
        </form>
      </div>

      {studentsQuery.isPending ? (
        <Loader />
      ) : studentsQuery.isError ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={<IconUsers />}
              title="Students could not be loaded"
              description={getUserFacingError(
                studentsQuery.error,
                "The student directory is unavailable right now.",
              )}
              action={
                <Button
                  variant="secondary"
                  onClick={() => void studentsQuery.refetch()}
                >
                  Try again
                </Button>
              }
              tone="danger"
            />
          </CardBody>
        </Card>
      ) : students.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              icon={<IconUsers />}
              title={
                submittedSearch
                  ? "No students match this search"
                  : page > 0
                    ? "No students on this page"
                    : "No students yet"
              }
              description={
                submittedSearch
                  ? "Try another name, email, or user ID."
                  : page > 0
                    ? "Go back to the previous page to continue browsing students."
                    : "Student accounts will appear here once they sign up."
              }
              tone={submittedSearch ? "secondary" : "info"}
            />
            {page > 0 ? (
              <TablePagination
                label="students"
                pageSize={STUDENTS_PAGE_SIZE}
                page={page}
                itemCount={0}
                hasNext={false}
                isFetching={studentsQuery.isFetching}
                onPrevious={() =>
                  setPage((current) => Math.max(0, current - 1))
                }
                onNext={() => setPage((current) => current + 1)}
              />
            ) : null}
          </CardBody>
        </Card>
      ) : (
        <StudentTable
          students={students}
          page={page}
          total={total}
          hasNext={hasNext}
          isFetching={studentsQuery.isFetching}
          onPrevious={() => setPage((current) => Math.max(0, current - 1))}
          onNext={() => setPage((current) => current + 1)}
          onOpen={setSelectedStudent}
        />
      )}

      <StudentDetailDrawer
        student={selectedStudent}
        open={selectedStudent !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedStudent(null);
        }}
      />
    </div>
  );
}

function StudentTable({
  students,
  page,
  total,
  hasNext,
  isFetching,
  onPrevious,
  onNext,
  onOpen,
}: {
  students: readonly AdminStudent[];
  page: number;
  total: number;
  hasNext: boolean;
  isFetching: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onOpen: (student: AdminStudent) => void;
}) {
  return (
    <Card className="w-full min-w-0 max-w-full overflow-hidden">
      <CardHeader>
        <CardTitle>Students</CardTitle>
      </CardHeader>
      <CardBody className="min-w-0 max-w-full">
        <TableContainer className="min-w-0">
          <Table
            aria-label="Student accounts"
            className="min-w-[56rem] text-sm"
          >
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-56">Student</TableHead>
                <TableHead className="min-w-44">Contact</TableHead>
                <TableHead className="min-w-44">Parent / guardian</TableHead>
                <TableHead className="min-w-44">School</TableHead>
                <TableHead className="min-w-32">Joined</TableHead>
                <TableHead className="min-w-36 text-right">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {students.map((student) => {
                const profile = student.studentProfile;
                const initials = student.name.slice(0, 2).toUpperCase();

                return (
                  <TableRow key={student.id}>
                    <TableCell className="align-top">
                      <div className="flex min-w-48 items-center gap-3">
                        <Avatar size="sm">
                          <AvatarImage src={student.image ?? undefined} />
                          <AvatarFallback>{initials}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <Text className="truncate font-medium">
                            {student.name}
                          </Text>
                          <Text className="truncate text-sm text-muted">
                            {student.email}
                          </Text>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <Text className="whitespace-nowrap font-medium">
                        {profile?.phoneNumber ?? "Not provided"}
                      </Text>
                      <Text className="text-sm text-muted">
                        {profile?.allowContactRequests === false
                          ? "Contact requests opted out"
                          : "Contact requests allowed"}
                      </Text>
                    </TableCell>
                    <TableCell className="align-top">
                      <Text className="font-medium">
                        {profile?.parentName ?? "Not provided"}
                      </Text>
                      <Text className="text-sm text-muted">
                        {profile?.parentPhone ??
                          profile?.parentEmail ??
                          "No parent contact"}
                      </Text>
                    </TableCell>
                    <TableCell className="align-top">
                      <Text className="font-medium">
                        {profile?.schoolName ?? "Not provided"}
                      </Text>
                      <Text className="text-sm text-muted">
                        {profile?.gradeLevel ?? "Grade not provided"}
                      </Text>
                    </TableCell>
                    <TableCell className="align-top">
                      <Text className="whitespace-nowrap font-medium">
                        {formatJoinedDate(student.createdAt)}
                      </Text>
                    </TableCell>
                    <TableCell className="align-top text-right">
                      <Button
                        variant="tertiary"
                        size="sm"
                        className="whitespace-nowrap"
                        onClick={() => onOpen(student)}
                      >
                        <IconUser /> View details
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          label="students"
          pageSize={STUDENTS_PAGE_SIZE}
          page={page}
          itemCount={students.length}
          hasNext={hasNext}
          isFetching={isFetching}
          onPrevious={onPrevious}
          onNext={onNext}
        />
        <Text className="sr-only" aria-live="polite">
          {total} students in total
        </Text>
      </CardBody>
    </Card>
  );
}

function StudentDetailDrawer({
  student,
  open,
  onOpenChange,
}: {
  student: AdminStudent | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 640px)");
    const updateViewport = () => setIsDesktop(mediaQuery.matches);

    updateViewport();
    mediaQuery.addEventListener("change", updateViewport);
    return () => mediaQuery.removeEventListener("change", updateViewport);
  }, []);

  const profile = student?.studentProfile ?? null;
  const displayName = student?.name ?? "Student details";

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      swipeDirection={isDesktop ? "right" : "down"}
    >
      <DrawerPopup
        direction={isDesktop ? "right" : "bottom"}
        className={isDesktop ? "w-full max-w-lg" : undefined}
      >
        <DrawerHeader className="justify-between border-b border-drawer-border pb-4.5">
          <div className="min-w-0">
            <DrawerTitle className="truncate">{displayName}</DrawerTitle>
            <DrawerDescription>
              Account and contact details for follow-up.
            </DrawerDescription>
          </div>
          <DrawerClose
            render={<Button variant="plain" size="sm" aria-label="Close" />}
          >
            Close
          </DrawerClose>
        </DrawerHeader>

        <DrawerBody>
          {student ? (
            <div className="space-y-5">
              <div className="flex items-center gap-3 rounded-lg border border-border p-3">
                <Avatar>
                  <AvatarImage src={student.image ?? undefined} />
                  <AvatarFallback>
                    {student.name.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <Text className="font-medium">{student.name}</Text>
                  <Text className="truncate text-sm text-muted">
                    {student.email}
                  </Text>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <DetailField
                  icon={<IconMail />}
                  label="Email"
                  value={student.email}
                  copyable
                  className="sm:col-span-2"
                />
                <DetailField
                  icon={<IconPhone />}
                  label="Student phone"
                  value={profile?.phoneNumber}
                  copyable
                />
                <DetailField
                  icon={<IconSchool />}
                  label="School"
                  value={profile?.schoolName}
                />
                <DetailField
                  icon={<IconUser />}
                  label="Grade level"
                  value={profile?.gradeLevel}
                />
                <DetailField
                  icon={<IconUser />}
                  label="Parent / guardian"
                  value={profile?.parentName}
                />
                <DetailField
                  icon={<IconPhone />}
                  label="Parent phone"
                  value={profile?.parentPhone}
                  copyable
                />
                <DetailField
                  icon={<IconMail />}
                  label="Parent email"
                  value={profile?.parentEmail}
                  copyable
                  className="sm:col-span-2"
                />
                <DetailField
                  icon={<IconCalendar />}
                  label="Joined"
                  value={formatJoinedDate(student.createdAt)}
                />
              </div>

              <div className="rounded-lg border border-border p-3">
                <Text className="text-xs font-medium uppercase tracking-wide text-muted">
                  Contact preference
                </Text>
                <Text className="mt-1 text-sm">
                  {profile?.allowContactRequests === false
                    ? "This student opted out of peer contact requests."
                    : "This student allows peer contact requests."}
                </Text>
              </div>

              <DetailField
                icon={<IconUser />}
                label="User ID"
                value={student.id}
                copyable
                className="sm:col-span-2"
              />
            </div>
          ) : null}
        </DrawerBody>
      </DrawerPopup>
    </Drawer>
  );
}

function DetailField({
  icon,
  label,
  value,
  copyable = false,
  className,
}: {
  icon: ReactNode;
  label: string;
  value?: string | null;
  copyable?: boolean;
  className?: string;
}) {
  const hasValue = Boolean(value?.trim());

  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted">
        <span className="[&_svg]:size-3.5">{icon}</span>
        {label}
      </div>
      <div className="mt-1 flex min-w-0 items-center gap-2">
        <Text className="min-w-0 flex-1 break-all">
          {hasValue ? value : "Not provided"}
        </Text>
        {hasValue && copyable ? (
          <Button
            variant="plain"
            size="sm"
            aria-label={`Copy ${label.toLowerCase()}`}
            onClick={() => {
              void navigator.clipboard.writeText(value!);
              toastManager.add({
                title: `${label} copied`,
                type: "success",
              });
            }}
          >
            <IconCopy />
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function formatJoinedDate(value: Date | string | null | undefined) {
  if (!value) return "Not provided";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "Not provided";

  return new Intl.DateTimeFormat("en-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}
