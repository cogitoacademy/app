import {
  adminProcedure,
  protectedProcedure,
  studentProcedure,
  tutorProcedure,
  verifiedStudentProcedure,
} from "../../procedures";
import {
  createSoloInput,
  createGroupInput,
  createSeriesInput,
  createGroupSeriesInput,
  getBookingInput,
  listMineInput,
  listSessionsInput,
  bookingActionInput,
  cancelBookingInput,
  declineBookingInput,
  confirmInviteInput,
  declineInviteInput,
  withdrawInviteInput,
  reconfirmInput,
  withdrawInput,
  proposeRescheduleInput,
  completeSessionInput,
  adminSubmitCompletionReportInput,
  listCompletionFeedbackInput,
  setMeetingLinkInput,
  markAttendanceInput,
  markParticipantNoShowInput,
  cancelSessionInput,
  acceptRescheduleInput,
  rejectRescheduleInput,
  addSessionNoteInput,
  getSessionNotesInput,
} from "./booking.types";
import type { BookingHandler, TutorActionsHandler } from "./booking.handler";
import { z } from "zod";

export function createBookingRouter(handler: BookingHandler) {
  return {
    listReportSessions: protectedProcedure
      .route({
        method: "POST",
        path: "/booking/report-sessions",
        tags: ["Bookings"],
        summary: "List past private sessions for report authoring",
      })
      .input(z.object({}).strict())
      .handler(handler.listReportSessions),
    createSolo: verifiedStudentProcedure
      .route({
        method: "POST",
        path: "/booking/solo/create",
        tags: ["Bookings"],
        summary: "Create a solo booking",
        description:
          "Creates a solo booking request and holds Marks (requires a verified email)",
      })
      .input(createSoloInput)
      .handler(handler.createSolo),

    get: protectedProcedure
      .route({
        method: "POST",
        path: "/booking/get",
        tags: ["Bookings"],
        summary: "Get booking details",
        description: "Returns a booking with participants and history",
      })
      .input(getBookingInput)
      .handler(handler.get),

    getRescheduleAvailability: protectedProcedure
      .route({
        method: "POST",
        path: "/booking/reschedule/availability",
        tags: ["Bookings"],
        summary: "List tutor availability for rescheduling",
        description:
          "Returns active tutor availability to booking participants",
      })
      .input(getBookingInput)
      .handler(handler.getRescheduleAvailability),

    listMine: protectedProcedure
      .route({
        method: "POST",
        path: "/booking/list-mine",
        tags: ["Bookings"],
        summary: "List accessible bookings",
        description:
          "Returns bookings related to the signed-in user; admins receive the full booking set",
      })
      .input(listMineInput)
      .handler(handler.listMine),

    cancel: studentProcedure
      .route({
        method: "POST",
        path: "/booking/cancel",
        tags: ["Bookings"],
        summary: "Cancel booking",
        description: "Cancels a booking, releases held Marks if applicable",
      })
      .input(cancelBookingInput)
      .handler(handler.cancel),

    acceptReschedule: protectedProcedure
      .route({
        method: "POST",
        path: "/booking/reschedule/accept",
        tags: ["Bookings"],
        summary: "Accept reschedule",
        description: "A required tutor or student accepts the active proposal",
      })
      .input(acceptRescheduleInput)
      .handler(handler.acceptReschedule),

    rejectReschedule: protectedProcedure
      .route({
        method: "POST",
        path: "/booking/reschedule/reject",
        tags: ["Bookings"],
        summary: "Reject reschedule",
        description: "A required tutor or student rejects the active proposal",
      })
      .input(rejectRescheduleInput)
      .handler(handler.rejectReschedule),

    cancelSession: studentProcedure
      .route({
        method: "POST",
        path: "/booking/session/cancel",
        tags: ["Bookings"],
        summary: "Cancel series session",
        description:
          "Student cancels an individual series session before start; at least 24h before start returns the hold less 20%",
      })
      .input(cancelSessionInput)
      .handler(handler.cancelSession),

    addSessionNote: protectedProcedure
      .route({
        method: "POST",
        path: "/booking/session-note/add",
        tags: ["Bookings"],
        summary: "Add session note",
        description:
          "Tutor or student adds a note to a completed session (sanitized)",
      })
      .input(addSessionNoteInput)
      .handler(handler.addSessionNote),

    getSessionNotes: protectedProcedure
      .route({
        method: "POST",
        path: "/booking/session-note/list",
        tags: ["Bookings"],
        summary: "Get session notes",
        description: "Tutor or student lists notes for a completed session",
      })
      .input(getSessionNotesInput)
      .handler(handler.getSessionNotes),

    listCompletionFeedback: protectedProcedure
      .route({
        method: "POST",
        path: "/booking/completion-feedback/list",
        tags: ["Bookings"],
        summary: "List completion feedback",
        description:
          "Assigned tutors and admins read authorized completion feedback; students see only delivered reports for seats with a matching chargeable ledger deduction.",
      })
      .input(listCompletionFeedbackInput)
      .handler(handler.listCompletionFeedback),

    listCompletionFeedbackHistory: adminProcedure
      .route({
        method: "POST",
        path: "/booking/admin/completion-feedback/history",
        tags: ["Admin", "Bookings"],
        summary: "List session report audit history",
        description:
          "Returns immutable report versions, actors, delivery confirmations, and admin reasons for a booking",
      })
      .input(listCompletionFeedbackInput)
      .handler(handler.listCompletionFeedbackHistory),

    submitAdminCompletionReport: adminProcedure
      .route({
        method: "POST",
        path: "/booking/admin/completion-report/submit",
        tags: ["Admin", "Bookings"],
        summary: "Submit or correct a session report",
        description:
          "Submits or corrects a delivered on-demand session report on behalf of its assigned tutor",
      })
      .input(adminSubmitCompletionReportInput)
      .handler(handler.submitAdminCompletionReport),

    createGroup: verifiedStudentProcedure
      .route({
        method: "POST",
        path: "/booking/group/create",
        tags: ["Bookings"],
        summary: "Create a group booking",
        description:
          "Creates a group booking, holds proposer Marks, invites participants (requires a verified email)",
      })
      .input(createGroupInput)
      .handler(handler.createGroup),

    createSeries: verifiedStudentProcedure
      .route({
        method: "POST",
        path: "/booking/series/create",
        tags: ["Bookings"],
        summary: "Create a series booking",
        description:
          "Creates a multi-session series booking (2-4 sessions, requires a verified email)",
      })
      .input(createSeriesInput)
      .handler(handler.createSeries),

    createGroupSeries: verifiedStudentProcedure
      .route({
        method: "POST",
        path: "/booking/group-series/create",
        tags: ["Bookings"],
        summary: "Create a group series booking",
        description:
          "Creates a multi-session group series (FR-20): the proposer holds the full package up front and invitees accept the whole series (requires a verified email)",
      })
      .input(createGroupSeriesInput)
      .handler(handler.createGroupSeries),

    confirmInvite: verifiedStudentProcedure
      .route({
        method: "POST",
        path: "/booking/invite/confirm",
        tags: ["Bookings"],
        summary: "Confirm group invite",
        description: "Invitee confirms participation and holds Marks",
      })
      .input(confirmInviteInput)
      .handler(handler.confirmInvite),

    declineInvite: studentProcedure
      .route({
        method: "POST",
        path: "/booking/invite/decline",
        tags: ["Bookings"],
        summary: "Decline group invite",
        description: "Invitee declines participation",
      })
      .input(declineInviteInput)
      .handler(handler.declineInvite),

    withdrawInvite: studentProcedure
      .route({
        method: "POST",
        path: "/booking/invite/withdraw",
        tags: ["Bookings"],
        summary: "Withdraw a group invitation",
        description:
          "The booking proposer withdraws one pending invite before confirmation",
      })
      .input(withdrawInviteInput)
      .handler(handler.withdrawInvite),

    reconfirm: verifiedStudentProcedure
      .route({
        method: "POST",
        path: "/booking/reconfirm",
        tags: ["Bookings"],
        summary: "Reconfirm after repricing",
        description: "Participant accepts or rejects new price after repricing",
      })
      .input(reconfirmInput)
      .handler(handler.reconfirm),

    withdraw: studentProcedure
      .route({
        method: "POST",
        path: "/booking/withdraw",
        tags: ["Bookings"],
        summary: "Withdraw from booking",
        description:
          "Participant withdraws before start; at least 24h before start returns held Marks less 20%, inside 24h forfeits them",
      })
      .input(withdrawInput)
      .handler(handler.withdraw),

    listSessions: protectedProcedure
      .route({
        method: "POST",
        path: "/booking/sessions/list",
        tags: ["Bookings"],
        summary: "List series sessions",
        description: "Returns child sessions for a series booking",
      })
      .input(listSessionsInput)
      .handler(handler.listSessions),

    proposeReschedule: studentProcedure
      .route({
        method: "POST",
        path: "/booking/reschedule/propose",
        tags: ["Bookings"],
        summary: "Propose a new booking time",
        description:
          "Booking proposer creates or counters a reschedule proposal",
      })
      .input(proposeRescheduleInput)
      .handler(handler.proposeReschedule),
  };
}

