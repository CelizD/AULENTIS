# AULENTIS — Matriz de trazabilidad v1.0

Matriz de especificación y aceptación, no reporte de pruebas ejecutadas. RF identifica un requisito de entrega (incluye requisitos técnicos y de gobierno); BR la regla de dominio transversal; AT el caso de aceptación detallado en la ficha. La asociación BR por fase se aplica al conjunto de bloques y se refina en el PR cuando el contrato cambia.

## Matriz RF → bloque → BR → AT
| RF | Bloque / plan | Entrega | BR aplicables a fase | AT | Estado |
|---|---|---|---|---|---|
| RF-00.01 | [F00.01](F00-especificaciones.md) | Discovery y archivos Excel | BR-01, BR-02 | AT-F00.01 | Aprobado interno |
| RF-00.02 | [F00.02](F00-especificaciones.md) | Alcance y prioridades | BR-01, BR-02 | AT-F00.02 | Aprobado interno |
| RF-00.03 | [F00.03](F00-especificaciones.md) | Decisiones técnicas | BR-01, BR-02 | AT-F00.03 | Aprobado interno |
| RF-00.04 | [F00.04](F00-especificaciones.md) | Privacidad y riesgos | BR-01, BR-02 | AT-F00.04 | Aprobado interno |
| RF-00.05 | [F00.05](F00-especificaciones.md) | Contratos y requisitos cruzados | BR-01, BR-02 | AT-F00.05 | Aprobado interno |
| RF-00.06 | [F00.06](F00-especificaciones.md) | Puerta de gobierno | BR-01, BR-02 | AT-F00.06 | Aprobado interno |
| RF-01.01 | [F01.01](F01-arquitectura-base.md) | Estructura modular | BR-03, BR-04 | AT-F01.01 | Aprobado por CI 9429433 |
| RF-01.02 | [F01.02](F01-arquitectura-base.md) | Toolchain reproducible | BR-03, BR-04 | AT-F01.02 | Aprobado por CI 9429433 |
| RF-01.03 | [F01.03](F01-arquitectura-base.md) | Contratos base | BR-03, BR-04 | AT-F01.03 | Aprobado por CI 9429433 |
| RF-01.04 | [F01.04](F01-arquitectura-base.md) | Ambientes e infraestructura | BR-03, BR-04 | AT-F01.04 | Aprobado por CI 9429433 |
| RF-01.05 | [F01.05](F01-arquitectura-base.md) | Pipeline y suministro | BR-03, BR-04 | AT-F01.05 | Aprobado por CI 9429433 |
| RF-01.06 | [F01.06](F01-arquitectura-base.md) | Observabilidad y cierre | BR-03, BR-04 | AT-F01.06 | Aprobado por CI 9429433 |
| RF-02.01 | [F02.01](F02-base-datos.md) | Migraciones por dominio | BR-05, BR-06, BR-07 | AT-F02.01 | PASS sintético / PR #10 |
| RF-02.02 | [F02.02](F02-base-datos.md) | Instituciones y jerarquía | BR-05, BR-06, BR-07 | AT-F02.02 | PASS sintético / PR #10 |
| RF-02.03 | [F02.03](F02-base-datos.md) | RLS y permisos mínimos | BR-05, BR-06, BR-07 | AT-F02.03 | PASS sintético / PR #10 |
| RF-02.04 | [F02.04](F02-base-datos.md) | Transacciones y concurrencia | BR-05, BR-06, BR-07 | AT-F02.04 | PASS sintético / PR #10 |
| RF-02.05 | [F02.05](F02-base-datos.md) | Auditoría y retención base | BR-05, BR-06, BR-07 | AT-F02.05 | PASS sintético / PR #10 |
| RF-02.06 | [F02.06](F02-base-datos.md) | Migración y recuperación | BR-05, BR-06, BR-07 | AT-F02.06 | PASS sintético / PR #10 |
| RF-03.01 | [F03.01](F03-seguridad-identidad.md) | Autenticación e identidad | BR-05, BR-08, BR-09 | AT-F03.01 | Prueba del bloque PASS; alcance parcial |
| RF-03.02 | [F03.02](F03-seguridad-identidad.md) | RBAC/ABAC y contexto | BR-05, BR-08, BR-09 | AT-F03.02 | Prueba del bloque PASS; alcance parcial |
| RF-03.03 | [F03.03](F03-seguridad-identidad.md) | MFA y revocación | BR-05, BR-08, BR-09 | AT-F03.03 | Prueba del bloque PASS; alcance parcial |
| RF-03.04 | [F03.04](F03-seguridad-identidad.md) | Invitaciones y recuperación | BR-05, BR-08, BR-09 | AT-F03.04 | Prueba del bloque PASS; alcance parcial |
| RF-03.05 | [F03.05](F03-seguridad-identidad.md) | Auditoría y protección de borde | BR-05, BR-08, BR-09 | AT-F03.05 | Prueba del bloque PASS; alcance parcial |
| RF-03.06 | [F03.06](F03-seguridad-identidad.md) | Verificación integrada | BR-05, BR-08, BR-09 | AT-F03.06 | Bloqueado; AT transversales pendientes |
| RF-04.01 | [F04.01](F04-core-institucional.md) | Onboarding institucional | BR-05, BR-10, BR-11 | AT-F04.01 | No acreditado |
| RF-04.02 | [F04.02](F04-core-institucional.md) | Campus y organigrama | BR-05, BR-10, BR-11 | AT-F04.02 | No acreditado |
| RF-04.03 | [F04.03](F04-core-institucional.md) | Membresías y ámbito | BR-05, BR-10, BR-11 | AT-F04.03 | No acreditado |
| RF-04.04 | [F04.04](F04-core-institucional.md) | Preferencias institucionales | BR-05, BR-10, BR-11 | AT-F04.04 | No acreditado |
| RF-04.05 | [F04.05](F04-core-institucional.md) | Selector y panel de administración | BR-05, BR-10, BR-11 | AT-F04.05 | No acreditado |
| RF-04.06 | [F04.06](F04-core-institucional.md) | Auditoría de operaciones | BR-05, BR-10, BR-11 | AT-F04.06 | No acreditado |
| RF-05.01 | [F05.01](F05-design-system.md) | Tokens y temas | BR-12 | AT-F05.01 | No acreditado |
| RF-05.02 | [F05.02](F05-design-system.md) | Componentes base | BR-12 | AT-F05.02 | No acreditado |
| RF-05.03 | [F05.03](F05-design-system.md) | Patrones de captura y datos | BR-12 | AT-F05.03 | No acreditado |
| RF-05.04 | [F05.04](F05-design-system.md) | Layout y navegación | BR-12 | AT-F05.04 | No acreditado |
| RF-05.05 | [F05.05](F05-design-system.md) | Internacionalización | BR-12 | AT-F05.05 | No acreditado |
| RF-05.06 | [F05.06](F05-design-system.md) | Auditoría visual y accesibilidad | BR-12 | AT-F05.06 | No acreditado |
| RF-06.01 | [F06.01](F06-studio.md) | Modelo y tipos | BR-05, BR-13, BR-14 | AT-F06.01 | No acreditado |
| RF-06.02 | [F06.02](F06-studio.md) | Editor y previsualización | BR-05, BR-13, BR-14 | AT-F06.02 | No acreditado |
| RF-06.03 | [F06.03](F06-studio.md) | Publicación y versiones | BR-05, BR-13, BR-14 | AT-F06.03 | No acreditado |
| RF-06.04 | [F06.04](F06-studio.md) | Registros y relaciones | BR-05, BR-13, BR-14 | AT-F06.04 | No acreditado |
| RF-06.05 | [F06.05](F06-studio.md) | Permisos y cuotas | BR-05, BR-13, BR-14 | AT-F06.05 | No acreditado |
| RF-06.06 | [F06.06](F06-studio.md) | Migración y pruebas | BR-05, BR-13, BR-14 | AT-F06.06 | No acreditado |
| RF-07.01 | [F07.01](F07-data-excel.md) | Ingesta segura | BR-14, BR-15, BR-16 | AT-F07.01 | Aprobado sandbox PR #20 |
| RF-07.02 | [F07.02](F07-data-excel.md) | Análisis y mapeo | BR-14, BR-15, BR-16 | AT-F07.02 | Aprobado sandbox PR #21 |
| RF-07.03 | [F07.03](F07-data-excel.md) | Staging y validación | BR-14, BR-15, BR-16 | AT-F07.03 | Aprobado sandbox PR #22 |
| RF-07.04 | [F07.04](F07-data-excel.md) | Confirmación transaccional | BR-14, BR-15, BR-16 | AT-F07.04 | Aprobado sandbox PR #23 |
| RF-07.05 | [F07.05](F07-data-excel.md) | Reconciliación y reversión | BR-14, BR-15, BR-16 | AT-F07.05 | Aprobado sandbox PR #24 |
| RF-07.06 | [F07.06](F07-data-excel.md) | Exportaciones y pruebas | BR-14, BR-15, BR-16 | AT-F07.06 | Aprobado sandbox PR #26 |
| RF-08.01 | [F08.01](F08-formula-engine.md) | Lenguaje y tipos | BR-17, BR-18 | AT-F08.01 | Aprobado sandbox PR #28, integrado a main |
| RF-08.02 | [F08.02](F08-formula-engine.md) | Dinero y precisión | BR-17, BR-18 | AT-F08.02 | Aprobado sandbox PR #30, integrado a main |
| RF-08.03 | [F08.03](F08-formula-engine.md) | Dependencias | BR-17, BR-18 | AT-F08.03 | Aprobado sandbox PR #32, integrado a main |
| RF-08.04 | [F08.04](F08-formula-engine.md) | Evaluación y errores | BR-17, BR-18 | AT-F08.04 | Aprobado sandbox PR #34, integrado a main |
| RF-08.05 | [F08.05](F08-formula-engine.md) | Publicación y recalculación | BR-17, BR-18 | AT-F08.05 | PR #36 CI #147/#148 aprobados; integrado a main |
| RF-08.06 | [F08.06](F08-formula-engine.md) | Paridad y aceptación | BR-17, BR-18 | AT-F08.06 | Integrado sandbox PR #38, CI #152/#153/#154 aprobados; aceptación institucional bloqueada |
| RF-09.01 | [F09.01](F09-flow.md) | Modelo y editor visual | BR-07, BR-09, BR-19, BR-20 | AT-F09.01 | PR #40 integrado, CI main #157 aprobado |
| RF-09.02 | [F09.02](F09-flow.md) | Disparadores y simulación | BR-07, BR-09, BR-19, BR-20 | AT-F09.02 | PR #42 integrado, CI #158/#159 aprobados |
| RF-09.03 | [F09.03](F09-flow.md) | Transiciones y asignaciones | BR-07, BR-09, BR-19, BR-20 | AT-F09.03 | PR #44 integrado; CI #163/#164 aprobados |
| RF-09.04 | [F09.04](F09-flow.md) | Workers y tolerancia a fallos | BR-07, BR-09, BR-19, BR-20 | AT-F09.04 | PR #45 integrado; CI #166/#167 aprobados |
| RF-09.05 | [F09.05](F09-flow.md) | Vencimientos y delegación | BR-07, BR-09, BR-19, BR-20 | AT-F09.05 | PR #46 integrado; CI #169/#170 aprobados |
| RF-09.06 | [F09.06](F09-flow.md) | Ejecución integral | BR-07, BR-09, BR-19, BR-20 | AT-F09.06 | PR #47 integrado; CI #172/#173 aprobados, acta institucional pendiente |
| RF-10.01 | [F10.01](F10-notifications.md) | Eventos y destinatarios | BR-20, BR-21 | AT-F10.01 | Integrado PR #48; CI #175/#176 aprobados |
| RF-10.02 | [F10.02](F10-notifications.md) | Plantillas y localización | BR-20, BR-21 | AT-F10.02 | Integrado PR #49; CI #180/#181 aprobados |
| RF-10.03 | [F10.03](F10-notifications.md) | Outbox y worker | BR-20, BR-21 | AT-F10.03 | Candidato sandbox; CI pendiente |
| RF-10.04 | [F10.04](F10-notifications.md) | Programación | BR-20, BR-21 | AT-F10.04 | No acreditado |
| RF-10.05 | [F10.05](F10-notifications.md) | Bandeja y seguimiento | BR-20, BR-21 | AT-F10.05 | No acreditado |
| RF-10.06 | [F10.06](F10-notifications.md) | Integración y aceptación | BR-20, BR-21 | AT-F10.06 | No acreditado |
| RF-11.01 | [F11.01](F11-insights.md) | Diccionario de indicadores | BR-05, BR-22 | AT-F11.01 | No acreditado |
| RF-11.02 | [F11.02](F11-insights.md) | Consultas y permisos | BR-05, BR-22 | AT-F11.02 | No acreditado |
| RF-11.03 | [F11.03](F11-insights.md) | Constructor de dashboards | BR-05, BR-22 | AT-F11.03 | No acreditado |
| RF-11.04 | [F11.04](F11-insights.md) | Reportes y exportación | BR-05, BR-22 | AT-F11.04 | No acreditado |
| RF-11.05 | [F11.05](F11-insights.md) | Rendimiento y frescura | BR-05, BR-22 | AT-F11.05 | No acreditado |
| RF-11.06 | [F11.06](F11-insights.md) | Pruebas de conciliación | BR-05, BR-22 | AT-F11.06 | No acreditado |
| RF-12.01 | [F12.01](F12-operations.md) | Solicitudes y catálogo | BR-19, BR-23, BR-24 | AT-F12.01 | No acreditado |
| RF-12.02 | [F12.02](F12-operations.md) | Bandejas y seguimiento | BR-19, BR-23, BR-24 | AT-F12.02 | No acreditado |
| RF-12.03 | [F12.03](F12-operations.md) | Proyectos y acuerdos | BR-19, BR-23, BR-24 | AT-F12.03 | No acreditado |
| RF-12.04 | [F12.04](F12-operations.md) | Reservas y calendario | BR-19, BR-23, BR-24 | AT-F12.04 | No acreditado |
| RF-12.05 | [F12.05](F12-operations.md) | Documentos y búsqueda | BR-19, BR-23, BR-24 | AT-F12.05 | No acreditado |
| RF-12.06 | [F12.06](F12-operations.md) | Demostración y cierre | BR-19, BR-23, BR-24 | AT-F12.06 | No acreditado |
| RF-13.01 | [F13.01](F13-academic.md) | Catálogos y planes | BR-25, BR-26 | AT-F13.01 | No acreditado |
| RF-13.02 | [F13.02](F13-academic.md) | Periodos y grupos | BR-25, BR-26 | AT-F13.02 | No acreditado |
| RF-13.03 | [F13.03](F13-academic.md) | Docentes y disponibilidad | BR-25, BR-26 | AT-F13.03 | No acreditado |
| RF-13.04 | [F13.04](F13-academic.md) | Cargas y asignaciones | BR-25, BR-26 | AT-F13.04 | No acreditado |
| RF-13.05 | [F13.05](F13-academic.md) | Intercambio y conciliación | BR-25, BR-26 | AT-F13.05 | No acreditado |
| RF-13.06 | [F13.06](F13-academic.md) | Verificación académica | BR-25, BR-26 | AT-F13.06 | No acreditado |
| RF-14.01 | [F14.01](F14-scheduling.md) | Modelo del problema | BR-23, BR-26, BR-27 | AT-F14.01 | No acreditado |
| RF-14.02 | [F14.02](F14-scheduling.md) | Restricciones y preferencias | BR-23, BR-26, BR-27 | AT-F14.02 | No acreditado |
| RF-14.03 | [F14.03](F14-scheduling.md) | Solver y trabajos | BR-23, BR-26, BR-27 | AT-F14.03 | No acreditado |
| RF-14.04 | [F14.04](F14-scheduling.md) | Edición y conflictos | BR-23, BR-26, BR-27 | AT-F14.04 | No acreditado |
| RF-14.05 | [F14.05](F14-scheduling.md) | Publicación y revisiones | BR-23, BR-26, BR-27 | AT-F14.05 | No acreditado |
| RF-14.06 | [F14.06](F14-scheduling.md) | Pruebas de optimización | BR-23, BR-26, BR-27 | AT-F14.06 | No acreditado |
| RF-15.01 | [F15.01](F15-people.md) | Expediente y ciclo de vida | BR-09, BR-28, BR-29 | AT-F15.01 | No acreditado |
| RF-15.02 | [F15.02](F15-people.md) | Políticas y saldos | BR-09, BR-28, BR-29 | AT-F15.02 | No acreditado |
| RF-15.03 | [F15.03](F15-people.md) | Solicitudes y aprobación | BR-09, BR-28, BR-29 | AT-F15.03 | No acreditado |
| RF-15.04 | [F15.04](F15-people.md) | Incidencias y documentación | BR-09, BR-28, BR-29 | AT-F15.04 | No acreditado |
| RF-15.05 | [F15.05](F15-people.md) | Preparación de nómina | BR-09, BR-28, BR-29 | AT-F15.05 | No acreditado |
| RF-15.06 | [F15.06](F15-people.md) | Privacidad y aceptación | BR-09, BR-28, BR-29 | AT-F15.06 | No acreditado |
| RF-16.01 | [F16.01](F16-finance.md) | Libro presupuestario | BR-17, BR-19, BR-30, BR-31 | AT-F16.01 | No acreditado |
| RF-16.02 | [F16.02](F16-finance.md) | Compras y proveedores | BR-17, BR-19, BR-30, BR-31 | AT-F16.02 | No acreditado |
| RF-16.03 | [F16.03](F16-finance.md) | Compromiso y recepción | BR-17, BR-19, BR-30, BR-31 | AT-F16.03 | No acreditado |
| RF-16.04 | [F16.04](F16-finance.md) | Pago a docentes | BR-17, BR-19, BR-30, BR-31 | AT-F16.04 | No acreditado |
| RF-16.05 | [F16.05](F16-finance.md) | Autorizaciones y conciliación | BR-17, BR-19, BR-30, BR-31 | AT-F16.05 | No acreditado |
| RF-16.06 | [F16.06](F16-finance.md) | Pruebas financieras | BR-17, BR-19, BR-30, BR-31 | AT-F16.06 | No acreditado |
| RF-17.01 | [F17.01](F17-assets.md) | Catálogo e infraestructura | BR-24, BR-32 | AT-F17.01 | No acreditado |
| RF-17.02 | [F17.02](F17-assets.md) | QR y acceso | BR-24, BR-32 | AT-F17.02 | No acreditado |
| RF-17.03 | [F17.03](F17-assets.md) | Asignaciones y movimientos | BR-24, BR-32 | AT-F17.03 | No acreditado |
| RF-17.04 | [F17.04](F17-assets.md) | Órdenes de trabajo | BR-24, BR-32 | AT-F17.04 | No acreditado |
| RF-17.05 | [F17.05](F17-assets.md) | Mantenimiento preventivo | BR-24, BR-32 | AT-F17.05 | No acreditado |
| RF-17.06 | [F17.06](F17-assets.md) | Integración QSS y cierre | BR-24, BR-32 | AT-F17.06 | No acreditado |
| RF-18.01 | [F18.01](F18-quality.md) | Objetivos e indicadores | BR-22, BR-24, BR-33 | AT-F18.01 | No acreditado |
| RF-18.02 | [F18.02](F18-quality.md) | Evidencias y documentos | BR-22, BR-24, BR-33 | AT-F18.02 | No acreditado |
| RF-18.03 | [F18.03](F18-quality.md) | Auditorías y hallazgos | BR-22, BR-24, BR-33 | AT-F18.03 | No acreditado |
| RF-18.04 | [F18.04](F18-quality.md) | Acciones correctivas | BR-22, BR-24, BR-33 | AT-F18.04 | No acreditado |
| RF-18.05 | [F18.05](F18-quality.md) | Encuestas y revisiones | BR-22, BR-24, BR-33 | AT-F18.05 | No acreditado |
| RF-18.06 | [F18.06](F18-quality.md) | Reporte y aceptación | BR-22, BR-24, BR-33 | AT-F18.06 | No acreditado |
| RF-19.01 | [F19.01](F19-connect.md) | Inventario y contratos | BR-05, BR-20, BR-34 | AT-F19.01 | No acreditado |
| RF-19.02 | [F19.02](F19-connect.md) | Adaptadores y credenciales | BR-05, BR-20, BR-34 | AT-F19.02 | No acreditado |
| RF-19.03 | [F19.03](F19-connect.md) | Sincronización e identidades | BR-05, BR-20, BR-34 | AT-F19.03 | No acreditado |
| RF-19.04 | [F19.04](F19-connect.md) | Webhooks seguros | BR-05, BR-20, BR-34 | AT-F19.04 | No acreditado |
| RF-19.05 | [F19.05](F19-connect.md) | Operación y recuperación | BR-05, BR-20, BR-34 | AT-F19.05 | No acreditado |
| RF-19.06 | [F19.06](F19-connect.md) | Pruebas contractuales | BR-05, BR-20, BR-34 | AT-F19.06 | No acreditado |
| RF-20.01 | [F20.01](F20-assist.md) | Casos de uso y política | BR-05, BR-35 | AT-F20.01 | No acreditado |
| RF-20.02 | [F20.02](F20-assist.md) | Consultas autorizadas | BR-05, BR-35 | AT-F20.02 | No acreditado |
| RF-20.03 | [F20.03](F20-assist.md) | Propuestas de Studio/Flow | BR-05, BR-35 | AT-F20.03 | No acreditado |
| RF-20.04 | [F20.04](F20-assist.md) | Seguridad y privacidad | BR-05, BR-35 | AT-F20.04 | No acreditado |
| RF-20.05 | [F20.05](F20-assist.md) | Uso, calidad y observabilidad | BR-05, BR-35 | AT-F20.05 | No acreditado |
| RF-20.06 | [F20.06](F20-assist.md) | Evaluación y cierre | BR-05, BR-35 | AT-F20.06 | No acreditado |
| RF-21.01 | [F21.01](F21-saas.md) | Planes y capacidades | BR-05, BR-20, BR-36, BR-37 | AT-F21.01 | No acreditado |
| RF-21.02 | [F21.02](F21-saas.md) | Suscripción y onboarding | BR-05, BR-20, BR-36, BR-37 | AT-F21.02 | No acreditado |
| RF-21.03 | [F21.03](F21-saas.md) | Cuotas y derechos | BR-05, BR-20, BR-36, BR-37 | AT-F21.03 | No acreditado |
| RF-21.04 | [F21.04](F21-saas.md) | Facturación e integración | BR-05, BR-20, BR-36, BR-37 | AT-F21.04 | No acreditado |
| RF-21.05 | [F21.05](F21-saas.md) | Suspensión, salida y soporte | BR-05, BR-20, BR-36, BR-37 | AT-F21.05 | No acreditado |
| RF-21.06 | [F21.06](F21-saas.md) | Pruebas comerciales | BR-05, BR-20, BR-36, BR-37 | AT-F21.06 | No acreditado |
| RF-22.01 | [F22.01](F22-performance.md) | SLO y escenarios | BR-38 | AT-F22.01 | No acreditado |
| RF-22.02 | [F22.02](F22-performance.md) | Baseline y telemetría | BR-38 | AT-F22.02 | No acreditado |
| RF-22.03 | [F22.03](F22-performance.md) | DB y caché | BR-38 | AT-F22.03 | No acreditado |
| RF-22.04 | [F22.04](F22-performance.md) | Workers e importaciones | BR-38 | AT-F22.04 | No acreditado |
| RF-22.05 | [F22.05](F22-performance.md) | Resiliencia y capacidad | BR-38 | AT-F22.05 | No acreditado |
| RF-22.06 | [F22.06](F22-performance.md) | Cierre de rendimiento | BR-38 | AT-F22.06 | No acreditado |
| RF-23.01 | [F23.01](F23-security-review.md) | Amenazas e inventario | BR-05, BR-06, BR-08, BR-39 | AT-F23.01 | No acreditado |
| RF-23.02 | [F23.02](F23-security-review.md) | Cadena de suministro | BR-05, BR-06, BR-08, BR-39 | AT-F23.02 | No acreditado |
| RF-23.03 | [F23.03](F23-security-review.md) | Autorización y datos | BR-05, BR-06, BR-08, BR-39 | AT-F23.03 | No acreditado |
| RF-23.04 | [F23.04](F23-security-review.md) | Integraciones e IA | BR-05, BR-06, BR-08, BR-39 | AT-F23.04 | No acreditado |
| RF-23.05 | [F23.05](F23-security-review.md) | Recuperación e incidentes | BR-05, BR-06, BR-08, BR-39 | AT-F23.05 | No acreditado |
| RF-23.06 | [F23.06](F23-security-review.md) | Revisión independiente | BR-05, BR-06, BR-08, BR-39 | AT-F23.06 | No acreditado |
| RF-24.01 | [F24.01](F24-pilot.md) | Acuerdo y alcance | BR-02, BR-40 | AT-F24.01 | No acreditado |
| RF-24.02 | [F24.02](F24-pilot.md) | Discovery y datos | BR-02, BR-40 | AT-F24.02 | No acreditado |
| RF-24.03 | [F24.03](F24-pilot.md) | Migración de prueba | BR-02, BR-40 | AT-F24.03 | No acreditado |
| RF-24.04 | [F24.04](F24-pilot.md) | Capacitación y UAT | BR-02, BR-40 | AT-F24.04 | No acreditado |
| RF-24.05 | [F24.05](F24-pilot.md) | Medición y soporte | BR-02, BR-40 | AT-F24.05 | No acreditado |
| RF-24.06 | [F24.06](F24-pilot.md) | Go/no-go del piloto | BR-02, BR-40 | AT-F24.06 | No acreditado |
| RF-25.01 | [F25.01](F25-production.md) | Gobierno comercial y legal | BR-03, BR-37, BR-39, BR-40 | AT-F25.01 | No acreditado |
| RF-25.02 | [F25.02](F25-production.md) | Infraestructura y secretos | BR-03, BR-37, BR-39, BR-40 | AT-F25.02 | No acreditado |
| RF-25.03 | [F25.03](F25-production.md) | Release y migraciones | BR-03, BR-37, BR-39, BR-40 | AT-F25.03 | No acreditado |
| RF-25.04 | [F25.04](F25-production.md) | Continuidad y monitoreo | BR-03, BR-37, BR-39, BR-40 | AT-F25.04 | No acreditado |
| RF-25.05 | [F25.05](F25-production.md) | Soporte y ciclo de vida | BR-03, BR-37, BR-39, BR-40 | AT-F25.05 | No acreditado |
| RF-25.06 | [F25.06](F25-production.md) | Liberación y aceptación final | BR-03, BR-37, BR-39, BR-40 | AT-F25.06 | No acreditado |

