export type StudioCurrency = "MXN" | "USD";
export type StudioFieldType = "text" | "integer" | "decimal" | "money" | "date" | "boolean" | "enum" | "relation" | "attachment";
type Base = { key: string; label: string; required: boolean };
export type StudioField = Base & (
  | {type:"text"; maxLength:number}
  | {type:"integer"; min:number; max:number}
  | {type:"decimal"; scale:number}
  | {type:"money"; currency:StudioCurrency}
  | {type:"date" | "boolean" | "attachment"}
  | {type:"enum"; options:{key:string;label:string}[]}
  | {type:"relation"; targetEntityId:string}
);
export type StudioSchema = {format:1;entityId:string;fields:StudioField[]};
export type Reference = {id:string;institutionId:string;authorized:boolean;active:boolean;entityId?:string};
export type StudioContext = {
  institutionId:string;
  resolveEntity:(id:string)=>Reference|null|undefined;
  resolveRecord?:(id:string)=>Reference|null|undefined;
  resolveAttachment?:(id:string)=>Reference|null|undefined;
};
export type StudioValue = string | number | boolean | null | {amountMinor:number;currency:StudioCurrency};
export const STUDIO_SCHEMA_FORMAT:1;
export const STUDIO_LIMITS: Readonly<Record<string,number>>;
export const FIELD_TYPES: readonly StudioFieldType[];
export class StudioError extends Error {
  constructor(code:string,path?:string);
  code:string;path:string;
}
export function validateStudioSchema(input:unknown,context:StudioContext):StudioSchema;
export function validateStudioRecord(schema:unknown,values:unknown,context:StudioContext):Record<string,StudioValue>;
