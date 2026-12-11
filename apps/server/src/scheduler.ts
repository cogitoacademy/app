import { env } from "@cogito-app/env/server";
import { log } from "@cogito-app/api/lib/logger";
import { checkSchedulerHealth } from "@cogito-app/api/lib/db-health";
import { getRedisClient } from "@cogito-app/api/lib/redis";
import { createSchedulerService } from "@cogito-app/api/modules/scheduler/scheduler.service";
import { scheduleBookingExpiryCheck } from "@cogito-app/api/modules/scheduler/jobs/expire-bookings.job";
import { scheduleHoldReleaseCheck } from "@cogito-app/api/modules/scheduler/jobs/release-holds.job";
import { scheduleCheckTutorLateness } from "@cogito-app/api/modules/scheduler/jobs/check-tutor-lateness.job";
import { scheduleSendNotificationEmail } from "@cogito-app/api/modules/scheduler/jobs/send-notification-email.job";
import { scheduleEscalateSupportTickets } from "@cogito-app/api/modules/scheduler/jobs/escalate-support-tickets.job";
import { scheduleRetryFailedMeetings } from "@cogito-app/api/modules/scheduler/jobs/retry-failed-meetings.job";
import { scheduleSyncClassMeetingAttendees } from "@cogito-app/api/modules/scheduler/jobs/sync-class-meeting-attendees.job";
import { scheduleReconcilePayments } from "@cogito-app/api/modules/scheduler/jobs/reconcile-payments.job";
import { scheduleClassEnrollmentCheck } from "@cogito-app/api/modules/scheduler/jobs/class-enrollment-check.job";
import { services } from "@cogito-app/api";
import { startOfficeOutboxScheduler } from "@cogito-app/api/modules/office/office-worker";
let officeScheduler: ReturnType<typeof startOfficeOutboxScheduler> = null;

let scheduler: ReturnType<typeof createSchedulerService> = null;

/**
 * Initializes the BullMQ scheduler and repeatable jobs when enabled.
 *
 * Fail-loud boot: when `SCHEDULER_ENABLED=true`, an unreachable Redis aborts
 * the boot (throws) instead of silently skipping the expiry/hold-release/email
 * jobs — a silently dead scheduler is worse than a failed deploy. When the
 * scheduler is disabled, the skip log remains (an ops decision, not a defect).
 *
 * @returns a promise resolving once the scheduler and repeatable jobs are registered
 */
export async function initScheduler(): Promise<void> {
  if (!env.SCHEDULER_ENABLED || !env.REDIS_URL) {
    log({
      level: "info",
      action: "scheduler_skip",
      message: "Scheduler disabled or REDIS_URL not configured",
    });
    return;
  }

  // Fail loud: ping the shared Redis before registering BullMQ workers. The
  // scheduler depends on Redis persistence; booting without it would leave the
  // booking-expiry / hold-release / email / SLA jobs silently dead.
  if ((await checkSchedulerHealth(getRedisClient())) !== "ok") {
    throw new Error(
      "Scheduler is enabled (SCHEDULER_ENABLED=true) but Redis is unreachable — aborting boot. Fix Redis or disable the scheduler.",
    );
  }

  scheduler = createSchedulerService(env.REDIS_URL!, {
    onExpireBookings: () => services.booking.expireBookings(),
    onReleaseHolds: () => services.booking.releaseExpiredHolds(),
    onCheckTutorLateness: () => services.booking.checkTutorLateness(),
    onSendNotificationEmail: () =>
      services.notification.dispatchQueuedEmails(50),
    onEscalateSupportTickets: () => services.support.escalatePastSlaTickets(),
    onRetryFailedMeetings: async () => {
      const [bookingResult, classResult] = await Promise.all([
        services.booking.retryFailedMeetings(),
        services.academyClass.retryFailedMeetings(),
      ]);
      return {
        succeeded: bookingResult.succeeded + classResult.succeeded,
        failed: bookingResult.failed + classResult.failed,
      };
    },
    onSyncClassMeetingAttendees: () =>
      services.academyClass.syncMeetingAttendees(),
    onReconcilePayments: () => services.payment.reconcilePendingPayments(50),
    onClassEnrollmentDueJobs: async () => {
      const classEnrollment = await services.classEnrollment.processDueJobs();
      const bookingReportReminders =
        await services.bookingReportReminders.processPendingReportReminders();
      return {
        ...classEnrollment,
        bookingReportRemindersQueued: bookingReportReminders.queued,
        bookingReportRemindersFailed: bookingReportReminders.failed,
      };
    },
  });
  officeScheduler = startOfficeOutboxScheduler(env.REDIS_URL!);
  await officeScheduler?.start();

  if (!scheduler) {
    log({
      level: "warn",
      action: "scheduler_init_failed",
      message: "Failed to initialize scheduler",
    });
    return;
  }

  await scheduleBookingExpiryCheck(scheduler.queue);
  await scheduleHoldReleaseCheck(scheduler.queue);
  await scheduleCheckTutorLateness(scheduler.queue);
  await scheduleSendNotificationEmail(scheduler.queue);
  await scheduleEscalateSupportTickets(scheduler.queue);
  await scheduleRetryFailedMeetings(scheduler.queue);
  await scheduleSyncClassMeetingAttendees(scheduler.queue);
  await scheduleReconcilePayments(scheduler.queue);
  await scheduleClassEnrollmentCheck(scheduler.queue);

  log({
    level: "info",
    action: "scheduler_initialized",
    message: "Scheduler initialized with repeatable jobs",
  });
}

const SHUTDOWN_TIMEOUT_MS = 10_000;

/**
 * Gracefully shuts down the scheduler worker and queue, forcing close on timeout.
 *
 * @returns a promise resolving once shutdown completes or the timeout forces close
 */
export async function shutdownScheduler(): Promise<void> {
  await officeScheduler?.close();
  if (!scheduler) return;

  log({
    level: "info",
    action: "scheduler_shutdown_start",
    message: "Shutting down scheduler...",
  });

  const forceExit = setTimeout(() => {
    log({
      level: "warn",
      action: "scheduler_shutdown_forced",
      message: `Scheduler shutdown timed out after ${SHUTDOWN_TIMEOUT_MS}ms, forcing close`,
    });
    scheduler!.worker.close(true).catch(() => {});
    scheduler!.queue.close().catch(() => {});
    scheduler!.dlqWorker.close(true).catch(() => {});
    scheduler!.dlqQueue.close().catch(() => {});
  }, SHUTDOWN_TIMEOUT_MS);

  try {
    await Promise.all([
      scheduler.worker.close(),
      scheduler.queue.close(),
      scheduler.dlqWorker.close(),
      scheduler.dlqQueue.close(),
    ]);
    clearTimeout(forceExit);
    log({
      level: "info",
      action: "scheduler_shutdown",
      message: "Scheduler shut down gracefully",
    });
  } catch (error) {
    clearTimeout(forceExit);
    log({
      level: "error",
      action: "scheduler_shutdown_error",
      error: { message: String(error) },
    });
  }
}
