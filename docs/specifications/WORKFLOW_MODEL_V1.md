# AULENTIS — Flow: modelo y editor v1

F09.01 / RF-09.01 / AT-F09.01 / BR-07, BR-09, BR-19, BR-20. [Issue #39](https://github.com/CelizD/AULENTIS/issues/39). Alcance: diseño y publicación **sandbox sintético**, sin ejecución ni autorización institucional. F08 CI main #154 aprobado; la aceptación institucional F08 sigue pendiente.

## Definición y versiones

`packages/domain/workflow.mjs` / `@aulentis/domain/workflow` define un DTO JSON y tipos TypeScript. Identidad estable por institución y UUID de workflow, revisiones consecutivas append-only en `aulentis.workflow_versions` (migración 024). No se crea una tabla separada de definiciones ni de aristas: la identidad y snapshots inmutables representan las definiciones y versiones; nodos/aristas son arrays acotados dentro de cada versión. Esta elección permite publicar de forma atómica y evita divergencia entre tablas. En F09.02–06, referenciar la PK compuesta de una versión publicada, nunca el borrador ni el último mutable.

Ejemplo ficticio mínimo, sin efectos:

```json
{
  "contractVersion": 1,
  "entityId": "00000000-0000-4000-8000-000000000001",
  "schemaRevision": 2,
  "name": "Solicitud de prueba",
  "nodes": [
    {"id":"start","type":"start","label":"Inicio","config":{}},
    {"id":"approve","type":"approval","label":"Revisión","config":{"role":"reviewer","separation":true}},
    {"id":"accepted","type":"end","label":"Aceptada","config":{}},
    {"id":"rejected","type":"end","label":"Rechazada","config":{}}
  ],
  "edges": [
    {"from":"start","to":"approve","route":"next"},
    {"from":"approve","to":"accepted","route":"approve"},
    {"from":"approve","to":"rejected","route":"reject"}
  ]
}
```

| Tipo | Configuración exacta | Salidas obligatorias |
|---|---|---|
| start | objeto vacío | next |
| condition | source: fórmula F08 | true, false |
| task | role: admin/reviewer/requester | next |
| approval | role: admin/reviewer, separation: true | approve, reject |
| action | action: audit_marker/notification_requested | next |
| end | objeto vacío | ninguna |

Los roles son referencias simbólicas de diseño; no se asignan personas ni se otorgan permisos. Las acciones son un catálogo cerrado de intenciones internas, no se ejecutan, no envían mensajes, no modifican registros ni permiten pagos o llamadas externas. F09.03 debe resolver asignaciones y separación efectiva de funciones; F09.04 materializar efectos idempotentes y F10 tratar entrega.

El DSL F08 valida condiciones sobre campos escalares no condicionales del esquema Studio activo publicado, con moneda y tipo explícitos. Resultado booleano **no nullable** obligatorio; las condiciones no se evalúan en F09.01. El catálogo se deriva del servidor y el UUID de entidad/tenant no depende de campos de autorización cliente. No admite scripts ni fórmulas arbitrarias.

## Invariantes

Borrador: forma JSON estricta, tipos, identificadores ASCII, nombres/etiquetas acotados, configuraciones cerradas, referencias existentes y una arista por salida. Permite nodos huérfanos, ciclos y rutas incompletas durante la edición. Publicación: un único inicio sin entradas, al menos un fin, rutas exactas por tipo, sin ciclos **de ningún tipo** en v1, todos los nodos alcanzables desde inicio y todas las rutas terminan en fin. Orden topológico determinista; validación de catálogo de condiciones y esquema actual. La publicación copia **exactamente** la última revisión de borrador, no acepta un snapshot nuevo en el request. Los cambios posteriores crean una nueva revisión, nunca alteran versiones publicadas.

Límites: 30 nodos, 60 aristas, fuente 1024 caracteres, nombre 100, etiqueta 80, identificador 32, 48 kB de snapshot normalizado, 160 kB de cuerpo HTTP, 100 revisiones por definición, 50 definiciones y 1000 revisiones por institución. Sin purga ni carga real acreditada. La reserva de límites y el guardado usan el lock transaccional de institución. La migración aplica FK compuestas, RLS forzada, grants de SELECT/INSERT específicos, guarda secuencia/actor/schema, inmutabilidad por ausencia de UPDATE/DELETE y publicación idéntica al borrador. El validador semántico completo se ejecuta en el servicio autenticado, no en el DDL; el rol runtime es exclusivo del servidor, no una interfaz de usuario.

## API y permisos

Rutas disponibles exclusivamente cuando el servidor OIDC está en modo sintético explícito. Admin con MFA y autorización `studio.manage`; sesión activa y membresía revalidada en transacción, tenant derivado de sesión, origen exacto y context binding en POST, no-store, auditoría sin contenido del flujo ni fórmulas. UUID de workflow con revisión esperada para evitar carreras.

| Método | Ruta API v1 | Entrada / resultado |
|---|---|---|
| GET | /workflows | items de la última revisión visible por workflow |
| GET | /workflows/:id | latest, history, fields, currentSchemaRevision, validation |
| GET | /workflows/:id/versions/:revision | snapshot histórico sin actor/session hash |
| POST | /workflows/:id/draft | {expectedRevision,draft}; 201 nueva revisión (0 para crear) |
| POST | /workflows/:id/publish | {expectedRevision}; 201 publicación de borrador guardado |

400 forma/semántica inválida, 401 sesión ausente, 403 permiso/MFA/origen, 404 versión no visible o servidor no sintético, 409 revisión/ámbito/esquema obsoleto o cuota, 413 exceso de cuerpo. Los errores semánticos exponen código cerrado, sin fórmula original. El historial queda visible para admin aun cuando el esquema cambia o se retira; no se puede publicar obsoleto.

## Editor

`/auth/workflows` lista definiciones existentes y permite crear desde entidad Studio publicada. `/auth/workflows/new?entity=...` presenta plantilla inicio/fin sin escritura hasta guardar; `/auth/workflows/:id` permite editar nodos/configuraciones, añadir/eliminar conexiones, visualizar el diagrama SVG y la lista editable equivalente, guardar borrador y publicar solo la revisión guardada válida. Adopción explícita de esquema actualizado mediante nuevo borrador; entidad fija. No drag-and-drop en v1; controles accesibles por teclado, reflow y scroll del diagrama. Edición cliente únicamente con script estático hash CSP; no localStorage ni inyección HTML, no ejecución de contenido. El servidor vuelve a validar todo. La vista histórica `/auth/workflows/:id/versions/:revision` es solo lectura.

## Evidencia y reversión

Unitarias `tests/workflow.test.mjs`, contrato TypeScript y `apps/api/tests/workflow-model.integration.mjs` en test:db, navegador `tests/browser-ui.mjs` con CSP, interacción, reflow y envío de borrador sintético. Runtime no conoce disparadores, runs, tareas, deadlines, delegación ni efectos. En caso de regresión, desactivar ruta sandbox/revertir código conservando migración y snapshots; no eliminar ni reescribir historia. Cierre F09 requiere F09.02–06, criterios institucionales, CI final y acta; no pilotos.
