# F06.01 — Studio: contrato de campos (incremento de dominio)
**Estado:** candidato parcial; pruebas CI pendientes. Base main beb9a7078a98a4172925c44c676715bde6a3b133; F05 permanece abierto en PR #15; F03.06 no se considera cerrado. Este incremento aislado no activa endpoints ni modifica la base de datos.

## Contrato
Formato 1: {format:1, entityId:UUID, fields:Field[]}. Campos con key estable, etiqueta, required y tipo discriminado. Tipos: text (maxLength), integer (min/max), decimal (cadena exacta, escala 0–6 y hasta 15 dígitos), money (objeto amountMinor entero seguro + MXN/USD), date (fecha civil válida), boolean, enum (keys estables), relation (targetEntityId), attachment (UUID). Límite 40 campos, 64 KiB JSON, profundidad 8; máximo 100 opciones y 2,000 caracteres por texto. Campos reservados, desconocidos, duplicados y objetos no JSON se rechazan. No ejecutar código, inferir valores ni convertir monedas. Opcionales ausentes se normalizan a null; la escala decimal no depende del locale.

## Referencias y seguridad
El validador puro requiere catálogo confiable de entidades/registros/adjuntos del servidor con institutionId, authorized y active; ausencia o referencia externa/no autorizada devuelve REFERENCE_DENIED sin distinguir existencia. El identificador del registro debe pertenecer a la entidad objetivo. El módulo no verifica sesiones, no consulta PostgreSQL ni hace cumplir permisos por campo. Los resolvers de prueba no son una frontera de autorización real. Antes de exponer Studio, implementar y probar el repositorio con contexto transaccional verificado, FK compuestas, RLS y grants mínimos; evitar confiar en datos enviados por el cliente. Mantener todas las rutas cerradas hasta F06.04–05. No usar datos reales.

## Persistencia pendiente y compatibilidad
La migración 002_records.sql contiene applications, app_versions y records con claves compuestas. No se altera ni se vuelve a ejecutar. La siguiente migración aditiva debe definir entities y relaciones tenant-safe, estado/publicación inmutable, version de schema y revisión de registros, índices, permisos y estrategia de backfill; fixtures viejos y demo local no son esquema formato 1. Validación de servidor, migración y pruebas reales SQL siguen pendientes. La API de actualización existente no debe exponerse sin esa validación.

## Evidencia
- packages/domain/studio.mjs y studio.d.mts: contrato y validador aislados, exportación @aulentis/domain/studio.
- tests/studio-model.test.mjs: pruebas de los nueve tipos, claves duplicadas/reservadas, límites, dinero, fechas, referencias ajenas y ausentes. Ejecutar node --test tests/studio-model.test.mjs y CI.
- AT-F06.01: parcialmente implementado; no acreditar aislamiento PostgreSQL ni cierre del bloque con pruebas puras. Integración real, revisión de riesgos y dependencia F05 pendientes.
Rollback: revertir el incremento y su exportación; no hay migraciones ni datos nuevos.
