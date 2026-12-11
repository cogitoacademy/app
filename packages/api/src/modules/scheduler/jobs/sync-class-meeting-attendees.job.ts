import type { Queue } from "bullmq";
import { traceJobData } from "../../../lib/trace";
import { JOB_RETENTION } from "../scheduler.service";

const JOB_NAME = "sync-class-meeting-attendees";
const REPEAT_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Registers the repeatable job that reconciles Google Calendar guests for
 * upcoming class sessions with the tutor and currently funded students.
 *
 * Enrollment changes after publication, so the guest list cannot be final at
 * event-creation time. The provider skips Calendar writes when the list is
 * unchanged, which keeps Google invite emails deduplicated.
 *
 * @param queue - the BullMQ queue to register the repeatable job on
 */
export async function scheduleSyncClassMeetingAttendees(
  queue: Queue,
): Promise<void> {
  await queue.upsertJobScheduler(
    JOB_NAME,
    { every: REPEAT_INTERVAL_MS },
    {
      name: JOB_NAME,
      data: traceJobData(),
      opts: {
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
        ...JOB_RETENTION,
      },
    },
  );
}
