"use client";
import { useEffect, useState } from "react";
import {
  Button,
  Field,
  SelectField,
  Notification,
  ConfirmAction,
} from "@aulentis/ui/components";
import { useLocale } from "@aulentis/ui/locale";
import {
  STUDIO_TYPES,
  STUDIO_LIMITS,
  type StudioField,
  type StudioType,
  type StudioContext,
} from "@aulentis/domain/studio";
import {
  validateStudioDraft,
  previewStudioDraft,
  STUDIO_DRAFT_LIMITS,
  type StudioDraft,
  type StudioDraftRow,
  type StudioCondition,
} from "@aulentis/domain/studio-editor";

const KEY = "aulentis-studio-draft-v1";
const tenantId = "00000000-0000-4000-8000-000000000001",
  entityId = "00000000-0000-4000-8000-000000000002",
  target = "00000000-0000-4000-8000-000000000003",
  record = "00000000-0000-4000-8000-000000000004",
  attachment = "00000000-0000-4000-8000-000000000005";
const ctx: StudioContext = {
  tenantId,
  resolveEntity: (id) => (id === target ? { tenantId, entityId: id } : null),
  resolveRecord: (id, r) =>
    id === target && r === record ? { tenantId, entityId: id, id: r } : null,
  resolveAttachment: (id) =>
    id === attachment
      ? {
          tenantId,
          id,
          ready: true,
          mimeType: "application/pdf",
          sizeBytes: 1024,
        }
      : null,
};
const mime = ["application/pdf", "image/png", "image/jpeg", "text/plain"];
function field(
  type: StudioType,
  key: string,
  label: string,
  required = false,
): StudioField {
  const base = { key, label, required };
  switch (type) {
    case "text":
      return { ...base, type, maxLength: 2000 };
    case "integer":
      return { ...base, type };
    case "decimal":
      return { ...base, type, precision: 10, scale: 2 };
    case "money":
      return { ...base, type, currency: "MXN" };
    case "enum":
      return { ...base, type, choices: [{ key: "option_a", label: "A" }] };
    case "relation":
      return { ...base, type, targetEntityId: target };
    case "attachment":
      return {
        ...base,
        type,
        maxBytes: 10_000_000,
        mimeTypes: ["application/pdf"],
      };
    default:
      return { ...base, type };
  }
}
const initial = (): StudioDraft => ({
  contractVersion: 1,
  entityId,
  name: "Demo",
  sections: [
    {
      key: "general",
      label: "General",
      fields: [
        { field: field("text", "title", "Concepto", true) },
        { field: field("boolean", "enabled", "Activo") },
      ],
    },
  ],
});
const scalar = (f: StudioField, value: string): string | number | boolean =>
  f.type === "boolean"
    ? value === "true"
    : f.type === "integer"
      ? /^-?\d+$/.test(value)
        ? Number(value)
        : NaN
      : value;
