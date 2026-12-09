# F00 — Acta de gobierno y alcance interno v1.0

**Decisión del propietario:** el 8 de diciembre de 2026, Celiz Daniel solicitó cerrar F00 y F01 tras las validaciones técnicas de F01. Se registra aprobación de la fundación y del alcance interno sintético, no autorización de CESUN ni certificación productiva. PR #9, base fc8a67d; evidencia técnica anterior 9429433. Cierre efectivo al CI verde en main.

## F00.01 — Discovery sintético
Proceso de referencia: solicitud de compra ficticia; no representa un procedimiento de CESUN. AS-IS hipotético: plantilla local → revisión manual → aprobación → registro consolidado. TO-BE: carga CSV/XLSX → staging y validación → envío → aprobación secuencial → reporte autorizado. Los datos reales (archivo, propietario, volumen, excepciones, tiempos y firma institucional) están sin confirmar.

| Columna/decisión/salida | Tipo y criterio sintético | Dueño funcional (rol) |
|---|---|---|
| folio | UUID, único por institución | Operaciones |
| concepto | texto obligatorio, no vacío | Solicitante |
| departamento | referencia a catálogo sintético | Administración |
| importe | unidad menor entera, no negativa, MXN explícito; no usar flotante | Finanzas |
| fecha | civil ISO YYYY-MM-DD | Solicitante |
| total | suma exacta de importes con misma moneda; no mezcla de monedas | Finanzas |
| aprobación | orden Jefatura → Finanzas; rechazo termina proceso; responsable autorizado | Jefatura/Finanzas |
| reporte | conteos por estado y total por moneda; solo scope otorgado | Finanzas |
| excepción | falta de campo, duplicado o rechazo → impedir confirmación/registrar resultado | Operaciones |

Fixture sintético de aceptación: dos partidas de 1200 y 3400 centavos MXN, total 4600; fechas válidas; folios distintos. Flujo: draft→pending→pending→approved, rechazo es terminal. Ver pruebas de motor F01 y governance.test.mjs. Periodicidad hipotética diaria; volumen inicial dos filas. Sin macros ni conexiones, fórmulas limitadas a suma; no se ejecuta archivo importado. No usar esta ficha como política institucional. Pendiente: entrevistas, muestras anonimizadas, catálogo real, periodicidad, SLA, matriz de aprobaciones, volumen, excepciones y dueños identificados por la universidad (R01; F24).

## F00.02 — PRD y prioridades
- **Must:** RF de matriz v1.0 (156, 26 fases), obligaciones BR (40), AT específicos (156) y suites transversales (20); criterios por ficha y release gates obligatorios en su alcance.
- **Should:** mejoras de ergonomía y configuraciones secundarias tras cumplir Must; no modifican puertas ni calendario.
- **Could:** extensiones y conectores adicionales después del MVP, solo con revisión de alcance.
- Etapas: F00–F05 fundación; F06–F12 MVP interno; F13–F19 expansión sintética; F20–F23 candidato; F24 piloto autorizado; F25 lanzamiento con contrato. Excluidos del MVP: datos reales, nómina, calificaciones oficiales, contabilidad, cobros/pagos reales, integraciones productivas y despliegue comercial.
- Fuente de RF: Master Specification + ficha de fase v1.0 + matriz; prioridad Must por ficha, versión v1.0. Responsable de entrega por fase: ingeniería para F01–03, F05–10, F19–20, F22–23; producto/dominio para F00, F04, F11–18, F21, F24–25. Responsables de dominio: Operaciones F12, Académico F13–14, RRHH F15, Finanzas F16, Activos F17, Calidad F18. Son roles y no firmas externas. Propietario de producto: Celiz Daniel. Ingeniería implementa; seguridad/privacidad verifica por fase; cada dueño institucional debe ser identificado en F24.
- Ver [trazabilidad](../phases/TRACEABILITY_MATRIX.md) y [reglas](../specifications/BUSINESS_RULES.md). Validación automática de correspondencia 156 RF/AT únicos y 40 BR en governance.test.mjs.

## F00.03 — Decisiones estructurales
Se aprueban como baseline interno las decisiones del [registro ADR](../specifications/ADR_REGISTER.md); las candidatas futuras conservan prueba de viabilidad obligatoria. Ningún proveedor queda contratado. La elección de framework API (NestJS candidato) se valida al iniciar F02/F03; hoy HTTP mínimo. Las decisiones pueden revertirse por ADR y pruebas, no por migraciones destructivas.

## F00.04 — Privacidad y riesgos
| Categoría | Tratamiento técnico interno | Criterio para uso futuro |
|---|---|---|
| Fixtures ficticios | permitidos sin nombres o identificadores reales | verificar etiqueta demo |
| Datos personales y académicos/RH | prohibidos en demo y repositorio | autorización, finalidad, clasificación, permisos y minimización |
| Financiero y credenciales | prohibidos en demo; no registrar secreto | secreto gestionado, roles, auditoría, conciliación |
| Adjuntos/exportaciones | solo fixtures, sin conexión externa | clasificación, retención y cuotas autorizadas |
| Telemetría | metadatos técnicos allowlist, sin PII | política de retención aprobada y acceso restringido |

Responsable real del tratamiento, encargado, base aplicable, avisos, consentimiento cuando proceda, transferencias, residencia, retención y derechos: por determinar con universidad y revisión legal antes de F24. No se presume base legal ni consentimiento. R02/R03/R06/R08/R09/R11/R15/R16 permanecen bloqueos de operación real hasta las puertas correspondientes; no se aceptan como riesgos de producción. R01 bloquea validación institucional. Plan: revisión por responsable de privacidad/legal antes de cualquier muestra real o piloto.

## F00.05 — Revisión de contratos
- UUID opaco, instante UTC, fecha civil y zona IANA; dinero en entero menor seguro y moneda explícita; idempotencia validada, persistencia diferida a F02/F09; auditoría, permisos y compatibilidad quedan en contratos y BR.
- Registro ADR v1.0 canónico: números del documento Architecture original son históricos y no equivalentes. Health sin prefijo versionado por ser operativo; negocio bajo /api/v1. NestJS es candidato, no implementación actual. No se confunden rutas candidatas con implementadas.
- Pruebas de consistencia: RF/AT y BR; pruebas negativas de contratos y motor; controles reales de RLS/OIDC, auditoría durable, E2E, reconciliación y recuperación solo se acreditan en sus fases.

## F00.06 — Decisión y pendientes
Producto: aprobación del propietario registrada en conversación. Ingeniería: revisión técnica de documentación y evidencia CI; no se simulan firmas humanas independientes de seguridad/legal/dominio. Aceptación limitada al desarrollo interno con datos ficticios. F00 interno cerrado cuando main quede verde; validación institucional no realizada, expresamente bloqueada hasta F24. Pendientes no bloqueantes para desarrollar F02: discovery externo, aprobación jurídica y de proveedores, políticas reales, seguridad/aislamiento aún sin implementación. Todos siguen bloqueando piloto/producción. Rollback: revertir commit/PR de gobierno y registrar nueva versión; no modificar datos.
