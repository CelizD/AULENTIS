export type StudioType =
  | "text"
  | "integer"
  | "decimal"
  | "money"
  | "date"
  | "boolean"
  | "enum"
  | "relation"
  | "attachment";
type Base<T extends StudioType> = {
  key: string;
  label: string;
  type: T;
  required: boolean;
};
type Bounds = { min?: number; max?: number };
export type StudioField =
  | (Base<"text"> & { maxLength: number })
  | (Base<"integer"> & Bounds)
  | (Base<"decimal"> & { precision: number; scale: number })
  | (Base<"money"> & Bounds & { currency: "MXN" | "USD" })
  | Base<"date">
  | Base<"boolean">
  | (Base<"enum"> & { choices: { key: string; label: string }[] })
  | (Base<"relation"> & { targetEntityId: string })
  | (Base<"attachment"> & { maxBytes: number; mimeTypes: string[] });
export type StudioSchema = {
  contractVersion: 1;
  entityId: string;
  fields: StudioField[];
};
export type StudioValue =
  | string
  | number
  | boolean
  | null
  | { amountMinor: number; currency: "MXN" | "USD" };
export type StudioContext = {
  tenantId: string;
  resolveEntity?: (
    id: string,
  ) => { tenantId: string; entityId: string } | null | undefined;
  resolveRecord?: (
    entityId: string,
    id: string,
  ) => { tenantId: string; entityId: string; id: string } | null | undefined;
  resolveAttachment?: (
    id: string,
  ) =>
    | {
        tenantId: string;
        id: string;
        ready: boolean;
        sizeBytes: number;
        mimeType: string;
      }
    | null
    | undefined;
};
export const STUDIO_LIMITS: Readonly<{
  fields: number;
  key: number;
  label: number;
  text: number;
  choices: number;
  decimalPrecision: number;
  decimalScale: number;
  attachmentBytes: number;
}>;
export const STUDIO_TYPES: readonly StudioType[];
export class StudioValidationError extends Error {
  readonly code: string;
  readonly path: string;
  constructor(code: string, path: string);
}
export function validateStudioSchema(
  input: unknown,
  context: StudioContext,
): StudioSchema;
export function validateStudioRecord(
  schema: unknown,
  input: unknown,
  context: StudioContext,
): Record<string, StudioValue>;
