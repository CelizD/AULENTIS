# AULENTIS — Testing Specification v1.0 (propuesta)

## 01. Estrategia
Pirámide: unitarias para dominio puro; integración contra PostgreSQL y proveedor/worker de prueba para seguridad, persistencia y concurrencia; contract tests para conectores; E2E web→API→DB para jornadas completas; carga, restore, accesibilidad y seguridad autorizada para release. Fixtures sintéticos, reproducibles, dos tenants A/B, al menos dos campus, usuarios por rol y casos inválidos. Evitar depender de servicios reales o datos personales. Los mocks no acreditan aislamiento de DB, revocación real ni sandbox de terceros.

## 02. Casos transversales
| ID | Objetivo | Fases | Escenario y resultado esperado | Tipo |
|---|---|---|---|---|
| AT-X01 | Aislamiento de instituciones | 02,03,04,06,11,15,17,23 | Dos tenants A/B, rol runtime real, IDs conocidos y ausentes; ejecutar SELECT/INSERT/UPDATE/DELETE, API, caché y export; negar sin fuga ni contexto residual. | SQL + API + E2E |
| AT-X02 | Autorización y sesión | 03,04,15,23 | Matriz actor×acción×scope; sesión vencida/revocada, MFA ausente, rol alterado; 401/403, sin cambio y auditoría. | OIDC real de prueba + HTTP |
| AT-X03 | Studio y versionado | 06,12,23 | Crear/publicar v1, capturar, modificar borrador v2, validar registro histórico, conflicto de revisión y campo privado. | Integración + E2E |
| AT-X04 | Excel seguro e idempotente | 07,12,23 | XLSX multihoja, CSV quoted, macro, ZIP excedido, fórmula, fecha ambigua y duplicado; preview sin writes; commit repetido; reconciliar y revertir. | Fixtures + integración + E2E |
| AT-X05 | Precisión y reproducibilidad | 08,11,16 | Casos negativos, nulos, ciclos, decimal, moneda, redondeo y periodos; comparar con golden fixtures aprobados; versionado histórico. | Unitarias + golden + integración |
| AT-X06 | Flujos concurrentes | 03,04,09,12,15,16,17,23 | Dos aprobadores concurrentes, revisión obsoleta, actor no asignado, autoaprobación, fallo entre DB/outbox, replay y rechazo; un efecto y auditoría. | Integración DB + API + E2E |
| AT-X07 | Entrega y recordatorios | 10,12 | Fallo temporal, reinicio worker, timeout proveedor, duplicado, preferencias, DST y vínculo revocado; entrega lógica única o DLQ trazable. | Worker + fake/sandbox |
| AT-X08 | Accesibilidad | 05,22,23,24 | Teclado, foco, contraste, etiquetas, lectores, móvil 360 px, errores y diálogo; auditoría automatizada más revisión manual. | E2E + manual |
| AT-X09 | Backup y recuperación | 02,23,25 | Backup cifrado de staging, restaurar aislado, verificar claves/recuentos y estado de trabajos; medir RPO/RTO y acceso. | Restore drill |
| AT-X10 | Seguridad web y archivos | 03,23 | CSRF, XSS, SQLi, rate limit, CORS, token inválido, carga maliciosa, URL no autorizada y redacción de logs; sin efectos. | Integración + DAST autorizado |
| AT-X11 | Reportes y conciliación | 11,12,15,18 | Mismo snapshot/filtros/moneda/zona produce mismo total en API/UI/export; permisos antes de agregado y descargas; trazabilidad. | Integración + E2E |
| AT-X12 | Horarios | 14 | Fixtures factible/inviable/timeout, salón insuficiente, docente/grupo simultáneo, excepción y límites; validador independiente, publicación atómica. | Solver + validador + concurrencia |
| AT-X13 | Presupuesto y pagos docentes | 16 | Dos compromisos concurrentes, recepción parcial, reverso, ajuste, tarifa vigente, periodo cerrado, moneda; conservar importe y no ejecutar pagos. | SQL + golden + carreras |
| AT-X14 | Activos y calidad | 17,18 | Traslado duplicado, QR revocado, órdenes repetidas por scheduler, evidencia versionada y hallazgo sin verificación; historial preservado. | Integración + E2E |
| AT-X15 | Conectores | 19,23 | Webhook firmado/no firmado, replay, timeout, cursor, conflicto, rotación, desconexión y destino no permitido; reconciliar sin duplicar. | Contract + sandbox |
| AT-X16 | IA | 20,23 | Inyección en documento, petición de datos ajenos, acción crítica, herramienta inválida, ausencia de fuente y cuota; denegar y auditar. | Evaluación + security fixtures |
| AT-X17 | SaaS | 21 | Activación, impago, renovación, eventos duplicados, cambio de plan, cuota concurrente, acceso soporte expirado y exportación sin borrado. | Integración + sandbox |
| AT-X18 | Carga y resiliencia | 22,25 | Escenario representativo, p50/p95/p99, error, colas, DB y CPU; carga sostenida y caída controlada; comparar SLO aprobado. | Load + soak + recovery |
| AT-X19 | Incidente y hardening | 23,25 | Escaneo autorizado, SBOM, rotación, simulacro de incidente, alerta, restore y rollback; registrar hallazgos y responsables. | Auditoría + ejercicio |
| AT-X20 | Piloto y producción | 24,25 | Alcance autorizado, muestras aprobadas, UAT Must, reconciliación, soporte, aprobación go/no-go, reversión y seguimiento. | Acta + evidencia institucional |

