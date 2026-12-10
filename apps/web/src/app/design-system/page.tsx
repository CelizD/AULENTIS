"use client";

import { useState } from "react";
import { CaptureForm, RecordsTable } from "@aulentis/ui/patterns";
import { Button, Field, SelectField, DataTable, Navigation, Notification, ConfirmAction, LoadingState, ErrorState } from "@aulentis/ui/components";

const columns = [
  { key: "name", label: "Nombre", render: (row: { name: string }) => row.name },
  { key: "status", label: "Estado", render: () => "Activo" },
];
const rows = [{ name: "Campus de demostración" }];
const patternRows = Array.from({ length: 23 }, (_, i) => ({ id: String(i + 1), name: "Área " + String(i + 1).padStart(2, "0"), status: i % 2 === 0 ? "Activo" : "Inactivo" }));
const required = (value: string) => value.trim() ? undefined : "Dato requerido";

export default function DesignSystemPage() {
  const [active, setActive] = useState<"catalog" | "example">("catalog");
  const [name, setName] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [selection, setSelection] = useState("");
  const [count, setCount] = useState(0);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [showRows, setShowRows] = useState(true);
  const [fail, setFail] = useState(true);
  const [saved, setSaved] = useState(0);
  const [tableStatus, setTableStatus] = useState<"ready" | "loading" | "error">("ready");
  return <main className="main" data-theme={theme} style={{ background: "var(--canvas)", color: "var(--text)" }}>
    <h1>Catálogo de componentes AULENTIS</h1>
    <Notification kind="warning">Demostración local con datos ficticios.</Notification>
    <section className="panel">
      <h2>Controles</h2>
      <Button id="toggle-theme" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>Cambiar tema</Button>
      <Navigation label="Navegación de ejemplo" items={[{ value: "catalog", label: "Catálogo" }, { value: "example", label: "Ejemplo" }]} active={active} onSelect={setActive} />
      <form onSubmit={e => { e.preventDefault(); setInvalid(!name.trim()); }} noValidate>
        <div className="fields">
          <Field id="sample-name" label="Nombre" required value={name} hint="Nombre de demostración" error={invalid ? "Escribe un nombre" : undefined} onChange={e => { setName(e.target.value); setInvalid(false); }} />
          <SelectField id="sample-select" label="Campus" value={selection} onChange={e => setSelection(e.target.value)} options={[{ value: "", label: "Selecciona" }, { value: "a", label: "Campus A" }, { value: "b", label: "Campus B", disabled: true }]} />
        </div>
        <Button id="validate" type="submit" variant="primary">Validar</Button>
        <Button id="disabled" disabled>Deshabilitado</Button>
      </form>
    </section>
    <section className="panel">
      <h2>Tabla y estados</h2>
      <Button id="toggle-rows" onClick={() => setShowRows(!showRows)}>Alternar registros</Button>
      <DataTable caption="Campus ficticios" columns={columns} rows={showRows ? rows : []} rowKey={row => row.name} />
      <LoadingState />
      <ErrorState retry={() => setShowRows(true)}>Error de ejemplo</ErrorState>
    </section>
    <section className="panel">
      <h2>Confirmación</h2>
      <ConfirmAction label="Eliminar ejemplo" title="¿Eliminar ejemplo?" description="Esta acción solo altera el contador ficticio." onConfirm={() => setCount(count + 1)} />
      <p id="confirm-count">Confirmaciones: {count}</p>
    </section>
    <section className="panel">
      <h2>Patrones de captura</h2>
      <CaptureForm id="capture-example" submitLabel="Guardar ejemplo" fields={[
        { key: "name", label: "Nombre de registro", section: "Identificación", required: true, validate: required },
        { key: "amount", label: "Importe de ejemplo", section: "Datos", required: true, inputMode: "decimal", validate: v => /^\d+(?:\.\d{1,2})?$/.test(v) ? undefined : "Importe inválido" },
        { key: "campus", label: "Campus de ejemplo", section: "Datos", required: true, options: [{ value: "", label: "Selecciona" }, { value: "a", label: "Campus A" }], validate: required },
      ]} onSubmit={async () => { if (fail) { setFail(false); throw Error("No se pudo guardar. Reintenta sin perder los datos."); } setSaved(s => s + 1); }} />
      <p id="capture-saved">Guardados: {saved}</p>
    </section>
    <section className="panel">
      <h2>Patrones de datos</h2>
      <div className="row">
        <Button id="pattern-load" onClick={() => setTableStatus("loading")}>Simular carga</Button>
        <Button id="pattern-error" onClick={() => setTableStatus("error")}>Simular error</Button>
        <Button id="pattern-ready" onClick={() => setTableStatus("ready")}>Mostrar registros</Button>
      </div>
      <RecordsTable id="records-example" caption="Áreas ficticias" rows={patternRows} rowKey={row => row.id} searchText={row => row.name}
        filters={[{ value: "active", label: "Activo", matches: row => row.status === "Activo" }, { value: "inactive", label: "Inactivo", matches: row => row.status === "Inactivo" }]}
        sorts={[{ value: "desc", label: "Nombre descendente", compare: (a, b) => b.name.localeCompare(a.name) }]}
        columns={[{ key: "name", label: "Nombre", render: row => row.name }, { key: "status", label: "Estado", render: row => row.status }]}
        state={tableStatus === "error" ? { status: "error", message: "Error simulado de consulta", retry: () => setTableStatus("ready") } : { status: tableStatus }} />
    </section>
  </main>;
}
