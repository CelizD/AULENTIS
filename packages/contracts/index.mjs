import { z } from "zod";
export const identifier = z.uuid();
export const instant = z.iso.datetime();
export const money = z.strictObject({
  amountMinor: z.number().int().safe(),
  currency: z
    .string()
    .refine(
      (value) => Intl.supportedValuesOf("currency").includes(value),
      "Unsupported currency",
    ),
});
export const pagination = z.strictObject({
  limit: z.number().int().min(1).max(100).default(25),
  cursor: z.string().min(1).max(512).optional(),
});
export const idempotencyKey = z.string().regex(/^[A-Za-z0-9._:-]{16,128}$/);
export const event = z.strictObject({
  id: identifier,
  type: z.string().regex(/^[a-z][a-z0-9.]{1,79}$/),
  version: z.literal(1),
  occurredAt: instant,
  requestId: identifier,
});
export const errorEnvelope = z.strictObject({
  code: z.enum(["INVALID_REQUEST", "NOT_FOUND", "UNAVAILABLE", "INTERNAL"]),
  message: z.string().max(120),
  requestId: identifier,
});
export const health = z.strictObject({
  status: z.enum(["ok", "unavailable"]),
  requestId: identifier,
});
