# F02 — PostgreSQL y aislamiento

**Estado inicial:** Parcial: esquema SQL propuesto; no ejecutado ni conectado.

**Dependencias:** F01

## Trabajo de implementación
- [ ] F02.01 Modelar instituciones, campus, identidad, dominios y claves compuestas.
- [ ] F02.02 Crear migraciones versionadas y seeds ficticios.
- [ ] F02.03 Aplicar RLS y permisos de menor privilegio con rol de aplicación sin BYPASSRLS.
- [ ] F02.04 Probar migración desde cero, aislamiento, claves cruzadas y respaldo/restauración.

## Entregables obligatorios
- Migraciones aplicables y ERD
- Matriz de políticas y grants
- Pruebas SQL de aislamiento

## Criterios de aceptación
- [ ] Tenant A no puede leer, modificar ni referenciar tenant B
- [ ] Migración y restauración verificadas
- [ ] Revisar código, documentación, pruebas aplicables y CI del commit de cierre.

## Registro de evidencias
- Commit/PR de implementación: pendiente de vincular.
- Pruebas y resultados: pendientes de acreditar para el cierre.
- Responsable de aceptación: por designar.

Esta ficha define trabajo y criterios de cierre; no certifica que la fase esté terminada. No utilizar información real de CESUN sin autorización.
