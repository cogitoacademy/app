"use client";

"use client";

import { useState, type ReactNode } from "react";
import { usePostHog } from "@posthog/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowUpRight,
  IconCalendarCheck,
  IconCalendarClock,
  IconCalendarEvent,
  IconCheck,
  IconClock,
  IconCoins,
  IconDeviceLaptop,
  IconInfoCircle,
  IconLink,
  IconMapPin,
  IconSend,
  IconRefresh,
  IconUserCheck,
  IconUserPlus,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@cogito-app/ui/components/selia/avatar";
import { Badge } from "@cogito-app/ui/components/selia/badge";
import { Button } from "@cogito-app/ui/components/selia/button";
import {
  Card,
  CardBody,
  CardHeader,
  CardInfoPreview,
  CardTitle,
} from "@cogito-app/ui/components/selia/card";
import { Heading } from "@cogito-app/ui/components/selia/heading";
import { IconBox } from "@cogito-app/ui/components/selia/icon-box";
import { Input } from "@cogito-app/ui/components/selia/input";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@cogito-app/ui/components/selia/field";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@cogito-app/ui/components/selia/dialog";
import { Divider } from "@cogito-app/ui/components/selia/divider";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@cogito-app/ui/components/selia/item";
import { Stack } from "@cogito-app/ui/components/selia/stack";
import { Text } from "@cogito-app/ui/components/selia/text";
import { Textarea } from "@cogito-app/ui/components/selia/textarea";
import { toastManager } from "@cogito-app/ui/components/selia/toast";

import {
  LATE_CANCEL_THRESHOLD_MS,
  calculateCancellationFee,
} from "@cogito-app/api/shared/constants";
import { CogitoMarks } from "@/components/cogito-marks";
import { EmptyState } from "@/components/empty-state";
import Loader from "@/components/loader";
import { useNow } from "@/hooks/use-now";
import { InfoPreview } from "@/components/info-preview";
import { getUserFacingError } from "@/lib/error-message";
import {
  competitionPaletteClassName,
  getCompetitionPaletteStyle,
} from "@/lib/competition-colors";
import {
  canCancelBooking,
  formatBookingEventTitle,
  formatBookingDate,
  formatBookingDateOnly,
  formatBookingTimeRange,
  getBookingStateDescription,
  getBookingStateLabel,
  getBookingStateVariant,
  getBookingTypeLabel,
} from "./booking-ui";
import {
  BookingLifecycleActions,
  getBookingLifecycleContext,
} from "./booking-lifecycle-actions";
import {
  BOOKING_DEADLINE_STATES,
  BookingDeadlineNotice,
} from "./booking-deadline-notice";
import {
  BookingRescheduleAction,
  canProposeBookingReschedule,
} from "./booking-reschedule-action";
import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { client, orpc } from "@/utils/orpc";

import {
  getPerSessionHonorariumIdr,
  getSeriesSessionCount,
  getTotalHonorariumIdr,
} from "./booking-pricing";
import { ContactRequestPanel } from "./contact-request-panel";
import { ManualMeetingLinkDialog } from "./manual-meeting-link-dialog";
import {
  CompleteSessionDialog,
  type CompletionFeedbackDraft,
} from "./complete-session-dialog";
import { BookingSessionReportDrawer } from "./booking-session-report-drawer";
import { SessionCompletionFeedbackCard } from "./session-completion-feedback-card";

type BookingConfirmation = {
  action: "cancel";
} | null;

type CompleteDialogState = {
  sessionId?: string;
  adminMode?: boolean;
  report?: CompletionFeedbackDraft;
  expectedVersion?: number;
  requestScope: string;
} | null;

type BookingDetail = Awaited<ReturnType<typeof client.booking.get>>;

export type BookingDetailExtensions = {
  /** Actions rendered beside the status badge in the shared detail header. */
  headerActions?: ReactNode;
  /** Admin or other role-specific content rendered in the main column. */
  main?: ReactNode;
  /** Replaces the default financial summary in the sticky sidebar. */
  sidebar?: ReactNode;
  /** Replaces the default activity card when a role needs a richer view. */
  activity?: ReactNode;
  /** Role-specific controls shown inside the session overview. */
  overviewDetails?: ReactNode;
  /** Extra detail rendered under the matching participant in the overview. */
  participantDetails?: (participantId: string) => ReactNode;
};

