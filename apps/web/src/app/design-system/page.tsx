"use client";

import { useState } from "react";
import { Button, Field, SelectField, DataTable, Navigation, Notification, ConfirmAction, LoadingState, ErrorState } from "@aulentis/ui/components";

const columns = [
  { key: "name", label: "Nombre", render: (row: { name: string }) => row.name },
  { key: "status", label: "Estado", render: () => "Activo" },
];
const rows = [{ name: "Campus de demostración" }];

export default function DesignSystemPage() {
  const [active, setActive] = useState<"catalog" | "example">("catalog");
  const [name, setName] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [selection, setSelection] = useState("");
  const [count, setCount] = useState(0);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [showRows, setShowRows] = useState(true);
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
  </main>;
}
