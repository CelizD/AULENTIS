"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type ComponentPropsWithoutRef } from "react";

import { useLocale } from "./locale-context";

type ButtonProps = ComponentPropsWithoutRef<"button"> & { variant?: "default" | "primary" | "danger" };
export function Button({ variant = "default", type = "button", className = "", ...props }: ButtonProps) {
  return <button {...props} type={type} className={`ui-button ${variant === "primary" ? "primary" : variant === "danger" ? "ui-danger" : ""} ${className}`.trim()} />;
}

type FieldMeta = { label: string; hint?: string; error?: string };
function FieldFrame({ label, hint, error, id, required, children }: FieldMeta & { id: string; required?: boolean; children: ReactNode }) {
  return <div className="ui-field"><label htmlFor={id}>{label}{required && <span aria-hidden="true"> *</span>}</label>{children}
    {hint && <span className="muted" id={id + "-hint"}>{hint}</span>}
    {error && <span className="error" id={id + "-error"}>{error}</span>}
  </div>;
}
function describedBy(id: string, hint?: string, error?: string, existing?: string) {
  return [existing, hint && id + "-hint", error && id + "-error"].filter(Boolean).join(" ") || undefined;
}
type InputProps = FieldMeta & Omit<ComponentPropsWithoutRef<"input">, "aria-invalid">;
export function Field({ label, hint, error, id, required, "aria-describedby": description, ...props }: InputProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  return <FieldFrame {...{ label, hint, error, required }} id={fieldId}><input {...props} id={fieldId} required={required} aria-invalid={!!error} aria-describedby={describedBy(fieldId, hint, error, description)} /></FieldFrame>;
}
type SelectProps = FieldMeta & Omit<ComponentPropsWithoutRef<"select">, "aria-invalid" | "children"> & {
  options: readonly { value: string; label: string; disabled?: boolean }[];
};
export function SelectField({ label, hint, error, id, required, options, "aria-describedby": description, ...props }: SelectProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  return <FieldFrame {...{ label, hint, error, required }} id={fieldId}><select {...props} id={fieldId} required={required} aria-invalid={!!error} aria-describedby={describedBy(fieldId, hint, error, description)}>
    {options.map(option => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
  </select></FieldFrame>;
}

export function Notification({ kind = "info", children }: { kind?: "info" | "success" | "error" | "warning"; children: ReactNode }) {
  const {t}=useLocale();
  const names = { info: t("Información","Information"), success: t("Éxito","Success"), error: "Error", warning: t("Advertencia","Warning") };
  return <div role={kind === "error" ? "alert" : "status"} className={`ui-notification ui-${kind}`}><strong>{names[kind]}: </strong>{children}</div>;
}
export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="ui-state">{children}</p>;
}
export function LoadingState({ children }: { children?: ReactNode }) {
  const {t}=useLocale();
  return <p role="status" className="ui-state" aria-live="polite">{children ?? t("Cargando…","Loading…")}</p>;
}
export function ErrorState({ children, retry }: { children: ReactNode; retry?: () => void }) {
  const {t}=useLocale();
  return <div className="ui-state"><Notification kind="error">{children}</Notification>{retry && <Button onClick={retry}>{t("Reintentar","Retry")}</Button>}</div>;
}

export type Column<T> = { key: string; label: string; render: (row: T) => ReactNode };
export function DataTable<T>({ caption, columns, rows, rowKey, empty }: {
  caption: string; columns: readonly Column<T>[]; rows: readonly T[]; rowKey: (row: T) => string; empty?: string;
}) {
  const {t}=useLocale();
  return <div className="ui-table-scroll" role="region" aria-label={caption} tabIndex={0}>
    <table><caption>{caption}</caption><thead><tr>{columns.map(column => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={rowKey(row)}>{columns.map(column => <td key={column.key}>{column.render(row)}</td>)}</tr>)}</tbody>
    </table>{rows.length === 0 && <EmptyState>{empty ?? t("Sin registros","No records")}</EmptyState>}
  </div>;
}

export function Navigation<T extends string>({ label, items, active, onSelect }: { label: string; items: readonly { value: T; label: string; disabled?: boolean }[]; active: T; onSelect: (value: T) => void }) {
  return <nav aria-label={label}>{items.map(item => <Button key={item.value} disabled={item.disabled} aria-current={active === item.value ? "page" : undefined} className={active === item.value ? "active" : ""} onClick={() => onSelect(item.value)}>{item.label}</Button>)}</nav>;
}

export function Dialog({ open, title, description, onDismiss, children }: { open: boolean; title: string; description?: string; onDismiss: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    const initial = dialog.querySelector<HTMLElement>("[data-dialog-initial]") ?? dialog.querySelector<HTMLElement>("button");
    initial?.focus();
    return () => {
      if (dialog.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);
  return <dialog ref={ref} className="ui-dialog" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} onCancel={event => { event.preventDefault(); onDismiss(); }}>
    <h2 id={titleId}>{title}</h2>{description && <p id={descriptionId}>{description}</p>}
    {children}
  </dialog>;
}

export function ConfirmAction({ label, title, description, confirmLabel, cancelLabel, onConfirm, disabled = false }: {
  label: string; title: string; description: string; confirmLabel?: string; cancelLabel?: string; onConfirm: () => void; disabled?: boolean;
}) {
  const {t}=useLocale();
  const [open, setOpen] = useState(false);
  return <><Button variant="danger" disabled={disabled} onClick={() => setOpen(true)}>{label}</Button>
    <Dialog open={open} title={title} description={description} onDismiss={() => setOpen(false)}>
      <div className="row"><Button data-dialog-initial onClick={() => setOpen(false)}>{cancelLabel ?? t("Cancelar","Cancel")}</Button>
        <Button variant="danger" disabled={disabled} onClick={() => { setOpen(false); onConfirm(); }}>{confirmLabel ?? t("Confirmar","Confirm")}</Button></div>
    </Dialog></>;
}