function convert(f: StudioField, value: string): unknown {
  if (value === "") return null;
  if (f.type === "money")
    return {
      amountMinor: /^-?\d+$/.test(value) ? Number(value) : NaN,
      currency: f.currency,
    };
  return scalar(f, value);
}
function move<T>(items: T[], i: number, j: number) {
  const next = [...items];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
export default function StudioEditor() {
  const { t } = useLocale();
  const [draft, setDraft] = useState<StudioDraft>(initial);
  const [sample, setSample] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(false),
    [blocked, setBlocked] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
          if (raw.length > STUDIO_DRAFT_LIMITS.bytes) throw Error("size");
          setDraft(validateStudioDraft(JSON.parse(raw), ctx));
        }
      } catch {
        setBlocked(true);
      } finally {
        setReady(true);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  const rows = draft.sections.flatMap((s) => s.fields);
  const types: Record<StudioType, string> = {
    text: t("Texto", "Text"),
    integer: t("Entero", "Integer"),
    decimal: "Decimal",
    money: t("Dinero", "Money"),
    date: t("Fecha", "Date"),
    boolean: t("Sí/No", "Yes/No"),
    enum: t("Opciones", "Choices"),
    relation: t("Relación", "Relation"),
    attachment: t("Adjunto", "Attachment"),
  };
  function edit(next: StudioDraft) {
    setDraft(next);
    setNotice("");
    setError("");
    setSample({});
  }
  function sectionEdit(
    i: number,
    fn: (s: StudioDraft["sections"][number]) => StudioDraft["sections"][number],
  ) {
    edit({
      ...draft,
      sections: draft.sections.map((s, j) => (i === j ? fn(s) : s)),
    });
  }
  function rowEdit(
    i: number,
    j: number,
    fn: (x: StudioDraftRow) => StudioDraftRow,
  ) {
    sectionEdit(i, (s) => ({
      ...s,
      fields: s.fields.map((r, k) => (k === j ? fn(r) : r)),
    }));
  }
  function patch(i: number, j: number, change: Partial<StudioField>) {
    rowEdit(i, j, (r) => ({
      ...r,
      field: { ...r.field, ...change } as StudioField,
    }));
  }
  function save() {
    try {
      const canonical = validateStudioDraft(draft, ctx);
      localStorage.setItem(KEY, JSON.stringify(canonical));
      setDraft(canonical);
      setNotice(t("Borrador guardado.", "Draft saved."));
      setError("");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("No se pudo guardar.", "Could not save."),
      );
    }
  }
  let preview: ReturnType<typeof previewStudioDraft> | null = null;
  try {
    preview = previewStudioDraft(
      draft,
      Object.fromEntries(
        rows.map((r) => [
          r.field.key,
          convert(r.field, sample[r.field.key] ?? ""),
        ]),
      ),
      ctx,
    );
  } catch {
    /* Invalid draft cannot be previewed. */
  }
  function control(f: StudioField) {
    const id = "studio-preview-" + f.key,
      value = sample[f.key] ?? "",
      onChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setSample((old) => ({ ...old, [f.key]: e.target.value })),
      error = preview?.errors[f.key];
    const props = {
      id,
      label: f.label,
      value,
      onChange,
      required: f.required,
      error: error
        ? t("Valor inválido: ", "Invalid value: ") + error
        : undefined,
    };
    const empty = { value: "", label: t("Seleccionar", "Select") };
    if (f.type === "boolean")
      return (
        <SelectField
          {...props}
          options={[
            empty,
            { value: "true", label: t("Sí", "Yes") },
            { value: "false", label: t("No", "No") },
          ]}
        />
      );
    if (f.type === "enum")
      return (
        <SelectField
          {...props}
          options={[
            empty,
            ...f.choices.map((c) => ({ value: c.key, label: c.label })),
          ]}
        />
      );
    if (f.type === "relation" || f.type === "attachment")
      return (
        <SelectField
          {...props}
          options={[
            empty,
            {
              value: f.type === "relation" ? record : attachment,
              label: t("Referencia ficticia", "Fictional reference"),
            },
          ]}
        />
      );
    return (
      <Field
        {...props}
        type={f.type === "date" ? "date" : "text"}
        inputMode={
          f.type === "integer" || f.type === "money"
            ? "numeric"
            : f.type === "decimal"
              ? "decimal"
              : "text"
        }
        hint={
          f.type === "money"
            ? t("Unidades menores", "Minor units") + " (" + f.currency + ")"
            : undefined
        }
      />
    );
  }
  function conditionValue(
    source: StudioField,
    condition: StudioCondition,
    i: number,
    j: number,
  ) {
    const id = "studio-condition-value-" + i + "-" + j;
    const onChange = (
      e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
    ) =>
      rowEdit(i, j, (r) => ({
        ...r,
        visibleWhen: { ...condition, value: scalar(source, e.target.value) },
      }));
    if (source.type === "boolean" || source.type === "enum")
      return (
        <SelectField
          id={id}
          label={t("Valor de condición", "Condition value")}
          value={String(condition.value)}
          onChange={onChange}
          options={
            source.type === "boolean"
              ? [
                  { value: "true", label: t("Sí", "Yes") },
                  { value: "false", label: t("No", "No") },
                ]
              : source.choices.map((c) => ({ value: c.key, label: c.label }))
          }
        />
      );
    return (
      <Field
        id={id}
        label={t("Valor de condición", "Condition value")}
        value={String(condition.value)}
        onChange={onChange}
      />
    );
  }
  return (
    <section
      id="studio-editor"
      className="panel"
      aria-labelledby="studio-title"
    >
      <h2 id="studio-title">
        {t("Studio · Editor de borradores", "Studio · Draft editor")}
      </h2>
      <p className="muted">
        {t(
          "Demostración aislada. No publica aplicaciones, no carga archivos ni crea registros.",
          "Isolated demo. Does not publish applications, upload files or create records.",
        )}
      </p>
      {!ready && (
        <p role="status">{t("Cargando borrador…", "Loading draft…")}</p>
      )}
      {blocked && (
        <Notification kind="error">
          {t(
            "Borrador guardado no recuperable. No se sobrescribirá.",
            "Saved draft cannot be restored. It will not be overwritten.",
          )}{" "}
          <ConfirmAction
            label={t("Descartar borrador local", "Discard local draft")}
            title={t("¿Descartar borrador?", "Discard draft?")}
            description={t(
              "Se perderá únicamente el borrador local.",
              "Only the local draft will be lost.",
            )}
            confirmLabel={t("Descartar", "Discard")}
            onConfirm={() => {
              try {
                localStorage.removeItem(KEY);
                setBlocked(false);
                edit(initial());
              } catch {
                setError(
                  t("Almacenamiento no disponible.", "Storage unavailable."),
                );
              }
            }}
          />
        </Notification>
      )}
      <Field
        id="studio-name"
        label={t("Nombre del borrador", "Draft name")}
        value={draft.name}
        maxLength={160}
        onChange={(e) => edit({ ...draft, name: e.target.value })}
      />
      {draft.sections.map((s, i) => (
        <fieldset className="ui-fieldset" key={s.key}>
          <legend>
            {t("Sección", "Section")} {i + 1}
          </legend>
          <div className="fields">
            <Field
              id={"studio-section-" + i}
              label={t("Título de sección", "Section title")}
              value={s.label}
              onChange={(e) =>
                sectionEdit(i, (x) => ({ ...x, label: e.target.value }))
              }
            />
            <div className="row">
              <Button
                disabled={i === 0}
                onClick={() =>
                  edit({ ...draft, sections: move(draft.sections, i, i - 1) })
                }
              >
                {t("Subir sección", "Move section up")}
              </Button>
              <Button
                disabled={i === draft.sections.length - 1}
                onClick={() =>
                  edit({ ...draft, sections: move(draft.sections, i, i + 1) })
                }
              >
                {t("Bajar sección", "Move section down")}
              </Button>
              <Button
                disabled={draft.sections.length === 1}
                onClick={() =>
                  edit({
                    ...draft,
                    sections: draft.sections.filter((_, k) => k !== i),
                  })
                }
              >
                {t("Quitar sección", "Remove section")}
              </Button>
            </div>
          </div>
          {s.fields.map((r, j) => {
            const f = r.field,
              idx = rows.indexOf(r),
              earlier = rows
                .slice(0, idx)
                .map((x) => x.field)
                .filter((x) =>
                  ["text", "integer", "boolean", "enum"].includes(x.type),
                ),
              source = earlier.find((x) => x.key === r.visibleWhen?.sourceKey),
              id = "studio-field-" + i + "-" + j;
            return (
              <fieldset className="ui-fieldset" key={j}>
                <legend>
                  {t("Campo", "Field")} {j + 1}
                </legend>
                <div className="fields">
                  <Field
                    id={id + "-key"}
                    label={t("Clave", "Key")}
                    value={f.key}
                    maxLength={64}
                    onChange={(e) => patch(i, j, { key: e.target.value })}
                  />
                  <Field
                    id={id + "-label"}
                    label={t("Etiqueta", "Label")}
                    value={f.label}
                    maxLength={160}
                    onChange={(e) => patch(i, j, { label: e.target.value })}
                  />
                  <SelectField
                    id={id + "-type"}
                    label={t("Tipo", "Type")}
                    value={f.type}
                    options={STUDIO_TYPES.map((type) => ({
                      value: type,
                      label: types[type],
                    }))}
                    onChange={(e) =>
                      rowEdit(i, j, (x) => ({
                        ...x,
                        field: field(
                          e.target.value as StudioType,
                          f.key,
                          f.label,
                          f.required,
                        ),
                      }))
                    }
                  />
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={f.required}
                      onChange={(e) =>
                        patch(i, j, { required: e.target.checked })
                      }
                    />
                    {t("Obligatorio", "Required")}
                  </label>
                  {f.type === "text" && (
                    <Field
                      label={t("Longitud máxima", "Maximum length")}
                      type="number"
                      value={f.maxLength}
                      onChange={(e) =>
                        patch(i, j, { maxLength: Number(e.target.value) })
                      }
                    />
                  )}
                  {(f.type === "integer" || f.type === "money") && (
                    <>
                      <Field
                        label={t("Mínimo", "Minimum")}
                        type="number"
                        value={f.min ?? ""}
                        onChange={(e) =>
                          rowEdit(i, j, (x) => {
                            const next = { ...x.field } as typeof f;
                            if (e.target.value === "") delete next.min;
                            else next.min = Number(e.target.value);
                            return { ...x, field: next };
                          })
                        }
                      />
                      <Field
                        label={t("Máximo", "Maximum")}
                        type="number"
                        value={f.max ?? ""}
                        onChange={(e) =>
                          rowEdit(i, j, (x) => {
                            const next = { ...x.field } as typeof f;
                            if (e.target.value === "") delete next.max;
                            else next.max = Number(e.target.value);
                            return { ...x, field: next };
                          })
                        }
                      />
                    </>
                  )}
                  {f.type === "decimal" && (
                    <>
                      <Field
                        label={t("Precisión", "Precision")}
                        type="number"
                        value={f.precision}
                        onChange={(e) =>
                          patch(i, j, { precision: Number(e.target.value) })
                        }
                      />
                      <Field
                        label={t("Escala", "Scale")}
                        type="number"
                        value={f.scale}
                        onChange={(e) =>
                          patch(i, j, { scale: Number(e.target.value) })
                        }
                      />
                    </>
                  )}
                  {f.type === "money" && (
                    <SelectField
                      label={t("Moneda", "Currency")}
                      value={f.currency}
                      options={["MXN", "USD"].map((v) => ({
                        value: v,
                        label: v,
                      }))}
                      onChange={(e) =>
                        patch(i, j, {
                          currency: e.target.value as "MXN" | "USD",
                        })
                      }
                    />
                  )}
                  {f.type === "enum" && (
                    <Field
                      label={t(
                        "Opciones (claves separadas por coma)",
                        "Choices (comma-separated keys)",
                      )}
                      value={f.choices.map((c) => c.key).join(",")}
                      onChange={(e) =>
                        patch(i, j, {
                          choices: e.target.value
                            .split(",")
                            .map((v) => ({ key: v, label: v })),
                        })
                      }
                    />
                  )}
                  {f.type === "relation" && (
                    <SelectField
                      label={t(
                        "Entidad relacionada ficticia",
                        "Fictional related entity",
                      )}
                      value={f.targetEntityId}
                      options={[
                        {
                          value: target,
                          label: t(
                            "Departamento ficticio",
                            "Fictional department",
                          ),
                        },
                      ]}
                      onChange={(e) =>
                        patch(i, j, { targetEntityId: e.target.value })
                      }
                    />
                  )}
                  {f.type === "attachment" && (
                    <>
                      <Field
                        label={t("Máximo de bytes", "Maximum bytes")}
                        type="number"
                        value={f.maxBytes}
                        onChange={(e) =>
                          patch(i, j, { maxBytes: Number(e.target.value) })
                        }
                      />
                      {mime.map((m) => (
                        <label className="check" key={m}>
                          <input
                            type="checkbox"
                            checked={f.mimeTypes.includes(m)}
                            onChange={(e) =>
                              patch(i, j, {
                                mimeTypes: e.target.checked
                                  ? [...f.mimeTypes, m]
                                  : f.mimeTypes.filter((x) => x !== m),
                              })
                            }
                          />
                          {m}
                        </label>
                      ))}
                    </>
                  )}
                  <SelectField
                    id={id + "-source"}
                    label={t("Visible según", "Visible when")}
                    value={r.visibleWhen?.sourceKey ?? ""}
                    options={[
                      { value: "", label: t("Siempre", "Always") },
                      ...earlier.map((x) => ({ value: x.key, label: x.label })),
                      ...(r.visibleWhen && !source
                        ? [
                            {
                              value: r.visibleWhen.sourceKey,
                              label: t(
                                "Referencia inválida",
                                "Invalid reference",
                              ),
                            },
                          ]
                        : []),
                    ]}
                    onChange={(e) =>
                      rowEdit(i, j, (x) => {
                        const src = earlier.find(
                          (y) => y.key === e.target.value,
                        );
                        return src
                          ? {
                              ...x,
                              visibleWhen: {
                                sourceKey: src.key,
                                operator: "equals",
                                value:
                                  src.type === "boolean"
                                    ? true
                                    : src.type === "integer"
                                      ? 0
                                      : src.type === "enum"
                                        ? (src.choices[0]?.key ?? "")
                                        : "",
                              },
                            }
                          : { field: x.field };
                      })
                    }
                  />
                  {r.visibleWhen && source && (
                    <>
                      <SelectField
                        label={t("Operador", "Operator")}
                        value={r.visibleWhen.operator}
                        options={[
                          { value: "equals", label: t("Igual a", "Equals") },
                          {
                            value: "notEquals",
                            label: t("Distinto de", "Not equal"),
                          },
                        ]}
                        onChange={(e) =>
                          rowEdit(i, j, (x) => ({
                            ...x,
                            visibleWhen: {
                              ...r.visibleWhen!,
                              operator: e.target
                                .value as StudioCondition["operator"],
                            },
                          }))
                        }
                      />
                      {conditionValue(source, r.visibleWhen, i, j)}
                    </>
                  )}
                </div>
                <div className="row">
                  <Button
                    disabled={j === 0}
                    onClick={() =>
                      sectionEdit(i, (x) => ({
                        ...x,
                        fields: move(x.fields, j, j - 1),
                      }))
                    }
                  >
                    {t("Subir campo", "Move field up")}
                  </Button>
                  <Button
                    disabled={j === s.fields.length - 1}
                    onClick={() =>
                      sectionEdit(i, (x) => ({
                        ...x,
                        fields: move(x.fields, j, j + 1),
                      }))
                    }
                  >
                    {t("Bajar campo", "Move field down")}
                  </Button>
                  <Button
                    disabled={s.fields.length === 1}
                    onClick={() =>
                      sectionEdit(i, (x) => ({
                        ...x,
                        fields: x.fields.filter((_, k) => k !== j),
                      }))
                    }
                  >
                    {t("Quitar campo", "Remove field")}
                  </Button>
                </div>
              </fieldset>
            );
          })}
          <Button
            id={"studio-add-field-" + i}
            disabled={rows.length >= STUDIO_LIMITS.fields}
            onClick={() =>
              sectionEdit(i, (x) => ({
                ...x,
                fields: [
                  ...x.fields,
                  {
                    field: field(
                      "text",
                      "field_" + crypto.randomUUID().slice(0, 8),
                      t("Nuevo campo", "New field"),
                    ),
                  },
                ],
              }))
            }
          >
            {t("Agregar campo", "Add field")}
          </Button>
        </fieldset>
      ))}
      <div className="row">
        <Button
          id="studio-add-section"
          disabled={
            draft.sections.length >= STUDIO_DRAFT_LIMITS.sections ||
            rows.length >= STUDIO_LIMITS.fields
          }
          onClick={() => {
            const k = crypto.randomUUID().slice(0, 8);
            edit({
              ...draft,
              sections: [
                ...draft.sections,
                {
                  key: "section_" + k,
                  label: t("Nueva sección", "New section"),
                  fields: [
                    {
                      field: field(
                        "text",
                        "field_" + k,
                        t("Nuevo campo", "New field"),
                      ),
                    },
                  ],
                },
              ],
            });
          }}
        >
          {t("Agregar sección", "Add section")}
        </Button>
        <Button
          id="studio-save"
          variant="primary"
          disabled={!ready || blocked}
          onClick={save}
        >
          {t("Guardar borrador", "Save draft")}
        </Button>
      </div>
      {notice && <Notification kind="success">{notice}</Notification>}
      {error && <Notification kind="error">{error}</Notification>}
      <section
        id="studio-preview"
        className="panel"
        aria-labelledby="studio-preview-heading-label"
      >
        <h3 id="studio-preview-heading-label">
          {t("Previsualización sin registros", "Preview without records")}
        </h3>
        {preview ? (
          draft.sections.map((s) => (
            <fieldset key={s.key} className="ui-fieldset">
              <legend>{s.label}</legend>
              <div className="fields">
                {s.fields
                  .filter((r) => preview.visibleKeys.includes(r.field.key))
                  .map((r) => (
                    <div key={r.field.key}>{control(r.field)}</div>
                  ))}
              </div>
            </fieldset>
          ))
        ) : (
          <p role="status">
            {t(
              "Corrige el esquema para previsualizar.",
              "Correct the schema to preview.",
            )}
          </p>
        )}
        <p role="status">{t("Registros creados: 0", "Records created: 0")}</p>
      </section>
    </section>
  );
}