export function BookingDetailPage({
  bookingId,
  viewerId,
  viewerRole,
  backTo,
  backLabel,
  initialBooking,
  extensions,
}: {
  bookingId: string;
  viewerId: string;
  viewerRole: string;
  backTo?: "/bookings" | "/admin-operations";
  backLabel?: string;
  initialBooking?: BookingDetail;
  extensions?: BookingDetailExtensions;
}) {
  const navigate = useNavigate();
  const posthog = usePostHog();
  const queryClient = useQueryClient();
  const [reviewDialog, setReviewDialog] = useState<"accept" | "decline" | null>(
    null,
  );
  const [confirmationDialog, setConfirmationDialog] =
    useState<BookingConfirmation>(null);
  const [completeDialog, setCompleteDialog] =
    useState<CompleteDialogState>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [cancellationReason, setCancellationReason] = useState("");
  const [manualLinkDialogOpen, setManualLinkDialogOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<string | null>(null);
  const now = useNow();
  const isTutor = viewerRole === "tutor";
  const isAdmin = viewerRole === "admin";
  const bookingsPath = backTo ?? (isAdmin ? "/admin-operations" : "/bookings");
  const bookingsLabel =
    backLabel ??
    (isTutor ? "Tutor bookings" : isAdmin ? "Admin operations" : "Bookings");
  const bookingQuery = useQuery({
    ...orpc.booking.get.queryOptions({ input: { bookingId } }),
    ...(initialBooking ? { initialData: initialBooking } : {}),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (
        data &&
        BOOKING_DEADLINE_STATES.has(data.currentState) &&
        data.deadlineAt
      ) {
        return 30_000;
      }
      if (data?.modality !== "online" || data.meetingStatus === "ready") {
        return false;
      }
      return data.meeting?.status === "manual" ? 60_000 : 30_000;
    },
  });

  function refreshBookingQueries() {
    return Promise.all([
      queryClient.invalidateQueries({
        queryKey: orpc.booking.get.queryKey({ input: { bookingId } }),
      }),
      queryClient.invalidateQueries({
        queryKey: orpc.booking.listMine.key(),
      }),
      queryClient.invalidateQueries({
        queryKey: orpc.tutorActions.listBookings.queryKey({ input: {} }),
      }),
      ...(isAdmin
        ? [
            queryClient.invalidateQueries({
              queryKey: orpc.adminBooking.listBookings.key(),
            }),
            queryClient.invalidateQueries({
              queryKey: orpc.booking.listCompletionFeedbackHistory.queryKey({
                input: { bookingId },
              }),
            }),
          ]
        : []),
    ]);
  }

  const cancel = useMutation(
    orpc.booking.cancel.mutationOptions({
      onSuccess: () => {
        posthog.capture("booking_cancelled", { booking_type: booking.type });
        setConfirmationDialog(null);
        setCancellationReason("");
        toastManager.add({ title: "Booking cancelled", type: "success" });
        refreshBookingQueries();
      },
      onError: (error: Error) =>
        toastManager.add({
          title: "Booking could not be cancelled",
          description: getUserFacingError(error),
          type: "error",
        }),
    }),
  );
  const accept = useMutation(
    orpc.tutorActions.acceptBooking.mutationOptions({
      onSuccess: () => {
        posthog.capture("booking_accepted", { booking_type: booking.type });
        setReviewDialog(null);
        toastManager.add({ title: "Booking accepted", type: "success" });
        refreshBookingQueries();
      },
      onError: (error: Error) =>
        toastManager.add({
          title: "Booking could not be accepted",
          description: getUserFacingError(error),
          type: "error",
        }),
    }),
  );
  const decline = useMutation(
    orpc.tutorActions.declineBooking.mutationOptions({
      onSuccess: () => {
        posthog.capture("booking_declined", { booking_type: booking.type });
        setReviewDialog(null);
        setDeclineReason("");
        toastManager.add({ title: "Booking declined", type: "success" });
        refreshBookingQueries();
      },
      onError: (error: Error) =>
        toastManager.add({
          title: "Booking could not be declined",
          description: getUserFacingError(error),
          type: "error",
        }),
    }),
  );
  const complete = useMutation(
    orpc.tutorActions.completeSession.mutationOptions({
      onSuccess: () => {
        posthog.capture("session_completed", { booking_type: booking.type });
        setCompleteDialog(null);
        toastManager.add({ title: "Session completed", type: "success" });
        refreshBookingQueries();
        void queryClient.invalidateQueries({
          queryKey: orpc.booking.listCompletionFeedback.queryKey({
            input: { bookingId },
          }),
        });
      },
      onError: (error: Error) =>
        toastManager.add({
          title: "Session could not be completed",
          description: getUserFacingError(error),
          type: "error",
        }),
    }),
  );
  const adminReport = useMutation(
    orpc.booking.submitAdminCompletionReport.mutationOptions({
      onSuccess: () => {
        setCompleteDialog(null);
        toastManager.add({
          title: completeDialog?.expectedVersion
            ? "Session report corrected"
            : "Session report recorded",
          type: "success",
        });
        refreshBookingQueries();
        void Promise.all([
          queryClient.invalidateQueries({
            queryKey: orpc.booking.listCompletionFeedback.queryKey({
              input: { bookingId },
            }),
          }),
          queryClient.invalidateQueries({
            queryKey: orpc.booking.listCompletionFeedbackHistory.queryKey({
              input: { bookingId },
            }),
          }),
        ]);
      },
      onError: (error: Error) =>
        toastManager.add({
          title: "Session report could not be saved",
          description: getUserFacingError(error),
          type: "error",
        }),
    }),
  );
  const tutorSetMeetingLink = useMutation(
    orpc.tutorActions.setMeetingLink.mutationOptions({
      onSuccess: () => {
        setManualLinkDialogOpen(false);
        toastManager.add({
          title: "Meeting link saved",
          description: "The student can now open the session link.",
          type: "success",
        });
        refreshBookingQueries();
      },
      onError: (error: Error) =>
        toastManager.add({
          title: "Meeting link could not be saved",
          description: getUserFacingError(error),
          type: "error",
        }),
    }),
  );
  const adminSetMeetingLink = useMutation(
    orpc.adminBooking.setMeetingLink.mutationOptions({
      onSuccess: () => {
        setManualLinkDialogOpen(false);
        toastManager.add({
          title: "Meeting link saved",
          description: "The booking now has a manual session link.",
          type: "success",
        });
        refreshBookingQueries();
      },
      onError: (error: Error) =>
        toastManager.add({
          title: "Meeting link could not be saved",
          description: getUserFacingError(error),
          type: "error",
        }),
    }),
  );
  const retryMeeting = useMutation(
    orpc.adminBooking.retryMeeting.mutationOptions({
      onSuccess: async (result) => {
        await refreshBookingQueries();
        toastManager.add({
          title: result.scheduled ? "Meeting created" : "Retry failed",
          description: result.scheduled
            ? "The Google Meet link is ready."
            : "Google Meet could not be created. You can retry again.",
          type: result.scheduled ? "success" : "error",
        });
      },
      onError: (error: Error) =>
        toastManager.add({
          title: "Google Meet link could not be created",
          description: getUserFacingError(error),
          type: "error",
        }),
    }),
  );
  const meetingLinkPending =
    tutorSetMeetingLink.isPending || adminSetMeetingLink.isPending;

  const sessionsQuery = useQuery(
    orpc.booking.listSessions.queryOptions({
      input: { bookingId },
      enabled: bookingQuery.data?.type === "series",
    }),
  );
  const feedbackQuery = useQuery(
    orpc.booking.listCompletionFeedback.queryOptions({ input: { bookingId } }),
  );
  const feedbackHistoryQuery = useQuery({
    ...orpc.booking.listCompletionFeedbackHistory.queryOptions({
      input: { bookingId },
    }),
    enabled: isAdmin,
  });
  const completeSessionById = (sessionId: string) => {
    setCompleteDialog({
      sessionId,
      requestScope: `tutor:${bookingId}:${sessionId}`,
    });
  };

  if (bookingQuery.isPending) return <Loader />;

  if (bookingQuery.isError) {
    return (
      <Card>
        <CardBody className="flex min-h-72 flex-col items-center justify-center text-center">
          <IconBox variant="danger-subtle" size="lg" className="mb-4">
            <IconCalendarEvent />
          </IconBox>
          <Heading size="sm">Booking details are unavailable</Heading>
          <Text className="mt-2 max-w-md text-muted">
            {getUserFacingError(
              bookingQuery.error,
              "This booking could not be loaded.",
            )}
          </Text>
          <div className="mt-5 flex gap-2">
            <Button
              variant="secondary"
              onClick={() => void bookingQuery.refetch()}
            >
              Try again
            </Button>
            <Button
              variant="underline"
              onClick={() => void navigate({ to: bookingsPath })}
            >
              Back to {bookingsLabel.toLowerCase()}
            </Button>
          </div>
        </CardBody>
      </Card>
    );
  }

  const booking = bookingQuery.data;
  const eventTitle = formatBookingEventTitle({
    targetGroupSize: booking.targetGroupSize,
    sessionTopic: booking.sessionTopic,
    tutorName: booking.tutor?.name,
    proposerName: booking.proposer?.name,
  });
  const activeRoomBooking = booking.roomBookings.find(
    (entry) => entry.status !== "cancelled",
  );
  const viewerParticipant = booking.participants.find(
    (participant) => participant.userId === viewerId,
  );
  const history = booking.stateHistory.toSorted(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const activeRescheduleProposal = booking.rescheduleProposals.find(
    (proposal) => proposal.status === "pending",
  );
  const viewerRescheduleDecision = activeRescheduleProposal?.decisions?.[
    viewerId
  ] as "pending" | "accepted" | "rejected" | undefined;
  const canReview = isTutor && booking.currentState === "awaiting_tutor_review";
  const canComplete = isTutor && booking.currentState === "scheduled";
  const canCancel =
    !isTutor &&
    !isAdmin &&
    canCancelBooking(booking.currentState, booking.scheduledStartAt, now);
  const canSetManualLink =
    (isTutor || isAdmin) &&
    booking.modality === "online" &&
    (booking.currentState === "confirmed" ||
      booking.currentState === "scheduled") &&
    (!booking.meetingUrl || booking.meeting?.provider === "manual");
  const sessionHasEnded = new Date(booking.scheduledEndAt).getTime() <= now;
  const tutorActionPending =
    accept.isPending ||
    decline.isPending ||
    complete.isPending ||
    meetingLinkPending;
  const confirmationPending = cancel.isPending;
  const cancellationParticipants = booking.participants.filter(
    (participant) =>
      participant.role !== "tutor" &&
      (participant.confirmationState === "confirmed" ||
        participant.confirmationState === "reconfirmed") &&
      participant.heldAmount > 0,
  );
  const cancellationHeldMarks =
    cancellationParticipants.length > 0
      ? cancellationParticipants.reduce(
          (sum, participant) => sum + participant.heldAmount,
          0,
        )
      : booking.holdAmount;
  const cancellationIsLate =
    new Date(booking.scheduledStartAt).getTime() - now <
    LATE_CANCEL_THRESHOLD_MS;
  const cancellationFee = cancellationIsLate
    ? cancellationHeldMarks
    : cancellationParticipants.length > 0
      ? cancellationParticipants.reduce(
          (sum, participant) =>
            sum + calculateCancellationFee(participant.heldAmount),
          0,
        )
      : calculateCancellationFee(cancellationHeldMarks);
  const cancellationReturn = cancellationHeldMarks - cancellationFee;
  const canProposeReschedule =
    !isAdmin &&
    canProposeBookingReschedule({
      viewerRole,
      isBookingProposer: booking.proposerId === viewerId,
      currentState: booking.currentState,
    });
  const isSeriesBooking = booking.type === "series";
  const showHeaderReschedule = canProposeReschedule && !isSeriesBooking;
  const hasHeaderActions = Boolean(extensions?.headerActions);
  const rescheduleAction = showHeaderReschedule ? (
    <BookingRescheduleAction
      bookingId={bookingId}
      tutorId={booking.tutorId}
      viewerRole={viewerRole}
      modality={booking.modality}
      currentStartAt={booking.scheduledStartAt}
      pendingStartAt={activeRescheduleProposal?.proposedStartAt}
      onBookingChanged={refreshBookingQueries}
    />
  ) : null;
  const lifecycleActionProps = {
    bookingId,
    viewerId,
    viewerRole,
    currentState: booking.currentState,
    bookingType: booking.type,
    scheduledStartAt: booking.scheduledStartAt,
    timezone: booking.timezone,
    participantRole: viewerParticipant?.role,
    participantState: viewerParticipant?.confirmationState,
    isBookingProposer: booking.proposerId === viewerId,
    pendingInvitees: booking.participants
      .filter(
        (participant) =>
          participant.role === "invitee" &&
          participant.confirmationState === "pending",
      )
      .map((participant) => ({
        userId: participant.userId,
        name: participant.user?.name ?? "Participant",
      })),
    perStudentMarks:
      booking.priceSnapshot?.engine === "v3"
        ? booking.priceSnapshot.perStudentMarks
        : undefined,
    activeProposalId: activeRescheduleProposal?.id,
    isRescheduleProposer: activeRescheduleProposal?.proposedBy === viewerId,
    viewerRescheduleDecision,
    proposedStartAt: activeRescheduleProposal?.proposedStartAt,
    proposedEndAt: activeRescheduleProposal?.proposedEndAt,
    rescheduleReason: activeRescheduleProposal?.reason ?? undefined,
    onBookingChanged: refreshBookingQueries,
  };
  const lifecycleContext = !isAdmin
    ? getBookingLifecycleContext({ ...lifecycleActionProps, now })
    : null;

  const meetingUrl = booking.meetingUrl;
  const seriesSessions = sessionsQuery.data ?? undefined;
  const totalHonorariumIdr = getTotalHonorariumIdr(booking, seriesSessions);
  const seriesSessionCount = getSeriesSessionCount(booking, seriesSessions);
  const perSessionHonorariumIdr = getPerSessionHonorariumIdr(
    booking.priceSnapshot,
  );
  const completionFeedbacks = feedbackQuery.data ?? [];
  const singleSessionFeedback =
    completionFeedbacks.find((entry) => entry.sessionId === null) ?? null;
  const canAdminManageSingleReport =
    isAdmin &&
    !isSeriesBooking &&
    (booking.currentState === "completed" ||
      ((booking.currentState === "scheduled" ||
        (booking.type === "solo" && booking.currentState === "no_show")) &&
        sessionHasEnded));
  const reportHistory = feedbackHistoryQuery.data ?? [];
  const sessionLabels: Record<string, string> = {};
  for (const s of seriesSessions ?? []) {
    sessionLabels[s.id] =
      `${formatBookingDate(s.scheduledStartAt, booking.timezone)} · ${formatBookingTimeRange(s.scheduledStartAt, s.scheduledEndAt, booking.timezone)}`;
  }
  const showCompletionFeedback =
    completionFeedbacks.length > 0 || booking.currentState === "completed";

  function requestCancellation() {
    setConfirmationDialog({ action: "cancel" });
  }

  function declineBooking() {
    const reason = declineReason.trim();
    if (!reason) return;
    decline.mutate({ bookingId, reason });
  }

  function completeSession() {
    setCompleteDialog({ requestScope: `tutor:${bookingId}:solo` });
  }

  function openAdminCompletionReport(sessionId?: string) {
    const report =
      completionFeedbacks.find(
        (entry) => entry.sessionId === (sessionId ?? null),
      ) ?? null;
    setCompleteDialog({
      sessionId,
      adminMode: true,
      report: report
        ? {
            discussion: report.discussion,
            strengths: report.strengths,
            improvements: report.improvements,
          }
        : undefined,
      expectedVersion: report?.version,
      requestScope: `admin:${bookingId}:${sessionId ?? "solo"}:${report?.id ?? "new"}:${report?.version ?? 0}`,
    });
  }

  function confirmCompleteSession(
    feedback: CompletionFeedbackDraft,
    admin: { deliveryConfirmed: boolean; reason: string; requestKey: string },
  ) {
    if (completeDialog?.adminMode) {
      if (!admin.deliveryConfirmed) return;
      adminReport.mutate({
        bookingId,
        ...(completeDialog.sessionId
          ? { sessionId: completeDialog.sessionId }
          : {}),
        feedback,
        deliveryConfirmed: true,
        reason: admin.reason,
        ...(completeDialog.expectedVersion !== undefined
          ? { expectedVersion: completeDialog.expectedVersion }
          : {}),
        requestKey: admin.requestKey,
      });
      return;
    }
    if (completeDialog?.sessionId) {
      complete.mutate({
        bookingId,
        sessionId: completeDialog.sessionId,
        feedback,
        requestKey: admin.requestKey,
      });
    } else {
      complete.mutate({ bookingId, feedback, requestKey: admin.requestKey });
    }
  }

  function saveMeetingLink(url: string) {
    const input = { bookingId, url };
    if (isAdmin) {
      adminSetMeetingLink.mutate(input);
    } else {
      tutorSetMeetingLink.mutate(input);
    }
  }

  function confirmBookingAction() {
    if (!confirmationDialog) return;

    const reason = cancellationReason.trim();
    if (!reason) return;
    cancel.mutate({ bookingId, cancellationReason: reason });
  }

  return (
    <Stack
      direction="column"
      spacing="lg"
      className="mx-auto w-full min-w-0 max-w-7xl"
    >
      <header className="border-b border-border pb-6">
        <Button
          variant="underline"
          size="sm"
          render={
            <Link to={bookingsPath} aria-label={`Back to ${bookingsLabel}`} />
          }
          nativeButton={false}
          className="mb-3"
        >
          <IconArrowLeft /> Back to {bookingsLabel.toLowerCase()}
        </Button>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch sm:justify-between">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Text className="text-sm font-medium text-muted">
                {getBookingTypeLabel(booking.type)} booking
              </Text>
              <span className="text-dimmed" aria-hidden="true">
                ·
              </span>
              <Text className="text-sm text-muted">
                {booking.modality === "online" ? "Online" : "Offline"}
              </Text>
            </div>
            <Heading level={1} size="sm" className="mb-2">
              {eventTitle}
            </Heading>
            {booking.sessionTopic ? (
              <Badge
                variant="secondary"
                size="sm"
                className={
                  booking.sessionTopic.parentColors
                    ? competitionPaletteClassName
                    : undefined
                }
                style={getCompetitionPaletteStyle(
                  booking.sessionTopic.parentColors,
                )}
              >
                {booking.sessionTopic.categoryName} ·{" "}
                {booking.sessionTopic.subcategoryName}
              </Badge>
            ) : null}
            <Text className="mt-2 max-w-2xl text-muted">
              {lifecycleContext ??
                getBookingStateDescription(booking.currentState)}
            </Text>
            {booking.disclaimer ? (
              <div className="mt-3 max-w-4xl rounded-lg border border-warning-border bg-warning/10 px-3 py-2 text-sm leading-relaxed text-foreground">
                {booking.disclaimer}
              </div>
            ) : null}
            <BookingDeadlineNotice
              currentState={booking.currentState}
              deadlineAt={booking.deadlineAt}
              timezone={booking.timezone}
            />
          </div>
          <div className="flex flex-col items-start gap-3 sm:items-end sm:justify-between">
            <Badge variant={getBookingStateVariant(booking.currentState)} pill>
              {getBookingStateLabel(booking.currentState)}
            </Badge>
            {canReview ||
            canCancel ||
            showHeaderReschedule ||
            canComplete ||
            hasHeaderActions ||
            Boolean(lifecycleContext) ? (
              <div
                className="flex w-full flex-col gap-2 sm:mt-auto sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end"
                role="group"
                aria-label="Booking actions"
              >
                {extensions?.headerActions}
                {rescheduleAction}
                {!isAdmin ? (
                  <BookingLifecycleActions
                    {...lifecycleActionProps}
                    section="actions"
                  />
                ) : null}
                {canReview ? (
                  <>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setReviewDialog("decline")}
                      progress={decline.isPending}
                      disabled={tutorActionPending}
                    >
                      Decline request
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => setReviewDialog("accept")}
                      progress={accept.isPending}
                      disabled={tutorActionPending}
                    >
                      Accept booking
                    </Button>
                  </>
                ) : canCancel ? (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={requestCancellation}
                    progress={cancel.isPending}
                    disabled={cancel.isPending}
                  >
                    Cancel booking
                  </Button>
                ) : null}
                {canComplete ? (
                  <div className="flex min-w-0 flex-col items-start gap-2 sm:items-end">
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        onClick={completeSession}
                        progress={complete.isPending}
                        disabled={!sessionHasEnded || tutorActionPending}
                      >
                        Complete session
                      </Button>
                      <InfoPreview
                        title="Completion timing"
                        description={
                          sessionHasEnded
                            ? "Confirm completion to record your IDR honorarium."
                            : "Completion becomes available after the scheduled end time."
                        }
                        label="About completing this session"
                      />
                    </div>
                  </div>
                ) : null}
                {canAdminManageSingleReport ? (
                  <Button
                    size="sm"
                    variant={singleSessionFeedback ? "secondary" : "primary"}
                    onClick={() => openAdminCompletionReport()}
                    progress={adminReport.isPending}
                    disabled={adminReport.isPending}
                  >
                    {singleSessionFeedback ? "Correct report" : "Record report"}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="grid w-full min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,36rem)]">
        <div className="contents lg:col-start-1 lg:flex lg:flex-col lg:gap-4">
          <Card className="order-1 min-w-0 overflow-hidden lg:order-none">
            <CardHeader>
              <CardTitle>
                Session overview
                <CardInfoPreview>
                  <InfoPreview
                    title="Session overview"
                    description="When, how, and who for this booking."
                    label="About session overview"
                  />
                </CardInfoPreview>
              </CardTitle>
            </CardHeader>
            <CardBody className="space-y-6">
              <section
                aria-labelledby="session-when-title"
                className="grid gap-5 sm:grid-cols-2"
              >
                <DetailField
                  icon={<IconCalendarClock />}
                  label="Date & time"
                  value={
                    <span className="inline-flex flex-wrap items-center gap-x-2">
                      <span>
                        {formatBookingDateOnly(
                          booking.scheduledStartAt,
                          booking.timezone,
                        )}
                      </span>
                      <span className="text-dimmed" aria-hidden="true">
                        ·
                      </span>
                      <span>
                        {formatBookingTimeRange(
                          booking.scheduledStartAt,
                          booking.scheduledEndAt,
                          booking.timezone,
                        )}
                      </span>
                    </span>
                  }
                />
                <div className="flex min-w-0 flex-wrap items-start gap-3">
                  <IconBox variant="tertiary" size="md" aria-hidden="true">
                    {booking.modality === "online" ? (
                      <IconDeviceLaptop />
                    ) : (
                      <IconMapPin />
                    )}
                  </IconBox>
                  <div className="min-w-0 flex-1">
                    <Text
                      id="session-access-title"
                      className="text-sm text-muted"
                    >
                      Format & access
                    </Text>
                    <div className="mt-0.5 flex flex-wrap items-center">
                      <Text className="font-medium text-base/5 text-muted mr-1">
                        {booking.modality === "online" ? "Online" : "Offline"}
                      </Text>
                      {booking.modality === "online" ? (
                        <>
                          <MeetingStatusPopover
                            bookingState={booking.currentState}
                            meetingStatus={booking.meetingStatus}
                            providerStatus={booking.meeting?.status}
                            meetingUrl={meetingUrl}
                            canSetManualLink={canSetManualLink}
                            onSetManualLink={() =>
                              setManualLinkDialogOpen(true)
                            }
                            manualLinkPending={meetingLinkPending}
                          />
                          {isAdmin &&
                          booking.currentState === "confirmed" &&
                          booking.meetingStatus === "failed" &&
                          !meetingUrl ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="xs"
                              aria-label="Retry Google Meet creation"
                              title="Retry Google Meet creation"
                              disabled={retryMeeting.isPending}
                              progress={retryMeeting.isPending}
                              onClick={() => retryMeeting.mutate({ bookingId })}
                            >
                              <IconRefresh aria-hidden="true" />
                            </Button>
                          ) : null}
                        </>
                      ) : !activeRoomBooking ? (
                        <InfoPreview
                          title="Room details"
                          description="Room details are not available yet."
                          label="About room details"
                        />
                      ) : null}
                      {booking.modality === "offline" && activeRoomBooking ? (
                        <>
                          <Text className="text-base/5 font-medium">
                            at {activeRoomBooking.room.name}
                          </Text>
                          <Text className="break-words text-sm/5 text-muted">
                            {activeRoomBooking.room.location}
                          </Text>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
                {extensions?.overviewDetails ? (
                  <div className="min-w-0 sm:col-span-2">
                    {extensions.overviewDetails}
                  </div>
                ) : null}
                <span id="session-when-title" className="sr-only">
                  When
                </span>
              </section>

              <Divider aria-hidden="true" />

              <section
                aria-labelledby="participants-title"
                className="space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <IconBox variant="tertiary" size="md" aria-hidden="true">
                      <IconUsers />
                    </IconBox>
                    <div className="min-w-0">
                      <Text id="participants-title" className="font-medium">
                        Participants
                      </Text>
                      <Text className="text-sm text-muted">
                        {booking.confirmedHeadcount} of{" "}
                        {booking.targetGroupSize} confirmed
                      </Text>
                    </div>
                  </div>
                </div>

                <div
                  className={`grid gap-2 ${isAdmin ? "grid-cols-1" : "sm:grid-cols-2"}`}
                >
                  {booking.participants.length > 0 ? (
                    booking.participants.map((participant) => (
                      <div
                        key={participant.id}
                        className="min-w-0 rounded-lg border border-item-border bg-item"
                      >
                        <Item
                          variant="plain"
                          size="sm"
                          className="min-w-0 items-center p-3!"
                        >
                          <ItemMedia>
                            <Avatar size="sm">
                              {participant.user?.image ? (
                                <AvatarImage
                                  src={participant.user.image}
                                  alt={
                                    (participant.user?.name ?? "Participant") +
                                    " avatar"
                                  }
                                />
                              ) : null}
                              <AvatarFallback>
                                {participant.user?.name
                                  .slice(0, 2)
                                  .toUpperCase() ?? "CG"}
                              </AvatarFallback>
                            </Avatar>
                          </ItemMedia>
                          <ItemContent className="min-w-0 flex-1">
                            <ItemTitle className="truncate text-sm">
                              {participant.user?.name ?? "Participant"}
                            </ItemTitle>
                            <ItemDescription className="truncate text-xs capitalize">
                              {participant.role} ·{" "}
                              {participant.confirmationState.replaceAll(
                                "_",
                                " ",
                              )}
                            </ItemDescription>
                          </ItemContent>
                        </Item>
                        {extensions?.participantDetails?.(participant.id)}
                      </div>
                    ))
                  ) : (
                    <EmptyState
                      icon={<IconUsers />}
                      title="No participants yet"
                      description="The booking roster will appear here when participants are added."
                      size="inline"
                      className="sm:col-span-2 rounded-lg border border-item-border"
                    />
                  )}
                </div>
              </section>

              <Divider aria-hidden="true" />

              <section
                aria-labelledby="student-notes-title"
                className="space-y-3"
              >
                <div className="space-y-1">
                  <Text id="student-notes-title" className="font-medium">
                    Student notes
                  </Text>
                  <Text className="text-sm text-muted">
                    Shared by the student when this session was booked.
                  </Text>
                </div>
                <blockquote className="rounded-lg border border-item-border bg-item px-4 py-3">
                  <Text className="whitespace-pre-wrap text-sm text-muted">
                    {booking.learningGoal.trim() ||
                      "No student notes were provided."}
                  </Text>
                </blockquote>
              </section>

              {showCompletionFeedback ? (
                <>
                  <Divider aria-hidden="true" />
                  <SessionCompletionFeedbackCard
                    feedbacks={completionFeedbacks}
                    timezone={booking.timezone}
                    sessionLabels={sessionLabels}
                    adminHistory={isAdmin ? reportHistory : undefined}
                  />
                </>
              ) : null}
              {(isTutor || isAdmin) &&
              booking.type !== "series" &&
              sessionHasEnded ? (
                <Button
                  variant="plain"
                  onClick={() => setReportTarget(bookingId)}
                >
                  {completionFeedbacks.length
                    ? "View session report"
                    : "Record session report"}
                </Button>
              ) : null}
            </CardBody>
          </Card>

          {!isTutor &&
          !isAdmin &&
          booking.currentState === "completed" &&
          booking.targetGroupSize > 1 ? (
            <div className="order-1 min-w-0 lg:order-none">
              <ContactRequestPanel bookingId={bookingId} />
            </div>
          ) : null}

          {booking.type === "series" ? (
            <Card className="order-1 min-w-0 overflow-hidden lg:order-none">
              <CardHeader>
                <CardTitle>
                  Series sessions
                  <CardInfoPreview>
                    <InfoPreview
                      title="Series sessions"
                      description={
                        isTutor
                          ? "Each session is completed individually to record its IDR honorarium."
                          : "Each session is completed individually to settle its held Marks."
                      }
                      label="About series sessions"
                    />
                  </CardInfoPreview>
                </CardTitle>
              </CardHeader>
              <CardBody className="grid gap-3">
                {sessionsQuery.isPending ? (
                  <Loader />
                ) : sessionsQuery.isError ? (
                  <EmptyState
                    icon={<IconCalendarEvent />}
                    title="Series sessions unavailable"
                    description="The session list could not be loaded. Please try again."
                    tone="danger"
                    size="inline"
                    action={
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void sessionsQuery.refetch()}
                      >
                        Try again
                      </Button>
                    }
                  />
                ) : sessionsQuery.data && sessionsQuery.data.length > 0 ? (
                  sessionsQuery.data.map((session) => {
                    const sessionEnded =
                      new Date(session.scheduledEndAt).getTime() <= now;
                    const sessionFeedback =
                      completionFeedbacks.find(
                        (entry) => entry.sessionId === session.id,
                      ) ?? null;
                    const canAdminManageReport =
                      isAdmin &&
                      (session.currentState === "completed" ||
                        (booking.currentState === "scheduled" &&
                          session.currentState === "scheduled" &&
                          sessionEnded));
                    const completed =
                      session.currentState === "completed" ||
                      session.currentState === "cancelled";
                    const canRescheduleSession =
                      canProposeReschedule && !completed;
                    return (
                      <div
                        key={session.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-item-border bg-item p-3"
                      >
                        <div className="min-w-0">
                          <Text className="font-medium">
                            {formatBookingDate(
                              session.scheduledStartAt,
                              booking.timezone,
                            )}
                          </Text>
                          <Text className="text-sm text-muted">
                            {formatBookingTimeRange(
                              session.scheduledStartAt,
                              session.scheduledEndAt,
                              booking.timezone,
                            )}
                          </Text>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {canRescheduleSession ? (
                            <BookingRescheduleAction
                              bookingId={bookingId}
                              tutorId={booking.tutorId}
                              viewerRole={viewerRole}
                              modality={booking.modality}
                              currentStartAt={booking.scheduledStartAt}
                              sessionId={session.id}
                              sessionStartAt={session.scheduledStartAt}
                              pendingStartAt={
                                activeRescheduleProposal?.sessionId ===
                                session.id
                                  ? activeRescheduleProposal?.proposedStartAt
                                  : undefined
                              }
                              onBookingChanged={refreshBookingQueries}
                            />
                          ) : null}
                          {completed ? (
                            <Badge variant="tertiary" pill>
                              {session.currentState}
                            </Badge>
                          ) : isTutor &&
                            session.currentState === "scheduled" &&
                            sessionEnded ? (
                            <Button
                              size="sm"
                              onClick={() => completeSessionById(session.id)}
                              progress={complete.isPending}
                              disabled={tutorActionPending}
                            >
                              Complete session
                            </Button>
                          ) : (
                            <Badge pill>{session.currentState}</Badge>
                          )}
                          {canAdminManageReport ? (
                            <Button
                              size="sm"
                              variant={
                                sessionFeedback ? "secondary" : "primary"
                              }
                              onClick={() =>
                                openAdminCompletionReport(session.id)
                              }
                              progress={adminReport.isPending}
                              disabled={adminReport.isPending}
                            >
                              {sessionFeedback
                                ? "Correct report"
                                : "Record report"}
                            </Button>
                          ) : null}
                          {(isTutor || isAdmin) && sessionEnded ? (
                            <Button
                              variant="plain"
                              size="sm"
                              onClick={() => setReportTarget(session.id)}
                            >
                              {sessionFeedback
                                ? "View session report"
                                : "Record session report"}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <EmptyState
                    icon={<IconCalendarEvent />}
                    title="No series sessions yet"
                    description="Sessions will appear here once this booking is scheduled."
                    size="inline"
                  />
                )}
              </CardBody>
            </Card>
          ) : null}

          {extensions?.main ? (
            <div className="order-2 grid min-w-0 gap-4 lg:order-none">
              {extensions.main}
            </div>
          ) : null}

          <div className="order-3 grid min-w-0 gap-4 lg:order-none">
            {!isAdmin ? (
              <BookingLifecycleActions
                {...lifecycleActionProps}
                section="supplementary"
              />
            ) : null}

            {extensions?.activity ?? (
              <Card className="min-w-0 overflow-hidden">
                <CardHeader>
                  <CardTitle>
                    History
                    <CardInfoPreview>
                      <InfoPreview
                        title="History"
                        description="A chronological record of this booking"
                        label="About booking history"
                      />
                    </CardInfoPreview>
                  </CardTitle>
                </CardHeader>
                <CardBody className="px-6">
                  {history.length > 0 ? (
                    <ol aria-label="Booking history" className="relative">
                      {history.map((entry) => (
                        <ActivityTimelineItem
                          key={entry.id}
                          entry={entry}
                          timeZone={booking.timezone}
                          isLast={entry.id === history[history.length - 1]?.id}
                        />
                      ))}
                    </ol>
                  ) : (
                    <EmptyState
                      icon={<IconClock />}
                      title="No activity yet"
                      description="Booking updates will appear here."
                      size="inline"
                    />
                  )}
                </CardBody>
              </Card>
            )}
          </div>
        </div>

        <aside className="order-2 grid min-w-0 gap-4 lg:order-none lg:col-start-2 lg:row-start-1 lg:sticky lg:top-0">
          {extensions?.sidebar ?? (
            <Card className="min-w-0 overflow-hidden">
              <CardHeader>
                <IconBox variant="warning" size="sm">
                  <IconCoins />
                </IconBox>
                <CardTitle>
                  {isTutor ? "Honorarium" : "Marks"}
                  <CardInfoPreview>
                    <InfoPreview
                      title={isTutor ? "Honorarium" : "Marks"}
                      description={
                        isTutor
                          ? "Amount earned after completion"
                          : "Cost and reservation"
                      }
                      label={isTutor ? "About honorarium" : "About Marks"}
                    />
                  </CardInfoPreview>
                </CardTitle>
              </CardHeader>
              <CardBody className="space-y-4">
                {isTutor ? (
                  isSeriesBooking ? (
                    <Stack className="m-0!" direction="column" spacing="sm">
                      <SummaryRow
                        label={
                          seriesSessionCount === null
                            ? "Total honorarium"
                            : `Total honorarium (${seriesSessionCount} sessions)`
                        }
                        value={
                          totalHonorariumIdr === null
                            ? "Unavailable"
                            : `Rp${totalHonorariumIdr.toLocaleString("id-ID")}`
                        }
                      />
                      <Text className="text-sm text-muted">
                        {perSessionHonorariumIdr === null
                          ? "Honorarium unavailable"
                          : `Rp${perSessionHonorariumIdr.toLocaleString("id-ID")} per session`}
                      </Text>
                    </Stack>
                  ) : (
                    <SummaryRow
                      label="Session honorarium"
                      value={
                        perSessionHonorariumIdr === null
                          ? "Unavailable"
                          : `Rp${perSessionHonorariumIdr.toLocaleString("id-ID")}`
                      }
                    />
                  )
                ) : (
                  <>
                    <SummaryRow
                      label="Original price"
                      value={
                        <CogitoMarks value={booking.originalMarks} size="4" />
                      }
                    />
                    <SummaryRow
                      label="Currently held"
                      value={
                        <CogitoMarks value={booking.holdAmount} size="4" />
                      }
                    />
                    <SummaryRow
                      label="Refunded"
                      value={
                        <CogitoMarks value={booking.refundedAmount} size="4" />
                      }
                    />
                    {booking.priceSnapshot?.engine === "v3" ? (
                      <SummaryRow
                        label="Per participant"
                        value={
                          <CogitoMarks
                            value={booking.priceSnapshot.perStudentMarks}
                            size="4"
                          />
                        }
                      />
                    ) : null}
                  </>
                )}
              </CardBody>
            </Card>
          )}
        </aside>
      </div>

      <Dialog
        open={reviewDialog !== null}
        onOpenChange={(open) => {
          if (!open && !tutorActionPending) {
            setReviewDialog(null);
            setDeclineReason("");
          }
        }}
      >
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader className="flex-col items-start gap-3 pb-0">
            {reviewDialog === "accept" ? (
              <IconBox
                variant="success-subtle"
                size="md"
                circle
                aria-hidden="true"
              >
                <IconCheck />
              </IconBox>
            ) : null}
            <div className="space-y-1.5">
              <DialogTitle>
                {reviewDialog === "decline"
                  ? "Decline booking request?"
                  : "Accept booking request?"}
              </DialogTitle>
              <DialogDescription>
                {reviewDialog === "decline"
                  ? isTutor
                    ? "The student's reservation will be released and they will receive your reason."
                    : "The held Marks will be released and the student will receive your reason."
                  : booking.modality === "online"
                    ? "The student will be notified and the session will move to scheduling."
                    : "The student will be notified and the booking will move to room confirmation."}
              </DialogDescription>
            </div>
          </DialogHeader>
          {reviewDialog === "accept" ? (
            <DialogBody className="space-y-4">
              <div className="rounded-lg border border-item-border bg-item p-4">
                <div className="flex items-start gap-3">
                  <IconBox
                    variant="primary-subtle"
                    size="sm"
                    aria-hidden="true"
                  >
                    <IconCalendarEvent />
                  </IconBox>
                  <div className="min-w-0">
                    <Text className="text-sm text-muted">Session details</Text>
                    <Text className="font-medium">
                      {formatBookingDate(
                        booking.scheduledStartAt,
                        booking.timezone,
                      )}
                    </Text>
                    <Text className="text-sm text-muted">
                      {formatBookingTimeRange(
                        booking.scheduledStartAt,
                        booking.scheduledEndAt,
                        booking.timezone,
                      )}
                    </Text>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-item-border pt-3">
                  <ReviewMeta
                    icon={
                      booking.modality === "online" ? (
                        <IconDeviceLaptop />
                      ) : (
                        <IconMapPin />
                      )
                    }
                    label="Format"
                    value={booking.modality === "online" ? "Online" : "Offline"}
                  />
                  <ReviewMeta
                    icon={<IconUsers />}
                    label="Attendance"
                    value={`${booking.confirmedHeadcount} of ${booking.targetGroupSize}`}
                  />
                </div>
              </div>
              <div className="flex items-start gap-2.5 rounded-lg border border-info-border bg-info/10 px-3 py-3">
                <IconInfoCircle
                  className="mt-0.5 size-4 shrink-0 text-info"
                  aria-hidden="true"
                />
                <Text className="text-sm text-foreground">
                  Accepting confirms this time for the student. You can still
                  propose a new time later if plans change.
                </Text>
              </div>
            </DialogBody>
          ) : (
            <DialogBody className="space-y-4">
              <Field>
                <FieldLabel htmlFor="decline-booking-reason" required>
                  Reason
                </FieldLabel>
                <Input
                  id="decline-booking-reason"
                  value={declineReason}
                  onChange={(event) => setDeclineReason(event.target.value)}
                  placeholder="For example: I am unavailable at this time"
                  aria-required="true"
                />
                <FieldDescription>
                  Give the student enough context to choose another tutor or
                  time.
                </FieldDescription>
              </Field>
            </DialogBody>
          )}
          <DialogFooter className="flex-col-reverse items-stretch sm:flex-row sm:items-center">
            <Button
              variant="secondary"
              type="button"
              aria-label="Close booking review dialog"
              onClick={() => {
                setReviewDialog(null);
                setDeclineReason("");
              }}
              disabled={tutorActionPending}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            {reviewDialog === "decline" ? (
              <Button
                variant="danger"
                onClick={declineBooking}
                progress={decline.isPending}
                disabled={!declineReason.trim() || tutorActionPending}
                className="w-full sm:w-auto"
              >
                Decline request
              </Button>
            ) : (
              <Button
                onClick={() => accept.mutate({ bookingId })}
                progress={accept.isPending}
                disabled={tutorActionPending}
                className="w-full sm:w-auto"
              >
                Accept booking
              </Button>
            )}
          </DialogFooter>
        </DialogPopup>
      </Dialog>
      <ConfirmationDialog
        open={confirmationDialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmationDialog(null);
            setCancellationReason("");
          }
        }}
        title="Cancel this booking?"
        description={
          cancellationIsLate
            ? "This session starts in less than 24 hours. Cancelling now is a late cancellation and forfeits all held Marks."
            : "This session is at least 24 hours away. Cancelling now returns your held Marks minus a 20% fee."
        }
        confirmLabel="Cancel booking"
        confirmVariant="danger"
        pending={confirmationPending}
        confirmDisabled={!cancellationReason.trim()}
        onConfirm={confirmBookingAction}
      >
        <div
          className={`rounded-lg border px-3 py-2.5 text-sm ${
            cancellationIsLate
              ? "border-danger-border bg-danger/10"
              : "border-warning-border bg-warning/10"
          }`}
        >
          <Text className="text-sm text-foreground">
            {cancellationIsLate
              ? `Late cancellation: 0 Marks returned, ${cancellationHeldMarks} Marks forfeited.`
              : `20% fee: ${cancellationFee} Marks · Returned: ${cancellationReturn} Marks`}
          </Text>
        </div>
        <Field>
          <FieldLabel htmlFor="booking-cancellation-reason" required>
            Reason
          </FieldLabel>
          <Textarea
            id="booking-cancellation-reason"
            value={cancellationReason}
            maxLength={500}
            onChange={(event) => setCancellationReason(event.target.value)}
            placeholder="Explain why you need to cancel this booking."
            aria-required="true"
          />
          <FieldDescription>
            This reason will be shared with the tutor.
          </FieldDescription>
        </Field>
      </ConfirmationDialog>
      {reportTarget ? (
        <BookingSessionReportDrawer
          bookingId={bookingId}
          targetId={reportTarget}
          isAdmin={isAdmin}
          onClose={() => setReportTarget(null)}
        />
      ) : null}
      <CompleteSessionDialog
        key={completeDialog?.requestScope ?? "closed"}
        open={completeDialog !== null}
        pending={complete.isPending || adminReport.isPending}
        adminMode={completeDialog?.adminMode}
        initialFeedback={completeDialog?.report}
        requestScope={completeDialog?.requestScope}
        onOpenChange={(open) => {
          if (!open) setCompleteDialog(null);
        }}
        onConfirm={confirmCompleteSession}
      />
      <ManualMeetingLinkDialog
        open={manualLinkDialogOpen}
        onOpenChange={setManualLinkDialogOpen}
        onSubmit={saveMeetingLink}
        pending={meetingLinkPending}
        initialUrl={meetingUrl}
        actor={isAdmin ? "admin" : "tutor"}
      />
    </Stack>
  );
}

type BookingActivityEntry = {
  id: string;
  fromState: string | null;
  toState: string;
  reason: string | null;
  actorType: string;
  actorId?: string | null;
  createdAt: string | Date;
};

export function ActivityTimelineItem({
  entry,
  timeZone,
  isLast,
  showActorId = false,
}: {
  entry: BookingActivityEntry;
  timeZone: string;
  isLast: boolean;
  showActorId?: boolean;
}) {
  return (
    <li className="relative flex gap-3 pb-6 last:pb-0">
      {!isLast ? (
        <span
          aria-hidden="true"
          className="absolute bottom-0 left-3.5 top-8 w-px bg-border"
        />
      ) : null}
      <IconBox
        variant={getActivityIconVariant(entry.toState)}
        size="sm"
        circle
        className="relative z-10"
        aria-hidden="true"
      >
        {getActivityIcon(entry.toState)}
      </IconBox>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <Text className="font-semibold">
                {getActivityActionLabel(entry.toState)}
              </Text>
              <Text className="text-sm text-muted">by</Text>
              <Badge
                variant={getActivityActorVariant(entry.actorType)}
                size="sm"
                pill
              >
                {formatActivityActor(entry.actorType)}
              </Badge>
              <Text className="text-sm text-dimmed">·</Text>
              <Badge
                variant={getBookingStateVariant(entry.toState)}
                size="sm"
                pill
              >
                {getBookingStateLabel(entry.toState)}
              </Badge>
              {entry.fromState ? (
                <Text className="text-sm text-dimmed">
                  from {getBookingStateLabel(entry.fromState)}
                </Text>
              ) : null}
            </div>
          </div>
          <time
            dateTime={new Date(entry.createdAt).toISOString()}
            className="shrink-0 text-xs text-dimmed"
          >
            {formatActivityTimestamp(entry.createdAt, timeZone)}
          </time>
        </div>
        {entry.reason ? (
          <div className="mt-3 rounded-lg border border-border/70 bg-accent/50 px-3 py-2">
            <Text className="text-xs font-medium text-muted">Note</Text>
            <Text className="mt-1 break-words text-sm text-muted">
              {entry.reason}
            </Text>
          </div>
        ) : null}
        {showActorId && entry.actorId ? (
          <Text className="mt-2 break-all font-mono text-xs text-dimmed">
            Actor: {entry.actorId}
          </Text>
        ) : null}
      </div>
    </li>
  );
}

function getActivityActionLabel(state: string) {
  const labels: Record<string, string> = {
    awaiting_participant_confirmation: "Invite participants",
    awaiting_tutor_review: "Submit booking",
    awaiting_reconfirmation: "Request reconfirmation",
    awaiting_admin_room_approval: "Request room assignment",
    confirmed: "Approve booking",
    scheduled: "Schedule session",
    reschedule_proposed: "Propose reschedule",
    completed: "Complete session",
    declined: "Decline booking",
    cancelled: "Cancel booking",
    late_cancelled: "Late-cancel booking",
    no_show: "Mark no-show",
    expired: "Expire booking",
  };
  return labels[state] ?? "Update booking";
}

function formatActivityActor(actorType: string) {
  return actorType.charAt(0).toUpperCase() + actorType.slice(1);
}

function getActivityActorVariant(
  actorType: string,
): "primary" | "secondary" | "tertiary" | "info" | "warning" {
  if (actorType === "tutor") return "info";
  if (actorType === "admin") return "warning";
  if (actorType === "system") return "tertiary";
  return "secondary";
}

function getActivityIconVariant(
  state: string,
):
  | "success-subtle"
  | "danger-subtle"
  | "warning-subtle"
  | "info-subtle"
  | "secondary-subtle" {
  if (["confirmed", "completed"].includes(state)) {
    return "success-subtle";
  }
  if (
    ["declined", "cancelled", "late_cancelled", "no_show", "expired"].includes(
      state,
    )
  ) {
    return "danger-subtle";
  }
  if (state.startsWith("awaiting") || state === "reschedule_proposed") {
    return "warning-subtle";
  }
  if (state === "scheduled") return "info-subtle";
  return "secondary-subtle";
}

function getActivityIcon(state: string) {
  switch (state) {
    case "awaiting_participant_confirmation":
      return <IconUserPlus />;
    case "awaiting_tutor_review":
      return <IconSend />;
    case "awaiting_reconfirmation":
      return <IconUserCheck />;
    case "awaiting_admin_room_approval":
      return <IconMapPin />;
    case "confirmed":
      return <IconUserCheck />;
    case "scheduled":
      return <IconCalendarCheck />;
    case "reschedule_proposed":
      return <IconCalendarClock />;
    case "completed":
      return <IconCheck />;
    case "declined":
    case "cancelled":
    case "late_cancelled":
      return <IconX />;
    case "no_show":
      return <IconAlertTriangle />;
    case "expired":
      return <IconClock />;
    default:
      return <IconClock />;
  }
}

function formatActivityTimestamp(value: string | Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));
}

function MeetingStatusPopover({
  bookingState,
  meetingStatus,
  providerStatus,
  meetingUrl,
  canSetManualLink = false,
  onSetManualLink,
  manualLinkPending = false,
}: {
  bookingState: string;
  meetingStatus: string;
  providerStatus?: string | null;
  meetingUrl?: string | null;
  canSetManualLink?: boolean;
  onSetManualLink?: () => void;
  manualLinkPending?: boolean;
}) {
  const requiresAttention =
    !meetingUrl && (meetingStatus === "failed" || providerStatus === "manual");
  const title = getMeetingStatusTitle({
    bookingState,
    meetingStatus,
    providerStatus,
    meetingUrl,
  });
  const description = getMeetingStatusDescription({
    bookingState,
    meetingStatus,
    providerStatus,
    meetingUrl,
  });
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <InfoPreview
        title={title}
        description={description}
        tone={meetingUrl ? "success" : requiresAttention ? "warning" : "info"}
        label={`About meeting status: ${title}`}
      >
        {meetingUrl ? (
          <Button
            render={
              <a
                href={meetingUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="Open meeting room"
              />
            }
            nativeButton={false}
            variant="tertiary"
            size="xs"
            block
          >
            <IconDeviceLaptop aria-hidden="true" />
            Open meeting room
            <IconArrowUpRight aria-hidden="true" />
          </Button>
        ) : meetingStatus === "failed" ? (
          <Badge variant="warning" size="sm" pill>
            Retrying automatically
          </Badge>
        ) : providerStatus === "manual" ? (
          <Badge variant="warning" size="sm" pill>
            Manual link needed
          </Badge>
        ) : null}
      </InfoPreview>
      {canSetManualLink && onSetManualLink ? (
        <Button
          variant="outline"
          size="xs"
          className="whitespace-nowrap"
          onClick={onSetManualLink}
          progress={manualLinkPending}
          disabled={manualLinkPending}
        >
          <IconLink aria-hidden="true" />
          {meetingUrl ? "Replace link" : "Add meeting link"}
        </Button>
      ) : null}
    </div>
  );
}

function getMeetingStatusTitle({
  bookingState,
  meetingStatus,
  providerStatus,
  meetingUrl,
}: {
  bookingState: string;
  meetingStatus: string;
  providerStatus?: string | null;
  meetingUrl?: string | null;
}) {
  if (meetingUrl) return "Meeting room available";
  if (meetingStatus === "failed") {
    return "Meeting link creation needs attention";
  }
  if (providerStatus === "manual") return "Meeting link pending manual setup";
  if (bookingState === "confirmed") return "Preparing your meeting link";
  return "Meeting link will appear here";
}

function getMeetingStatusDescription({
  bookingState,
  meetingStatus,
  providerStatus,
  meetingUrl,
}: {
  bookingState: string;
  meetingStatus: string;
  providerStatus?: string | null;
  meetingUrl?: string | null;
}) {
  if (meetingUrl) {
    return "The meeting room is available for this session.";
  }
  if (meetingStatus === "failed") {
    return "Google Meet creation failed. The system will retry automatically every 5 minutes, then let the tutor or an admin add a manual link if needed.";
  }
  if (providerStatus === "manual") {
    return "A tutor or admin needs to add a meeting URL before the session. This can happen when the automatic meeting provider is unavailable.";
  }
  if (bookingState === "confirmed") {
    return "The booking is confirmed and the link is being generated. This page refreshes automatically while it is being prepared.";
  }
  return "The link is generated after the tutor accepts the booking and all required confirmations are complete.";
}

function DetailField({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <IconBox variant="tertiary" size="md">
        {icon}
      </IconBox>
      <div>
        <Text className="text-sm text-muted">{label}</Text>
        <Text className="font-medium text-base/5">{value}</Text>
      </div>
    </div>
  );
}

function ReviewMeta({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <IconBox variant="primary-subtle" size="sm" aria-hidden="true">
        {icon}
      </IconBox>
      <span>
        <Text className="text-sm text-muted">{label}</Text>
        <Text className="text-sm font-medium">{value}</Text>
      </span>
    </div>
  );
}

function SummaryRow({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <Text className="text-muted">{label}</Text>
      <Text className="font-medium">{value}</Text>
    </div>
  );
}
