"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button, Field, SelectField, DataTable, LoadingState, ErrorState, type Column } from "./components";

import { useLocale } from "./locale-context";

export type CaptureField = {
  key: string;
  label: string;
  section?: string;
  required?: boolean;
  hint?: string;
  type?: "text" | "date";
  inputMode?: "text" | "decimal" | "numeric";
  options?: readonly { value: string; label: string; disabled?: boolean }[];
  validate: (value: string) => string | undefined;
};
type Values = Record<string, string>;
const own = (record: Values, key: string) => Object.hasOwn(record, key) ? record[key] : "";

export function CaptureForm({ fields, submitLabel, onSubmit, disabled = false, id, formatError = value => value }: {
  fields: readonly CaptureField[];
  submitLabel: string;
  onSubmit: (values: Values) => void | Promise<void>;
  disabled?: boolean;
  id?: string;
  formatError?: (message: string) => string;
}) {
  const {t}=useLocale();
  const generated = useId();
  const formId = id ?? generated;
  const form = useRef<HTMLFormElement>(null);
  const failure = useRef<HTMLParagraphElement>(null);
  const focusTarget = useRef<string | null>(null);
  const busy = useRef(false);
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Values>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    if (focusTarget.current !== null) {
      const target = form.current?.elements.namedItem(focusTarget.current);
      if (target instanceof HTMLElement) target.focus();
      focusTarget.current = null;
    } else if (submitError) failure.current?.focus();
  }, [errors, submitError]);
  const groups = new Map<string, CaptureField[]>();
  for (const field of fields) {
    const section = field.section ?? t("Datos","Data");
    const group = groups.get(section) ?? [];
    group.push(field);
    groups.set(section, group);
  }
  function change(key: string, value: string) {
    setValues(previous => ({ ...previous, [key]: value }));
    setErrors(previous => Object.fromEntries(Object.entries(previous).filter(([name]) => name !== key)));
    setSubmitError("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || busy.current) return;
    setSubmitError("");
    const entries = [...groups.values()].flat().flatMap(field => {
      const error = field.validate(own(values, field.key));
      return error ? [[field.key, error] as const] : [];
    });
    if (entries.length) {
      focusTarget.current = formId + "-" + entries[0][0];
      setErrors(Object.fromEntries(entries));
      return;
    }
    setErrors({});
    busy.current = true;
    setSubmitting(true);
    try {
      await onSubmit(Object.fromEntries(fields.map(field => [field.key, own(values, field.key)])));
      setValues({});
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : t("No se pudo guardar. Intenta nuevamente.","Could not save. Try again."));
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }
  return <form ref={form} id={formId} noValidate onSubmit={submit} aria-busy={submitting} className="ui-capture">
    {Object.keys(errors).length > 0 && <p role="alert" className="error">{t("Revisa los campos indicados","Review the indicated fields")} ({Object.keys(errors).length}).</p>}
    {submitError && <p ref={failure} tabIndex={-1} role="alert" className="error">{formatError(submitError)}</p>}
    {[...groups].map(([title, group], index) => <fieldset key={index} disabled={submitting} className="ui-fieldset">
      <legend>{title}</legend>
      <div className="fields">{group.map(field => {
        const controlId = formId + "-" + field.key;
        const props = { id: controlId, name: controlId, label: field.label, required: field.required, hint: field.hint, error: own(errors, field.key) ? formatError(own(errors, field.key)) : undefined, value: own(values, field.key) };
        return field.options
          ? <SelectField key={field.key} {...props} options={field.options} onChange={e => change(field.key, e.target.value)} />
          : <Field key={field.key} {...props} type={field.type ?? "text"} inputMode={field.inputMode} onChange={e => change(field.key, e.target.value)} />;
      })}</div>
    </fieldset>)}
    <Button variant="primary" type="submit" disabled={disabled || submitting}>{submitting ? t("Guardando…","Saving…") : submitLabel}</Button>
  </form>;
}

type TableState = { status: "ready" } | { status: "loading" } | { status: "error"; message: string; retry: () => void };
type TableFilter<T> = { value: string; label: string; matches: (row: T) => boolean };
type TableSort<T> = { value: string; label: string; compare: (a: T, b: T) => number };
const normalize = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es").trim();

export function RecordsTable<T>({ caption, columns, rows, rowKey, searchText, filters = [], sorts = [], state = { status: "ready" }, pageSize = 10, id }: {
  caption: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  searchText: (row: T) => string;
  filters?: readonly TableFilter<T>[];
  sorts?: readonly TableSort<T>[];
  state?: TableState;
  pageSize?: number;
  id?: string;
}) {
  const {t}=useLocale();
  const generated = useId();
  const tableId = id ?? generated;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("");
  const [page, setPage] = useState(1);
  const selectedFilter = filters.find(option => option.value === filter);
  const selectedSort = sorts.find(option => option.value === sort);
  const term = normalize(query);
  const matching = rows.filter(row => (!term || normalize(searchText(row)).includes(term)) && (!selectedFilter || selectedFilter.matches(row)));
  if (selectedSort) matching.sort(selectedSort.compare);
  const size = Number.isFinite(pageSize) ? Math.max(1, Math.min(100, Math.floor(pageSize))) : 10;
  const totalPages = Math.max(1, Math.ceil(matching.length / size));
  const currentPage = Math.min(page, totalPages);
  const visible = matching.slice((currentPage - 1) * size, currentPage * size);
  return <section id={tableId} aria-label={caption} aria-busy={state.status === "loading"} className="ui-records">
    <div className="fields">
      <Field id={tableId + "-search"} label={t("Buscar","Search")} type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} />
      {filters.length > 0 && <SelectField id={tableId + "-filter"} label={t("Filtro","Filter")} value={selectedFilter?.value ?? ""} options={[{ value: "", label: t("Todos","All") }, ...filters]} onChange={e => { setFilter(e.target.value); setPage(1); }} />}
      {sorts.length > 0 && <SelectField id={tableId + "-sort"} label={t("Orden","Sort")} value={selectedSort?.value ?? ""} options={[{ value: "", label: t("Original","Original") }, ...sorts]} onChange={e => { setSort(e.target.value); setPage(1); }} />}
    </div>
    {state.status === "loading" ? <LoadingState /> : state.status === "error" ? <ErrorState retry={state.retry}>{state.message}</ErrorState> : <>
      <DataTable caption={caption} columns={columns} rows={visible} rowKey={rowKey} empty={rows.length ? t("Sin resultados para los filtros","No matching records") : t("Sin registros","No records")} />
      <div className="row spaced ui-pagination">
        <p role="status" id={tableId + "-summary"}>{matching.length} {t("de","of")} {rows.length} {t("registros","records")} · {t("Página","Page")} {currentPage} {t("de","of")} {totalPages}</p>
        <div className="row"><Button disabled={currentPage <= 1} aria-describedby={tableId + "-summary"} onClick={() => setPage(currentPage - 1)}>{t("Anterior","Previous")}</Button>
          <Button disabled={currentPage >= totalPages} aria-describedby={tableId + "-summary"} onClick={() => setPage(currentPage + 1)}>{t("Siguiente","Next")}</Button></div>
      </div>
    </>}
  </section>;
}
