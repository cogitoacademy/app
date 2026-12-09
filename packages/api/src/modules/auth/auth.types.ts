import { z } from "zod";

const nonBlankString = z
  .string()
  .max(255)
  .refine((val) => val.trim() !== "", "Cannot be blank");

export const updateProfileInput = z.object({
  phoneNumber: nonBlankString.optional(),
  schoolName: nonBlankString.optional(),
  gradeLevel: nonBlankString.optional(),
  parentName: nonBlankString.optional(),
  parentPhone: nonBlankString.optional(),
  parentEmail: z
    .string()
    .email()
    .max(320)
    .refine((val) => val.trim() !== "", "Cannot be blank")
    .optional(),
  allowContactRequests: z.boolean().optional(),
});

export const searchStudentsInput = z.object({
  query: z.string().trim().min(2).max(100),
  limit: z.number().int().min(1).max(10).default(5),
});

export const deleteAccountInput = z.object({
  confirmEmail: z.string().trim().email().max(320),
  // Required when the account has an email/password credential; Google-only
  // accounts confirm with the email address instead.
  password: z.string().min(1).max(128).optional(),
});
