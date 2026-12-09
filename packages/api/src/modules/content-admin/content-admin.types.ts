import { z } from "zod";

const prose = z
  .string()
  .trim()
  .max(20000, "Description is too long")
  .nullable();
const optionalLabel = z
  .string()
  .trim()
  .max(500, "This text is too long")
  .nullable();
const instant = z.iso.datetime({ offset: true });

function isHttpLink(value: string) {
  try {
    const url = new URL(value);
    return (
      ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

const link = z
  .url("Enter a full web address starting with http:// or https://")
  .max(2000, "The link is too long")
  .refine(
    isHttpLink,
    "Enter a full web address starting with http:// or https://",
  )
  .nullable();
export const resourceFields = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Enter a title")
      .max(500, "The title is too long"),
    description: prose,
    category: z
      .string()
      .trim()
      .min(1, "Enter a resource category")
      .max(100, "The category is too long"),
    fileId: z
      .string()
      .min(1, "Upload a PDF before saving")
      .max(200, "The file reference is too long"),
    isActive: z.boolean(),
    sortOrder: z.number().int().min(0).max(100000).default(0),
  })
  .strict();
export const eventFields = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Enter a title")
      .max(500, "The title is too long"),
    description: prose,
    location: optionalLabel,
    startDate: instant,
    endDate: instant,
    categoryIds: z
      .array(z.string().min(1).max(200))
      .max(50, "Choose up to 50 competition types")
      .refine(
        (v) => new Set(v).size === v.length,
        "Choose each competition type only once",
      ),
    educationLevels: z
      .array(z.enum(["sd", "smp", "sma", "mahasiswa"]))
      .max(4, "Choose up to four education levels"),
    scale: z.enum(["international", "national"]).nullable(),
    organizer: optionalLabel,
    registrationDeadline: instant.nullable(),
    registrationLink: link,
    socialMediaLink: link,
    isActive: z.boolean(),
    sortOrder: z.number().int().min(0).max(100000).default(0),
  })
  .strict()
  .refine((v) => Date.parse(v.endDate) >= Date.parse(v.startDate), {
    message: "The end date must be on or after the start date",
    path: ["endDate"],
  });
export const kindInput = z
  .object({ kind: z.enum(["resource", "event"]) })
  .strict();
const payload = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("resource"), values: resourceFields }),
  z.object({ kind: z.literal("event"), values: eventFields }),
]);
export const createContentInput = z
  .object({
    entry: payload,
    reason: z.string().trim().min(3).max(600).optional(),
  })
  .strict();
export const updateContentInput = createContentInput.extend({
  id: z.string().min(1).max(200),
  expectedVersion: z.number().int().positive(),
});
export const deleteContentInput = kindInput.extend({
  id: z.string().min(1).max(200),
  expectedVersion: z.number().int().positive(),
  reason: z.string().trim().min(3).max(600).optional(),
});
export const uploadPdfInput = z
  .object({
    fileName: z.string().trim().min(1).max(200),
    base64: z
      .string()
      .min(1)
      .max(6990508)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
  })
  .strict();
export type ContentEntry = z.infer<typeof createContentInput>["entry"];
export type ContentKind = z.infer<typeof kindInput>["kind"];
