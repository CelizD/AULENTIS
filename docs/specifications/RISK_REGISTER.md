# AULENTIS — Registro inicial de riesgos v1.0

Prioridad cualitativa provisional; propietarios son roles candidatos, no personas asignadas. Revisar por fase y no cerrar riesgo sin evidencia.

| ID | Riesgo / señal | Impacto | Mitigación y criterio | Responsable candidato | Fase |
|---|---|---|---|---|---|
| R01 | Procesos CESUN desconocidos | Alto | discovery autorizado, ejemplos anonimizados y UAT | Producto | F00/F24 |
| R02 | Fuga cross-tenant | Crítico | RLS, claves compuestas, permisos y AT-X01 | Seguridad/DB | F02/F03/F23 |
| R03 | Demo local con datos reales | Crítico | aviso, no usar datos reales, migrar backend autenticado | Producto/Seguridad | F01–F03 |
| R04 | Excel con macros/archivos maliciosos | Alto | cuarentena, cuotas y parser no ejecutable; AT-X04 | Data | F07 |
| R05 | Divergencia de fórmulas y redondeo | Alto | reglas aprobadas, exactitud y golden tests | Dominio/Finanzas | F08/F16 |
| R06 | Aprobación duplicada o sin permiso | Crítico | transacción, revisión, segregación, AT-X06 | Flow/Seguridad | F09 |
| R07 | Horario inviable publicado | Alto | restricciones duras y validador independiente | Académico | F14 |
| R08 | Exposición de RH o evidencias | Crítico | clasificación, scopes y retención | RH/Seguridad | F15/F18 |
| R09 | Sobrepresupuesto o ajuste incorrecto | Crítico | libro exacto, carreras, conciliación y AT-X13 | Finanzas | F16 |
| R10 | API externa inexistente | Alto | contrato, sandbox y fallback manual autorizado | Integraciones | F19 |
| R11 | IA fuga datos o ejecuta acción crítica | Crítico | tool gateway, allowlist, confirmación y AT-X16 | Seguridad/IA | F20 |
| R12 | Cuota o suspensión destruye datos | Alto | entitlements, exportación, retención y AT-X17 | SaaS | F21 |
| R13 | Capacidad no medida | Alto | baseline y carga reproducible, AT-X18 | Operación | F22 |
| R14 | Dependencias sin lockfile/licencia | Alto | instalación congelada, SBOM y SCA | Ingeniería | F01/F23 |
| R15 | Backup irrecuperable | Crítico | prueba restore y RPO/RTO medidos | Operación | F02/F23/F25 |
| R16 | Piloto/producción sin autorización | Crítico | go/no-go, privacidad, contrato y UAT | Producto/Legal | F24/F25 |
| R17 | Desviación de alcance y fases superficiales | Alto | RF/BR/AT, evidencia y gates | Producto/Ingeniería | Todas |

## Revisión F00/F01
R01 está abierto y bloquea validación institucional; R03 mitigado para demo sintética, continúa bloqueo de datos reales; R14 mitigado por lockfile, CI y auditoría (0 altas/críticas). Residual glob moderado: Ingeniería/Data, revisar F07; obligaciones de licencias antes de distribución. Los riesgos críticos de producción de la tabla permanecen abiertos hasta su fase de prueba. No se acepta ninguno para uso real.

## Revisión F03
R02 mitigación parcial mediante sesión, RBAC/ABAC, RLS y pruebas negativas; no cerrar hasta proveedor real, revisión de scopes y pruebas integrales. R03/R16 siguen abiertos para datos reales. Rate limit distribuido, OTP y recuperación real pendientes. Ver acta candidata F03.