export function createTutorActionsRouter(handler: TutorActionsHandler) {
  return {
    listBookings: tutorProcedure
      .route({
        method: "POST",
        path: "/tutor/booking/list",
        tags: ["Tutor", "Bookings"],
        summary: "List assigned bookings",
        description: "Returns bookings assigned to the signed-in tutor",
      })
      .input(listMineInput)
      .handler(handler.listBookings),

    proposeReschedule: tutorProcedure
      .route({
        method: "POST",
        path: "/tutor/booking/reschedule/propose",
        tags: ["Tutor", "Bookings"],
        summary: "Propose reschedule",
        description: "Tutor proposes a new slot for an existing booking",
      })
      .input(proposeRescheduleInput)
      .handler(handler.proposeReschedule),

    acceptBooking: tutorProcedure
      .route({
        method: "POST",
        path: "/tutor/booking/accept",
        tags: ["Tutor", "Bookings"],
        summary: "Accept booking",
        description: "Tutor accepts a solo booking; online goes scheduled",
      })
      .input(bookingActionInput)
      .handler(handler.acceptBooking),

    declineBooking: tutorProcedure
      .route({
        method: "POST",
        path: "/tutor/booking/decline",
        tags: ["Tutor", "Bookings"],
        summary: "Decline booking",
        description: "Tutor declines a booking and releases held Marks",
      })
      .input(declineBookingInput)
      .handler(handler.declineBooking),

    completeSession: tutorProcedure
      .route({
        method: "POST",
        path: "/tutor/booking/complete",
        tags: ["Tutor", "Bookings"],
        summary: "Complete session",
        description:
          "Tutor marks a scheduled session as completed with required feedback (discussion, strengths, improvements)",
      })
      .input(completeSessionInput)
      .handler(handler.completeSession),

    setMeetingLink: tutorProcedure
      .route({
        method: "POST",
        path: "/tutor/booking/set-meeting-link",
        tags: ["Tutor", "Bookings"],
        summary: "Set a manual meeting link",
        description:
          "Tutor adds a valid meeting URL when automatic meeting setup is unavailable",
      })
      .input(setMeetingLinkInput)
      .handler(handler.setMeetingLink),

    markAttendance: tutorProcedure
      .route({
        method: "POST",
        path: "/tutor/booking/mark-attendance",
        tags: ["Tutor", "Bookings"],
        summary: "Mark tutor attendance",
        description:
          "Tutor marks themselves present or late for a scheduled booking. Marks attendance so the lateness auto-cancel job skips the booking.",
      })
      .input(markAttendanceInput)
      .handler(handler.markAttendance),

    markParticipantNoShow: tutorProcedure
      .route({
        method: "POST",
        path: "/tutor/booking/mark-participant-no-show",
        tags: ["Tutor", "Bookings"],
        summary: "Mark a participant as no-show",
        description:
          "Tutor marks a participant as no-show for a session 15 minutes after it starts; their session hold is forfeited (U5/TC-30)",
      })
      .input(markParticipantNoShowInput)
      .handler(handler.markParticipantNoShow),
  };
}
