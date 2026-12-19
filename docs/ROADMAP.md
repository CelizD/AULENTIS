# AULENTIS — Development Roadmap v1.0

**Baseline normativo interno aprobado · 26 fases · 156 bloques · Validación institucional pendiente.**

## 00. Autoridad, producto y límites
Este roadmap desarrolla la [Master Specification](MASTER_SPECIFICATION.md) sin cambiar el orden F00–F25. Las fases son puertas de evidencia, no fechas prometidas. Un prototipo local no equivale a un ERP productivo. CESUN es cliente potencial; toda necesidad específica es hipótesis hasta discovery autorizado. No se autoriza tratamiento de información real, cobro, integración ni despliegue por este documento.

Referencias: [planes individuales](phases/README.md), [reglas de negocio](specifications/BUSINESS_RULES.md), [contratos API](specifications/API_CONTRACTS.md), [testing](specifications/TESTING_SPECIFICATION.md), [trazabilidad](phases/TRACEABILITY_MATRIX.md), [release gates](specifications/RELEASE_GATES.md), [decisiones](specifications/ADR_REGISTER.md), [riesgos](specifications/RISK_REGISTER.md).

## 01. Hitos y estrategia de versiones
- F00–F05 Fundación: contratos, migraciones, identidad, organización y UI. Datos ficticios únicamente.
- F06–F12 MVP interno: Studio, Excel, fórmulas, Flow, notificaciones, reportes y operaciones. Demostración vertical con dos tenants de prueba. No comercial ni productivo.
- F13–F19 Expansión académica/administrativa: catálogos, horarios, RRHH, finanzas, activos, calidad e integraciones. Los procesos se validan por dominio y las conexiones externas siguen deshabilitadas sin autorización.
- F20–F23 Release candidate: IA consultiva, SaaS, carga y hardening. Alcance habilitado explícitamente y controles de servidor; los módulos no certificados no se liberan.
- F24–F25 Piloto y GA: acuerdo de universidad, UAT, privacidad, seguridad y go-live. Sin estos hitos no hay lanzamiento comercial, aunque el código esté construido.

## 02. Dependencias y secuencia
Ruta canónica F00→F01→…→F25. Las dependencias mínimas permiten cortes verticales únicamente si las interfaces están congeladas y pruebas de integración disponibles. No equivalen a autorización automática de paralelismo. F14 necesita un catálogo de aulas y capacidades mínimo acordado con F17; implementar el contrato mínimo en F13/F14, completar inventario en F17 y revalidar solver antes de producción. F07 aplica schema de F06, F09 utiliza contratos de F08; F10 usa outbox de F09. Seguridad, auditoría, privacidad, accesibilidad, idempotencia y observabilidad empiezan en la primera fase que las necesite. La ruta crítica temporal requiere estimaciones y capacidad del equipo.

