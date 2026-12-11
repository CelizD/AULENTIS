# F06 — Studio
Base: main c029840c3cc6bfe02d82dd24fd9058634adf6299, PR #15 integrado por autorización del propietario; F05 cierre técnico, AT-X08 manual pendiente, no producción.

## F06.01 — Modelo y tipos
Contrato v1 independiente de la demo antigua: `@aulentis/domain/studio`, validadores puros `validateStudioSchema(input, context)` y `validateStudioRecord(schema, input, context)`; declaraciones TypeScript. Sin rutas, persistencia ni cambios en la UI antigua. Schema: contractVersion=1, entityId UUID, fields ordenados (1–40). No tenantId en payload. El servidor debe derivar contexto tenant de sesión, autorizar entidad fuente, filtrar resolvers por permisos y validar dentro de la transacción antes de persistir en F06.02–04. Un resolver sin resultado o con tenant/entidad/ID incorrecto falla cerrado; el contrato no reemplaza RLS ni autorización.

| Tipo | Valor y restricciones |
|---|---|
| text | string, maxLength 1–2000, requerido no vacío |
| integer | entero seguro, min/max opcionales |
| decimal | string decimal exacto, precisión 1–15, escala 0–6 y <= precisión; rellena ceros, no redondea ni acepta exponentes |
| money | {amountMinor: entero seguro, currency: MXN/USD}; min/max en unidades menores, moneda exacta, no conversión |
| date | fecha civil ISO YYYY-MM-DD, calendario real, sin zona |
| boolean | boolean real, sin coerción |
| enum | clave estable, 1–100 opciones únicas, etiquetas separadas |
| relation | UUID opaco, destino definido en schema, entidad y registro visibles del mismo tenant |
| attachment | UUID opaco, metadatos verificados por servidor, listo, mismo tenant, límite 10 MB, MIME allowlist PDF/PNG/JPEG/texto; almacenamiento y escaneo no implementados |

Claves ASCII snake_case máximo 64, identificadores reservados prohibidos, etiquetas hasta 160 unidades UTF-16, estructura plana y objetos estrictos; rechaza propiedades no previstas, prototipos anómalos, campos duplicados, arrays dispersos y valores fuera de rango. Opcionales faltantes/nulos resultan null; ningún valor se obliga a cast o se evalúa como código. Errores tipados código/ruta, no incluyen valor recibido. Serializar límites del cuerpo en el futuro endpoint (no se acepta JSON arbitrario en el contrato). El validador de la demo legado conserva sus reglas hasta migración explícita; API e importador de Studio deben usar el contrato nuevo.

Pruebas: `node --test tests/studio.test.mjs` 5/5 locales; casos positivos y negativos, montos exactos, propiedad inesperada, acceso cruzado simulado y fechas/decimales. Tipos TypeScript comprobados. CI del SHA candidato pendiente. AT-X03 integral requiere publicación, registros, migración y permisos reales en F06.02–06. Rollback: revertir módulo, exportación y documentación; no hay migraciones ni datos afectados.

## F06.02 — Editor y previsualización
Editor visual en Studio: borrador local independiente del constructor legacy, nombre, secciones (máximo 10), campos (máximo 40), orden de sección/campo por acciones de teclado, restricciones de tipos, visibilidad por condición equals/notEquals sobre un campo escalar anterior (text/integer/boolean/enum); invalida referencias futuras/ciclos, controla literal usando F06.01. El control oculto no valida ni devuelve muestras, y las cadenas de visibilidad fallan cerrado si el controlador está oculto o inválido. No admite código ni fórmulas arbitrarias.

Guardado explícito de borrador validado en localStorage bajo clave separada; recarga preserva estructura y orden. Error de recuperación bloquea sobrescritura hasta descarte explícito; no guarda datos de previsualización. Demo usa referencias y archivos ficticios fijos, no consulta ni carga archivos reales. El constructor legacy sigue disponible aparte. No hay publicación ni persistencia institucional aún: F06.03–06 implementarán API, versiones y permisos; el cliente no es autorización. Límites 100 KB, 10 secciones y 40 campos; rollback sin migraciones. Pruebas 4/4 locales y 5/5 regresión F06.01; typecheck del editor local aprobado; Chrome CI probará interacción, orden, condición, guardado y recarga, nombre accesible y no modificación de datos legacy. CI pendiente del SHA candidato.

## F06.03 — Publicación y versiones (candidato sandbox)
F06.02 acreditado en CI de push 48600084662 y PR 48600103364, SHA 9bca74c1105e103d68172e3f935a89f4d732106f.
Migración 013: journal append-only con RLS forzada por institución; actor, instante, revisión y snapshot. La identidad proviene de sesión activa, admin con MFA; el bloqueo transaccional existente serializa cambios. POST draft, publish y retire bajo /api/v1/studio/entities/:entityId requieren expectedRevision (0 para nuevo); GET de entidad devuelve estado actual, publicación activa y diff; GET ?revision=N recupera un snapshot histórico. El borrador nunca modifica el snapshot publicado. Retiro terminal, solo desde published. Límite 1000 revisiones y cuerpo JSON 100 KiB. Cambios semánticos y destructivos se bloquean con MIGRATION_REQUIRED hasta F06.06; no se acepta un plan arbitrario del cliente. Relaciones se validan contra entidades publicadas no retiradas del mismo tenant. Sin activación productiva ni cambios en registros legacy. F06.04 enlazará registros a la revisión publicada exacta; F06.05 agregará permisos granulares y cuotas institucionales. El editor local permanece separado; integración UI autenticada pendiente. Reversión: desactivar rutas, conservar journal y snapshots; no ejecutar downgrade destructivo. Evidencia: pruebas de dominio y tests HTTP/SQL en CI, pendientes del SHA candidato.