## Pruebas cruzadas
| Caso | Dominio | Fases | Evidencia |
|---|---|---|---|
| AT-X01 | Aislamiento de instituciones | 02,03,04,06,11,15,17,23 | Pendiente |
| AT-X02 | Autorización y sesión | 03,04,15,23 | Pendiente |
| AT-X03 | Studio y versionado | 06,12,23 | Pendiente |
| AT-X04 | Excel seguro e idempotente | 07,12,23 | Pendiente |
| AT-X05 | Precisión y reproducibilidad | 08,11,16 | Pendiente |
| AT-X06 | Flujos concurrentes | 03,04,09,12,15,16,17,23 | Pendiente |
| AT-X07 | Entrega y recordatorios | 10,12 | Pendiente |
| AT-X08 | Accesibilidad | 05,22,23,24 | Pendiente |
| AT-X09 | Backup y recuperación | 02,23,25 | Pendiente |
| AT-X10 | Seguridad web y archivos | 03,23 | Pendiente |
| AT-X11 | Reportes y conciliación | 11,12,15,18 | Pendiente |
| AT-X12 | Horarios | 14 | Pendiente |
| AT-X13 | Presupuesto y pagos docentes | 16 | Pendiente |
| AT-X14 | Activos y calidad | 17,18 | Pendiente |
| AT-X15 | Conectores | 19,23 | Pendiente |
| AT-X16 | IA | 20,23 | Pendiente |
| AT-X17 | SaaS | 21 | Pendiente |
| AT-X18 | Carga y resiliencia | 22,25 | Pendiente |
| AT-X19 | Incidente y hardening | 23,25 | Pendiente |
| AT-X20 | Piloto y producción | 24,25 | Pendiente |

## Evidencia disponible y límites
El CI de main posterior a PR #1 (SHA 61f8790934fcda8b08133a473076442959ed56dc, ejecución 48235586515) fue exitoso. Las seis unitarias de tests/engine.test.mjs cubren dinero básico, validación, CSV, escape, transiciones simples y conflictos horarios. No acreditan ningún AT-X de extremo a extremo ni las fases completas de servidor. La actualización documental no modifica esa evidencia.
