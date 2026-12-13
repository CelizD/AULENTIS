# Acta técnica candidata — F09 Automatizaciones

**Decisión:** candidato sandbox, no constituye cierre de fase, autorización institucional, piloto ni producción. Base main `d843e9f786f119faf37b6cab097a0b0f473deadc`. RF-09.06, AT-F09.06 / AT-X06, BR-07/09/19/20.

| RF / AT | Evidencia |
|---|---|
| F09.01 Modelo/editor | PR #40, CI main #157 aprobado |
| F09.02 Disparadores/simulación | PR #42, CI #158/#159 aprobados |
| F09.03 Transiciones/asignación | PR #44, CI #163/#164 aprobados |
| F09.04 Workers/fallos | PR #45, CI #166/#167 aprobados |
| F09.05 Plazos/delegación | PR #46 integrado, CI #169/#170 aprobados; CI main #171 pendiente de resultado al preparar candidato |
| F09.06 Integral | Rama feat/f09-integrated-execution, prueba HTTP/DB/worker y acta; CI de candidato pendiente |

## Escenarios de aceptación técnica

El fixture reutiliza una institución de prueba ya provisionada y crea sujetos sintéticos independientes, esquema Studio publicado y workflow v2 con condición, preparación, aprobación Jefatura y Finanzas, registro interno, intención de notificar y dos terminales. No representa una política real de compras.

| Caso | Verificación reproducible |
|---|---|
| Simulación | Predice rechazo; no crea run ni aplica efectos. |
| Rechazo | Jefatura aprueba, Finanzas rechaza; historial terminal sin jobs ni recibos. |
| Reenvío y concurrencia | Una nueva ejecución con cantidad corregida; dos starts con mismo UUID crean un solo run; el anterior permanece inmutable. |
| Versiones | Se publica workflow v4 y trigger v2 durante una ejecución v2/trigger v1. Ruta nueva cambia; ejecución anterior conserva workflow, trigger y esquema fijados. |
| Delegación y permisos | Jefatura delega de forma exclusiva, original denegado; carrera de dos decisiones, un ganador; Finanzas solo actor designado. |
| Recuperación | Claim simultáneo, abandono de lease, recuperación y fencing; dos acciones secuenciales producen exactamente un recibo por acción. |
| Escalamiento | Dos workers compiten por vencimiento de Finanzas, un escalamiento; sustituto identificado rechaza; sin jobs. |
| Timeout | Sin sustituto, run failed con DEADLINE_EXPIRED; no decisiones tardías, no acción posterior. |
| Cancelación | Tras dos aprobaciones, cancelación de acción con lease en curso, trabajador anterior no puede finalizar ni crear recibo. |
| Auditoría | Revisión continua, causa única por transición (decisión/job/vencimiento), actor y pin correctos; actor de inicio y causa visibles solo a admin, sin secretos; aislamiento HTTP y RLS. |

`apps/api/tests/workflow-integrated.integration.mjs` integrado en `scripts/test-database.sh` (`pnpm test:db`). Regresiones F09.01–05 cubren publicación inválida, simulación sin escrituras, autorización, guard SQL, backoff, dead-letter, revocación, expiración de delegado y calendario. El fixture de F09.05 cierra su tarea pendiente para no contaminar el worker integral. La prueba respeta el límite real de 60 solicitudes/minuto: no se modifica la protección. Primera ejecución alcanzó 429 por verificaciones redundantes; se redujeron consultas sin relajar seguridad.

**Evidencia local:** PostgreSQL 16 aislado, 25 scripts en el orden de CI (35/35 casos aprobados, 0 fallos); Node 22.22.0 / pnpm 10.28.2, 121/121 unitarias; format, typecheck, lint y build aprobados. Restauración Docker, Keycloak, navegador y CI del candidato pendientes. La ejecución final de AT-F09.06 aprobó sin modificar el rate limit.

## Puertas de salida

- [ ] CI del SHA candidato y de main completos y aprobados, incluyendo Docker/Keycloak, navegador y restauración.
- [ ] Revisión formal de contratos, permisos, segregación adicional entre niveles, reglas de negocio y ejemplos de compra autorizados.
- [ ] Acta firmada por propietario/producto, ingeniería y seguridad; cierre F03.06 y dependencias institucionales según gates.
- [ ] Validación de carga, operación, retención, recuperación y accesibilidad; sin riesgo crítico aceptado.

**Límites:** reenvío v1 es una nueva ejecución explícita, no enlazada ni reapertura, y la separación entre Jefatura y Finanzas depende de asignar sujetos distintos. No se ejecutan pagos, compras, correos, webhooks ni suscripciones reales; solo recibos internos sintéticos. No se prueban datos institucionales. Una disponibilidad de worker simulada por lease abandonado no equivale a prueba de desastre real.

## Operación y reversión

El bloque no introduce migración, dependencia ni cambio de transición; añade trazabilidad de lectura para admin, HTML, contrato y prueba. Si falla cualquier AT, bloquear la promoción y corregir/repetir CI. Revertir F09.06 preserva las tablas y el historial de F09.01–05; no eliminar datos ni reescribir versiones. Para detener workers sandbox, usar el runbook de [acciones](../specifications/WORKFLOW_ACTIONS_V1.md) y [vencimientos](../specifications/WORKFLOW_DEADLINES_V1.md). Ingeniería conserva evidencia; producto y seguridad deben aprobar las políticas reales.
