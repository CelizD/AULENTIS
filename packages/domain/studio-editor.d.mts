import type { StudioField, StudioContext, StudioValue } from "./studio.mjs";
export type StudioCondition = {
  sourceKey: string;
  operator: "equals" | "notEquals";
  value: string | number | boolean;
};
export type StudioDraftRow = {
  field: StudioField;
  visibleWhen?: StudioCondition;
};
export type StudioSection = {
  key: string;
  label: string;
  fields: StudioDraftRow[];
};
export type StudioDraft = {
  contractVersion: 1;
  entityId: string;
  name: string;
  sections: StudioSection[];
};
export const STUDIO_DRAFT_LIMITS: Readonly<{ sections: number; bytes: number }>;
export function validateStudioDraft(
  input: unknown,
  context: StudioContext,
): StudioDraft;
export function previewStudioDraft(
  input: unknown,
  raw: unknown,
  context: StudioContext,
): {
  visibleKeys: string[];
  values: Record<string, StudioValue>;
  errors: Record<string, string>;
};
