# AULENTIS — Release gates y gobernanza de fases v1.0

## Estados canónicos
- PLANIFICADO: especificación y requisitos existentes, sin evidencia de implementación.
- EN DESARROLLO: rama/PR y cambios identificados.
- PARCIAL: hay código o prueba limitada, faltan criterios de alcance.
- CANDIDATO: todos los bloques declarados entregados, evidencia en revisión.
- BLOQUEADO: dependencia, permiso, decisión o prueba crítica pendiente.
- CERRADO: todos los Must y AT aplicables acreditados, acta aceptada y main validado.

No se cambia a CERRADO por tener documentación o porque compile. F24 y F25 requieren autorización externa y prueba operativa real.

## Puertas comunes
| Gate | Evidencia mínima | Bloqueo |
|---|---|---|
| G01 Alcance | RF, BR, AT, ADR y dependencias revisados | requisito crítico ambiguo |
| G02 Código | PR, SHA, revisión, contratos/migración/lockfile | cambios no reproducibles |
| G03 Calidad | lint, typecheck, build y tests del SHA final | CI fallido u omitido sin justificación |
| G04 Seguridad | permisos negativos, RLS, sesiones y escaneo aplicables | riesgo crítico o aislamiento sin verificar |
| G05 Datos | fixtures, reconciliación, upgrade/rollback | pérdida, fuga o corrupción |
| G06 Operación | telemetría, runbook, alertas, recuperación según fase | servicio crítico sin soporte |
| G07 UX | pruebas de flujo, teclado, responsive y accesibilidad | flujo esencial inaccesible |
| G08 Cierre | matriz actualizada, acta, CI de main y riesgos | evidencia no aceptada |
| G09 Piloto | autorización, UAT, privacidad y conciliación | cliente no autorizado o UAT crítico fallido |
| G10 Producción | contrato, go/no-go, SLA, DR, soporte y flags | ausencia de autorización o recuperación |

## Proceso por bloque
1. Crear issue con Fxx.yy, enlazar RF/BR/AT y asignar dueño; confirmar dependencias.
2. Rama desde main; implementación, test, docs, evidencia y análisis de riesgo. No introducir datos reales.
3. PR con resultado de CI, pruebas negativas, plan de rollback y cambios de contrato. No fusionar con CI fallido.
4. Tras merge, verificar main; actualizar registro de progreso, no marcar pruebas no ejecutadas.
5. Cerrar fase con acta, pendientes clasificados y responsables. Riesgos críticos nunca se aceptan por conveniencia.

## Formato de acta
Fase, versión, SHA, PR, alcance, RF/AT, evidencias, riesgos, ADR, migraciones, rollback, resultados CI, pendientes, decisión y firmas (producto/ingeniería/seguridad/dominio según aplique). Ver [plantilla](../progress/PHASE_EVIDENCE_TEMPLATE.md).

## Releases
Alpha técnica F00–F05; MVP interno F06–F12; beta institucional sintética F13–F19; RC F20–F23; piloto F24; GA F25. Feature flags deben aplicarse en servidor. Si se anticipa un módulo comercial, requiere las mismas puertas de seguridad, datos, piloto y producción para ese alcance; no es una excepción de seguridad.