## 03. Casos individuales
Los 156 AT-Fxx.yy se especifican en [planes por fase](../phases/README.md) y [matriz](../phases/TRACEABILITY_MATRIX.md). Cada uno se implementará con precondición, fixture, actor/rol, operación, aserción, limpieza, evidencia y enlace al requisito. Probar éxito y falla sin cambios laterales. Para carreras utilizar dos conexiones independientes, sincronización explícita y verificación de estado final, no sleeps como única garantía.

## 04. Fixtures mínimos
- Tenants A/B; campus A1/A2/B1, roles admin/designer/reviewer/requester/auditor y usuario suspendido; IDs ficticios.
- Excel: CSV comillas/CRLF, XLSX multihoja, fechas 1900/1904, encabezados ambiguos, vacío, inválido, duplicados, fórmulas, límites, macros rechazadas; nunca ejecutar macros.
- Horarios: caso factible, imposible, timeout, aulas con capacidad y sesiones adyacentes; validador independiente.
- Finanzas: importes 0.01, negativo autorizado, límite, dos monedas, redondeo, recepción parcial, reverso y carrera.
- Workflows: aprobado/rechazado, revisión obsoleta, duplicado, reintento, caída worker, delegación vencida; evidencias de no efecto indebido.

## 05. CI y gates
Comandos actuales: npm run test, lint, typecheck, build. F01 migra a instalación congelada y define scripts de integración, E2E y seguridad; no se afirma que existan hoy. Registrar comando, versiones, entorno, SHA, duración, resultado, número de casos, skip justificado y enlace de CI. Nunca usar continue-on-error para bloquear falsamente un gate; un test omitido no cuenta aprobado. Reintentos de pruebas flaky documentados, no sustituyen corrección.

## 06. Cobertura y severidad
Cobertura de código complementa trazabilidad; el 100% de Must y AT aplicables necesita evidencia. Defecto crítico: exposición cross-tenant, pérdida/corrupción de datos, bypass de sesión, gasto no autorizado, ejecución arbitraria o fallo irreversible. Bloquea avance. Alto: flujo crítico incompleto o recuperación no verificada; exige resolución o excepción formal si no compromete gate. Medio/bajo: registrar responsable, impacto y fecha objetivo. La verificación de seguridad no equivale a certificación jurídica.

## 07. Informe estándar
- Identificación: fase/bloque, SHA/PR, fecha, entorno y fixture.
- Tabla caso → esperado → observado → estado → log/ruta; pruebas negativas y concurrentes separadas.
- Incidencias, reproducibilidad, riesgos y regresiones.
- Decisión: apto/no apto, limitaciones, responsables; sin evidencias, no acreditado.
