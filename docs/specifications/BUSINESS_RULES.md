# AULENTIS — Business Rules v1.0 (propuesta)

Reglas comunes del producto, complementadas por los invariantes de cada fase. Las políticas de institución, finanzas, RRHH, retención y aprobación siguen pendientes de validación. Un valor candidato no debe codificarse como norma universal sin decisión aprobada.

| ID | Dominio | Regla normativa propuesta |
|---|---|---|
| BR-01 | Gobierno | Requisito tiene fuente, dueño, prioridad, versión, RF y AT; no cambiar alcance sin registro. |
| BR-02 | Autorización institucional | CESUN es prospecto; no usar datos reales ni conectar servicios sin permiso escrito y finalidad definida. |
| BR-03 | Reproducibilidad | Lockfile, SHA, ambiente y evidencia de CI permiten repetir build y pruebas. |
| BR-04 | Contratos | Validación en servidor; errores tipados, sin detalles privados, contratos versionados. |
| BR-05 | Aislamiento | Institución/campus/área/registro/campo se restringen en servidor; deny by default; UI no otorga permisos. |
| BR-06 | Persistencia | FK compuesta evita relaciones cruzadas; RLS y runtime no-owner sin BYPASSRLS; contexto transaccional. |
| BR-07 | Integridad | Mutación atómica, idempotency key y revisión esperada; el evento de outbox se confirma con datos. |
| BR-08 | Identidad | Sesión verificada y activa, MFA privilegiado, revocación al perder membresía. |
| BR-09 | Auditoría | Actor, scope, acción, resultado, instante y requestId; sin secretos; historial protegido. |
| BR-10 | Organigrama | Jerarquía sin ciclos, desactivación conserva históricos, onboarding transaccional. |
| BR-11 | Configuración | Configuración versionada; zona IANA y moneda ISO explícitas; cambio no reinterpreta históricos. |
| BR-12 | Accesibilidad | Flujos críticos accesibles con teclado, foco y etiqueta; color no es único indicador. |
| BR-13 | Studio | Versión publicada inmutable; registro referencia schema_version; incompatibilidad requiere plan. |
| BR-14 | Validación | API/importador aplican mismo schema, tipos, campos obligatorios y permisos; no confiar cliente. |
| BR-15 | Ingesta Excel | No ejecutar macros/fórmulas/conexiones; cuotas comprimido/expandido; mapeo explícito, preview sin writes. |
| BR-16 | Reconciliación | Cada importación tiene procedencia, huella, resultado por fila, totales y rollback autorizado. |
| BR-17 | Dinero | Unidades menores enteras, ISO currency y redondeo versionado; no sumar monedas sin conversión explícita. |
| BR-18 | Fórmulas | AST allowlist determinista; sin eval; detectar ciclos, errores y límites; versiones inmutables. |
| BR-19 | Aprobaciones | Transición válida, actor autorizado y separación de funciones según política; decisión auditable. |
| BR-20 | Eventos | Outbox durable, deduplicación, reintentos acotados y DLQ; efectos externos idempotentes cuando sea posible. |
| BR-21 | Notificaciones | Preferencias, alcance y payload mínimo; plantilla y zona versionadas; enlaces reautorizan. |
| BR-22 | Métricas | Definición versionada con fuente, periodo, unidad, filtros y alcance; agregación autorizada. |
| BR-23 | Reservas | Recursos exclusivos no se solapan; intervalos [inicio,fin); publicar/confirmar transaccionalmente. |
| BR-24 | Adjuntos | Escaneo, cuotas, hash, clasificación, acceso por vínculo autorizado y retención. |
| BR-25 | Periodos académicos | Plan y periodo cerrado preservan historial; reapertura explícita auditada. |
| BR-26 | Carga académica | Asignación válida por docente, materia, grupo, campus, disponibilidad y vigencia. |
| BR-27 | Solver | Restricción dura jamás se compensa con peso blando; validar independientemente antes de publicar. |
| BR-28 | RRHH | Expediente privado y reglas laborales aprobadas; acceso mínimo y retención definida. |
| BR-29 | Saldos de permisos | Saldos por movimientos y política vigente; reservas concurrentes no exceden saldo permitido. |
| BR-30 | Presupuesto | Disponibilidad = aprobado−comprometido−ejercido según política; reversos/ajustes referencian origen. |
| BR-31 | Pago docente | Tarifa y reglas versionadas, lote conciliado, corrección por ajuste; sin transferencias autónomas. |
| BR-32 | Activos | ID único por tenant, historial de custodia, QR opaco, órdenes y vencimientos idempotentes. |
| BR-33 | Calidad | Evidencia versionada, hallazgo y verificación autorizada; no afirmar acreditación automática. |
| BR-34 | Conectores | Scoping, secret manager, firma/replay, destinos permitidos, checkpoint y reconciliación. |
| BR-35 | IA | Modelo no otorga permisos; herramientas allowlist; propuestas requieren validación humana; sin acciones críticas. |
| BR-36 | Licencias | Derechos/entitlements aplicados en servidor y cuotas transaccionales; plan contratado versionado. |
| BR-37 | Salida de cliente | Suspensión no borra datos; exportación y retención según contrato; soporte temporal auditado. |
| BR-38 | Rendimiento | Metas solo se declaran cumplidas con carga, ambiente y método medidos; logs sin PII. |
| BR-39 | Riesgo y recuperación | Cero riesgos críticos conocidos abiertos; restauración, rollback y alertas verificadas. |
| BR-40 | Go-live | Piloto, UAT, contrato, privacidad, seguridad, soporte y aprobación explícita antes de liberar. |

## Casos ambiguos que exigen decisión de dominio
- Dinero y nómina: redondeo por concepto/lote, fracciones de hora, impuestos, excepciones y moneda de cuenta. No usar flotantes binarios como registro financiero autoritativo.
- Fechas: instante UTC para evento y zona institucional para calendario; fechas sin hora conservan naturaleza de fecha civil; periodos no se deducen de zona del servidor.
- Autorización: quién puede sustituir, delegar, autoaprobar, liberar presupuesto, reabrir periodo y verificar hallazgo; exigir matriz firmada.
- Datos: diferencia entre borrador, publicado, archivado, eliminado por política y reversado; retención y ejercicio de derechos revisados por responsable.

En cualquier contradicción, registrar ADR o cambio de negocio; no sustituir requisitos de usuario con supuestos. Consultar [trazabilidad](../phases/TRACEABILITY_MATRIX.md).
