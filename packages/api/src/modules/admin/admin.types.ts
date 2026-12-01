import { z } from "zod";
import { v3EconomyConfigSchema } from "../pricing/v3-economy.config";
import { externalHttpUrl } from "../../lib/url-schema";

export const adminPreviewV3EconomyInput = z
  .object({
    values: v3EconomyConfigSchema,
    exactMarks: z.number().int().min(1).max(1_000_000).optional(),
  })
  .strict();

export const adminSaveV3EconomyInput = z
  .object({
    expectedVersion: z.number().int().min(0).max(2_000_000_000),
    values: v3EconomyConfigSchema,
    reason: z.string().trim().min(1).max(2000),
  })
  .strict();

const dashboardDateKey = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    );
  }, "invalid calendar date");

export const dashboardAnalyticsInput = z
  .object({
    period: z.enum(["7d", "30d", "90d"]).optional(),
    dateFrom: dashboardDateKey.optional(),
    dateTo: dashboardDateKey.optional(),
  })
  .superRefine((input, context) => {
    const hasCustomDate =
      input.dateFrom !== undefined || input.dateTo !== undefined;
    if (hasCustomDate && (!input.dateFrom || !input.dateTo)) {
      context.addIssue({
        code: "custom",
        message: "dateFrom and dateTo must be provided together",
      });
      return;
    }
    if (hasCustomDate && input.period) {
      context.addIssue({
        code: "custom",
        message: "period cannot be combined with a custom date range",
      });
      return;
    }
    if (!input.dateFrom || !input.dateTo) return;
    const from = new Date(`${input.dateFrom}T00:00:00Z`);
    const to = new Date(`${input.dateTo}T00:00:00Z`);
    const rangeDays =
      Math.floor((to.getTime() - from.getTime()) / 86_400_000) + 1;
    if (rangeDays < 1 || rangeDays > 366) {
      context.addIssue({
        code: "custom",
        message: "date range must be between 1 and 366 days",
      });
    }
  })
  .optional();

export const listUsersInput = z
  .object({
    limit: z.number().min(1).max(100).default(50),
    offset: z.number().min(0).default(0),
    query: z.string().trim().max(100).optional(),
    role: z.enum(["student", "tutor", "admin"]).optional(),
  })
  .optional();

export const adminSearchUsersInput = z.object({
  query: z.string().trim().min(2).max(100),
  limit: z.number().int().min(1).max(20).default(10),
  role: z.enum(["student", "tutor", "admin"]).optional(),
});

export const setRoleInput = z.object({
  userId: z.string().max(100),
  role: z.enum(["student", "tutor", "admin"]),
  expectedRole: z.enum(["student", "tutor", "admin"]),
});

export const grantAdminInput = z.object({
  email: z.string().trim().email().max(320),
});

export const revokeAdminInput = z.object({
  userId: z.string().min(1).max(100),
});

export const adminGetWalletInput = z.object({
  userId: z.string().max(100),
});

export const adminGetTutorPayoutsInput = z.object({
  tutorId: z.string().max(100),
  dateFrom: z.string().max(100).optional(),
  dateTo: z.string().max(100).optional(),
});

export const adminGetTutorPayoutReportInput = z
  .object({
    dateFrom: z.string().max(100).optional(),
    dateTo: z.string().max(100).optional(),
  })
  .optional();

export const adminGetPendingTutorPayoutsInput = z.object({
  tutorId: z.string().max(100),
});

export const adminPreviewTutorPayoutInput = z.object({
  tutorId: z.string().min(1).max(100),
  sourceKeys: z.array(z.string().min(1).max(255)).min(1).max(500),
});

export const adminPrepareTutorPayoutInput = adminPreviewTutorPayoutInput.extend(
  {
    previewVersion: z.string().regex(/^[a-f0-9]{64}$/),
    operationId: z.string().uuid(),
  },
);

export const adminRecordTutorPayoutTransferInput = z.object({
  payoutId: z.string().uuid(),
  previewVersion: z.string().regex(/^[a-f0-9]{64}$/),
  actualAmountIdr: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  paidAt: z.string().min(1).max(100),
  reference: z.string().trim().max(255).optional(),
  proofUrl: externalHttpUrl.optional(),
});

export const adminVoidTutorPayoutInput = z.object({
  payoutId: z.string().uuid(),
  reason: z.string().trim().min(1).max(2000),
});

export const adminResolveTutorPayoutReconciliationInput = z.object({
  payoutId: z.string().uuid(),
  reason: z.string().trim().min(1).max(2000),
});

export const adminUpdateTutorTaxConfigInput = z.object({
  expectedVersion: z.number().int().min(0).max(2_000_000_000),
  nikNpwpRateBps: z.number().int().min(0).max(10_000),
  nikOnlyRateBps: z.number().int().min(0).max(10_000),
  missingRateBps: z.number().int().min(0).max(10_000),
  reason: z.string().trim().min(1).max(2000),
});

export const adminSetTutorTaxRateOverrideInput = z.object({
  tutorId: z.string().min(1).max(100),
  rateBps: z.number().int().min(0).max(10_000).nullable(),
  reason: z.string().trim().min(1).max(2000),
});

export const adminGetTutorPayoutAllocationsInput = z.object({
  payoutId: z.string().uuid(),
});

export const adminListLedgerEntriesInput = z.object({
  walletId: z.string().max(100).optional(),
  userId: z.string().max(100).optional(),
  limit: z.number().min(1).max(100).optional(),
  cursor: z.string().max(100).optional(),
  bookingId: z.string().max(100).optional(),
  entryType: z
    .enum([
      "credit",
      "hold",
      "release",
      "deduct",
      "compensate_credit",
      "compensate_deduct",
    ])
    .optional(),
  dateFrom: z.string().max(100).optional(),
  dateTo: z.string().max(100).optional(),
});

export const adminActivateV3EconomyInput = z
  .object({
    version: z.number().int().min(1).max(2_000_000_000),
    expectedActiveRevision: z
      .number()
      .int()
      .min(1)
      .max(2_000_000_000)
      .nullable(),
    reason: z.string().trim().min(1).max(2000),
  })
  .strict();