## 03. Matriz maestra de fases
| Fase | Entrega | Dependencias mínimas | Reglas | Puerta específica | Situación inicial |
|---|---|---|---|---|---|
| [F00](phases/F00-especificaciones.md) | Gobierno y alcance | — | BR-01, BR-02 | Acta, ADR, alcance y trazabilidad aprobados | Cierre interno aprobado; discovery externo pendiente |
| [F01](phases/F01-arquitectura-base.md) | Repositorio y arquitectura | 00 | BR-03, BR-04 | Instalación congelada, CI y smoke | Cierre técnico aprobado, efectivo tras CI de main; ver acta F01 |
| [F02](phases/F02-base-datos.md) | Persistencia y aislamiento | 01 | BR-05, BR-06, BR-07 | AT-X01/09, roles y migraciones reproducibles | Integrado a main; CI PostgreSQL y CI de main aprobados |
| [F03](phases/F03-seguridad-identidad.md) | Identidad y permisos | 02 | BR-05, BR-08, BR-09 | AT-X01/02/10, OIDC, MFA y revocación | Integrado a main; CI 69/69; cierre bloqueado por [F03.06 #12](https://github.com/CelizD/AULENTIS/issues/12) y aceptación de seguridad |
| [F04](phases/F04-core-institucional.md) | Core institucional | 02,03 | BR-05, BR-10, BR-11 | Onboarding, scopes y auditoría | Cierre técnico 6/6 en PR #14, CI 69/69 incluyendo main |
| [F05](phases/F05-design-system.md) | Design system | 01,04 | BR-12 | AT-X08 y flujos accesibles | PR #15 integrado a main por autorización del propietario; cierre técnico, AT-X08 manual pendiente |
| [F06](phases/F06-studio.md) | Constructor de aplicaciones | 02–05 | BR-05, BR-13, BR-14 | AT-X03: esquema versionado y validación | F06.01–05 integrados, main #111 aprobado; F06.06 candidato de cierre técnico, ver acta y CI del PR |
| [F07](phases/F07-data-excel.md) | Migración Excel | 06 | BR-14, BR-15, BR-16 | AT-X04, importaciones conciliadas | F07.01–F07.06 integrados sandbox (PR #26, CI #132/#133/#134); acta formal pendiente |
| [F08](phases/F08-formula-engine.md) | Fórmulas | 06,07 | BR-17, BR-18 | AT-X05, exactitud y dependencias | F08.01 integrado a main PR #28, CI #135/#136/#137 aprobados; F08.02 integrado a main PR #30, CI #138/#139 aprobados; F08.03 grafo e invalidación selectiva integrado a main PR #32, CI #141/#142 aprobados; F08.04 evaluador integrado PR #34, CI #144/#145 aprobados; F08.05 integrado a main PR #36, CI #147/#148 aprobados; F08.06 integrado PR #38, CI #152/#153/#154 aprobados; [aceptación institucional bloqueada](progress/F08_CLOSURE_CANDIDATE.md) |
| [F09](phases/F09-flow.md) | Automatizaciones | 03,06,08 | BR-07, BR-09, BR-19, BR-20 | AT-X06, concurrencia y auditoría | F09.06 integrado PR #47, CI #172/#173 aprobados; [aceptación institucional pendiente](progress/F09_CLOSURE_CANDIDATE.md) |
| [F10](phases/F10-notifications.md) | Notificaciones | 09 | BR-20, BR-21 | AT-X07, entrega trazable | [F10.03 candidato sandbox](progress/F10_NOTIFICATIONS.md) |
| [F11](phases/F11-insights.md) | Dashboards y reportes | 06–10 | BR-05, BR-22 | AT-X11, conciliación y filtros | Conteos locales |
| [F12](phases/F12-operations.md) | Operaciones | 09–11 | BR-19, BR-23, BR-24 | E2E Excel→flujo→reporte | Plantillas locales |
| [F13](phases/F13-academic.md) | Académico | 04,12 | BR-25, BR-26 | Catálogos, carga y periodos íntegros | Plantillas de horas y horarios |
| [F14](phases/F14-scheduling.md) | Horarios | 13; capacidad F17 | BR-23, BR-26, BR-27 | AT-X12, solver y publicación validada | Detección básica de conflictos |
| [F15](phases/F15-people.md) | Recursos humanos | 03,09,12 | BR-09, BR-28, BR-29 | Acceso, saldos y autorización | Plantilla permisos |
| [F16](phases/F16-finance.md) | Finanzas | 08,09,13,15 | BR-17, BR-19, BR-30, BR-31 | AT-X13, conciliación exacta | Plantillas y cálculo básico |
| [F17](phases/F17-assets.md) | Activos | 04,12 | BR-24, BR-32 | AT-X14, inventario e historial | Plantilla mantenimiento |
| [F18](phases/F18-quality.md) | Calidad | 10–12 | BR-22, BR-24, BR-33 | AT-X14, evidencias y cierre | Plantilla de evidencias |
| [F19](phases/F19-connect.md) | Integraciones | 03,09,13–18 | BR-05, BR-20, BR-34 | AT-X15, contratos y sandbox | Pendiente de APIs autorizadas |
| [F20](phases/F20-assist.md) | IA | 03,06,09,11,19 | BR-05, BR-35 | AT-X16, evaluación de seguridad | Pendiente |
| [F21](phases/F21-saas.md) | Suscripciones | 04,19 | BR-05, BR-20, BR-36, BR-37 | AT-X17, cuotas y estados | Modelo conceptual |
| [F22](phases/F22-performance.md) | Rendimiento | 11,19,21 | BR-38 | AT-X18, carga y SLO | Sin mediciones |
| [F23](phases/F23-security-review.md) | Hardening | 02–22 | BR-05, BR-06, BR-08, BR-39 | AT-X19, auditoría y restore | Sin auditoría acreditada |
| [F24](phases/F24-pilot.md) | Piloto | 23 + autorización | BR-02, BR-40 | AT-X20, UAT y aceptación | Bloqueado por institución |
| [F25](phases/F25-production.md) | Producción | 24 + go-live | BR-03, BR-37, BR-39, BR-40 | AT-X20, operación y continuidad | Bloqueado por piloto/infraestructura |

## 04. Plan de trabajo y navegación
### F00 — Gobierno y alcance
- F00.01: Discovery y archivos Excel.
- F00.02: Alcance y prioridades.
- F00.03: Decisiones técnicas.
- F00.04: Privacidad y riesgos.
- F00.05: Contratos y requisitos cruzados.
- F00.06: Puerta de gobierno.
[Plan completo, diseño, AT y registro de evidencias](phases/F00-especificaciones.md).

### F01 — Repositorio y arquitectura
- F01.01: Estructura modular.
- F01.02: Toolchain reproducible.
- F01.03: Contratos base.
- F01.04: Ambientes e infraestructura.
- F01.05: Pipeline y suministro.
- F01.06: Observabilidad y cierre.
[Plan completo, diseño, AT y registro de evidencias](phases/F01-arquitectura-base.md).

### F02 — Persistencia y aislamiento
- F02.01: Migraciones por dominio.
- F02.02: Instituciones y jerarquía.
- F02.03: RLS y permisos mínimos.
- F02.04: Transacciones y concurrencia.
- F02.05: Auditoría y retención base.
- F02.06: Migración y recuperación.
[Plan completo, diseño, AT y registro de evidencias](phases/F02-base-datos.md).

### F03 — Identidad y permisos
- F03.01: Autenticación e identidad.
- F03.02: RBAC/ABAC y contexto.
- F03.03: MFA y revocación.
- F03.04: Invitaciones y recuperación.
- F03.05: Auditoría y protección de borde.
- F03.06: Verificación integrada.
[Plan completo, diseño, AT y registro de evidencias](phases/F03-seguridad-identidad.md).

### F04 — Core institucional
- F04.01: Onboarding institucional.
- F04.02: Campus y organigrama.
- F04.03: Membresías y ámbito.
- F04.04: Preferencias institucionales.
- F04.05: Selector y panel de administración.
- F04.06: Auditoría de operaciones.
[Plan completo, diseño, AT y registro de evidencias](phases/F04-core-institucional.md).

### F05 — Design system
- F05.01: Tokens y temas.
- F05.02: Componentes base.
- F05.03: Patrones de captura y datos.
- F05.04: Layout y navegación.
- F05.05: Internacionalización.
- F05.06: Auditoría visual y accesibilidad.
[Plan completo, diseño, AT y registro de evidencias](phases/F05-design-system.md).

### F06 — Constructor de aplicaciones
- F06.01: Modelo y tipos.
- F06.02: Editor y previsualización.
- F06.03: Publicación y versiones.
- F06.04: Registros y relaciones.
- F06.05: Permisos y cuotas.
- F06.06: Migración y pruebas.
[Plan completo, diseño, AT y registro de evidencias](phases/F06-studio.md).

### F07 — Migración Excel
- F07.01: Ingesta segura.
- F07.02: Análisis y mapeo.
- F07.03: Staging y validación.
- F07.04: Confirmación transaccional.
- F07.05: Reconciliación y reversión.
- F07.06: Exportaciones y pruebas.
[Plan completo, diseño, AT y registro de evidencias](phases/F07-data-excel.md).

### F08 — Fórmulas
- F08.01: Lenguaje y tipos.
- F08.02: Dinero y precisión.
- F08.03: Dependencias.
- F08.04: Evaluación y errores.
- F08.05: Publicación y recalculación.
- F08.06: Paridad y aceptación.
[Plan completo, diseño, AT y registro de evidencias](phases/F08-formula-engine.md).

### F09 — Automatizaciones
- F09.01: Modelo y editor visual.
- F09.02: Disparadores y simulación.
- F09.03: Transiciones y asignaciones.
- F09.04: Workers y tolerancia a fallos.
- F09.05: Vencimientos y delegación.
- F09.06: Ejecución integral.
[Plan completo, diseño, AT y registro de evidencias](phases/F09-flow.md).

### F10 — Notificaciones
- F10.01: Eventos y destinatarios.
- F10.02: Plantillas y localización.
- F10.03: Outbox y worker.
- F10.04: Programación.
- F10.05: Bandeja y seguimiento.
- F10.06: Integración y aceptación.
[Plan completo, diseño, AT y registro de evidencias](phases/F10-notifications.md).

### F11 — Dashboards y reportes
- F11.01: Diccionario de indicadores.
- F11.02: Consultas y permisos.
- F11.03: Constructor de dashboards.
- F11.04: Reportes y exportación.
- F11.05: Rendimiento y frescura.
- F11.06: Pruebas de conciliación.
[Plan completo, diseño, AT y registro de evidencias](phases/F11-insights.md).

### F12 — Operaciones
- F12.01: Solicitudes y catálogo.
- F12.02: Bandejas y seguimiento.
- F12.03: Proyectos y acuerdos.
- F12.04: Reservas y calendario.
- F12.05: Documentos y búsqueda.
- F12.06: Demostración y cierre.
[Plan completo, diseño, AT y registro de evidencias](phases/F12-operations.md).

### F13 — Académico
- F13.01: Catálogos y planes.
- F13.02: Periodos y grupos.
- F13.03: Docentes y disponibilidad.
- F13.04: Cargas y asignaciones.
- F13.05: Intercambio y conciliación.
- F13.06: Verificación académica.
[Plan completo, diseño, AT y registro de evidencias](phases/F13-academic.md).

### F14 — Horarios
- F14.01: Modelo del problema.
- F14.02: Restricciones y preferencias.
- F14.03: Solver y trabajos.
- F14.04: Edición y conflictos.
- F14.05: Publicación y revisiones.
- F14.06: Pruebas de optimización.
[Plan completo, diseño, AT y registro de evidencias](phases/F14-scheduling.md).

### F15 — Recursos humanos
- F15.01: Expediente y ciclo de vida.
- F15.02: Políticas y saldos.
- F15.03: Solicitudes y aprobación.
- F15.04: Incidencias y documentación.
- F15.05: Preparación de nómina.
- F15.06: Privacidad y aceptación.
[Plan completo, diseño, AT y registro de evidencias](phases/F15-people.md).

### F16 — Finanzas
- F16.01: Libro presupuestario.
- F16.02: Compras y proveedores.
- F16.03: Compromiso y recepción.
- F16.04: Pago a docentes.
- F16.05: Autorizaciones y conciliación.
- F16.06: Pruebas financieras.
[Plan completo, diseño, AT y registro de evidencias](phases/F16-finance.md).

### F17 — Activos
- F17.01: Catálogo e infraestructura.
- F17.02: QR y acceso.
- F17.03: Asignaciones y movimientos.
- F17.04: Órdenes de trabajo.
- F17.05: Mantenimiento preventivo.
- F17.06: Integración QSS y cierre.
[Plan completo, diseño, AT y registro de evidencias](phases/F17-assets.md).

### F18 — Calidad
- F18.01: Objetivos e indicadores.
- F18.02: Evidencias y documentos.
- F18.03: Auditorías y hallazgos.
- F18.04: Acciones correctivas.
- F18.05: Encuestas y revisiones.
- F18.06: Reporte y aceptación.
[Plan completo, diseño, AT y registro de evidencias](phases/F18-quality.md).

### F19 — Integraciones
- F19.01: Inventario y contratos.
- F19.02: Adaptadores y credenciales.
- F19.03: Sincronización e identidades.
- F19.04: Webhooks seguros.
- F19.05: Operación y recuperación.
- F19.06: Pruebas contractuales.
[Plan completo, diseño, AT y registro de evidencias](phases/F19-connect.md).

### F20 — IA
- F20.01: Casos de uso y política.
- F20.02: Consultas autorizadas.
- F20.03: Propuestas de Studio/Flow.
- F20.04: Seguridad y privacidad.
- F20.05: Uso, calidad y observabilidad.
- F20.06: Evaluación y cierre.
[Plan completo, diseño, AT y registro de evidencias](phases/F20-assist.md).

### F21 — Suscripciones
- F21.01: Planes y capacidades.
- F21.02: Suscripción y onboarding.
- F21.03: Cuotas y derechos.
- F21.04: Facturación e integración.
- F21.05: Suspensión, salida y soporte.
- F21.06: Pruebas comerciales.
[Plan completo, diseño, AT y registro de evidencias](phases/F21-saas.md).

### F22 — Rendimiento
- F22.01: SLO y escenarios.
- F22.02: Baseline y telemetría.
- F22.03: DB y caché.
- F22.04: Workers e importaciones.
- F22.05: Resiliencia y capacidad.
- F22.06: Cierre de rendimiento.
[Plan completo, diseño, AT y registro de evidencias](phases/F22-performance.md).

### F23 — Hardening
- F23.01: Amenazas e inventario.
- F23.02: Cadena de suministro.
- F23.03: Autorización y datos.
- F23.04: Integraciones e IA.
- F23.05: Recuperación e incidentes.
- F23.06: Revisión independiente.
[Plan completo, diseño, AT y registro de evidencias](phases/F23-security-review.md).

### F24 — Piloto
- F24.01: Acuerdo y alcance.
- F24.02: Discovery y datos.
- F24.03: Migración de prueba.
- F24.04: Capacitación y UAT.
- F24.05: Medición y soporte.
- F24.06: Go/no-go del piloto.
[Plan completo, diseño, AT y registro de evidencias](phases/F24-pilot.md).

### F25 — Producción
- F25.01: Gobierno comercial y legal.
- F25.02: Infraestructura y secretos.
- F25.03: Release y migraciones.
- F25.04: Continuidad y monitoreo.
- F25.05: Soporte y ciclo de vida.
- F25.06: Liberación y aceptación final.
[Plan completo, diseño, AT y registro de evidencias](phases/F25-production.md).

## 05. Procedimiento de ejecución
1. Leer AGENTS, especificaciones y fase. Inspeccionar main y abrir issue/PR con el ID del bloque.
2. Confirmar contratos y riesgos; implementar incremento con migraciones compatibles, pruebas negativas y feature flags cuando aplique.
3. Ejecutar pruebas unitarias, integración, seguridad y E2E según riesgo; lint, typecheck, build y revisión de dependencias. Adjuntar evidencia de SHA exacto y CI.
4. Actualizar trazabilidad y acta, registrar limitaciones y pendientes. Integrar solo con CI verde y revisión. Verificar CI de main.
5. Cerrar fase exclusivamente si todos los Must y puertas AT están acreditados; elevar contradicciones y bloqueos. Consultar [Release gates](specifications/RELEASE_GATES.md).

## 06. Control de cambios y riesgos
Todo cambio estructural recibe ADR; todo cambio de negocio actualiza BR, RF, AT y contratos. Cambios incompatibles requieren migración, deprecación y reversión. No alterar cálculo, privacidad, autorización o integración por conveniencia. Ingeniería valida viabilidad, producto alcance, seguridad riesgo, responsable de dominio exactitud. El calendario y presupuesto se definen con el equipo y el cliente.

## 07. Definition of done del producto
Todos los Must del alcance comercial trazados, tests AT y transversales aprobados, datos conciliados, aislamiento y sesión comprobados, sin vulnerabilidades críticas conocidas, SLO/DR medidos, soporte operativo, piloto aceptado y go-live autorizado. Mantener los módulos no certificados deshabilitados. Este documento no acredita ninguna fase cerrada.

## 08. Migración documental desde v0.1
La primera versión tenía cuatro bloques resumidos por fase. La v1.0 sustituye el desglose por seis bloques con requisitos, entregables y AT individuales. Los nombres de los IDs conservan el prefijo Fxx, pero algunos ordinales se redistribuyeron por dominio; los IDs de v0.1 no se consideran evidencia ni tareas cerradas. Cualquier seguimiento previo se reconcilia por título y alcance antes de trasladar su estado. La numeración v1.0 queda estable a partir de esta revisión.

