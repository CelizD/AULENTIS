import type { StudioDraft } from "../../domain/studio-editor.mjs";
export interface StudioRecord {
  record_id: string;
  revision: number;
  schema_revision: number;
  values_json: Record<string, unknown>;
  deleted: boolean;
  created_at: string;
  actor_subject: string;
}
export interface RecordDetail {
  current: StudioRecord;
  writableFields: string[];
  canDelete: boolean;
  schema: StudioDraft;
  history: StudioRecord[];
  nextBefore: number | null;
}
export interface RecordList {
  schema: StudioDraft;
  schemaRevision: number;
  active: boolean;
  canCreate: boolean;
  canExport: boolean;
  items: StudioRecord[];
  nextAfter: string | null;
  view: string;
  groupField: string | null;
  groups: { key: string; label: string; items: StudioRecord[] }[];
}
