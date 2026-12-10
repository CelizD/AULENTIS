# F04 — Acta definitiva de cierre técnico
Alcance sintético, sin producción ni datos reales. PR #14; base F04.05 16db91b86ad4aa8362aee9d09483d3c4647cee30.

| Bloque | Evidencia anterior | Resultado |
|---|---|---|
| F04.01 | 34cbc7658872a7a30311558a6824c23ee6ed19f6, CI 48314394334 / 48314410989 | 46/46 |
| F04.02 | 97e0e5a4b13f119e90b4a9b3d9c06c2b3a638b1f, CI 48354346781 / 48354362964 | 46/46 |
| F04.03 | a171f168755547cb7516e2e0a299285ffadec319, CI 48370362401 intento 2 / 48370373452 | 46/46 |
| F04.04 | 868f8f97598198cd226eb8e8af4b79e990d00378, CI 48399990519 / 48400006677 | 46/46 |
| F04.05 | 16db91b86ad4aa8362aee9d09483d3c4647cee30, CI 48436702475 / 48436712423 | 46/46 |
| F04.06 | apps/api/tests/audit.integration.mjs; packages/database/tests/audit-snapshot.mjs; pnpm test:db | 46/46 — 3e23f531265b0c8a98b224bb46a6516326813f59, CI 48452616777 / 48452623440 |

## Puertas y límites
AT-X01/02/06 aplicados al dominio institucional: SQL y HTTP contra PostgreSQL real, MFA/roles, conflicto de revisión y preservación de historia; regresión Keycloak real separada. No se acredita exportación, workflow de aprobaciones/outbox, seguridad de campo, accesibilidad E2E ni piloto de fases futuras. F03.06 sigue abierto (#12). Auditoría operativa autenticada no equivale a registro de seguridad institucional completo; sin atribuir solicitudes sin sesión ni operador humano. F05 tendrá diseño y accesibilidad global.
Rollback: detener escrituras, retirar rutas/servicio si necesario, conservar migraciones 007–012 y eventos históricos; recuperación cifrada en DB aislada y comparación de hashes/permisos. No borrar historial. La prueba es sintética, no SLA contractual.

## Dictamen
CERRADO TÉCNICO: propietario autorizó; PR #14 fusionado en beb9a7078a98a4172925c44c676715bde6a3b133; CI de main 48453141137 (23/23), total final 69/69. Aprobación externa de seguridad/operación institucional pendiente; no implica autorización productiva. Evidencias finales se registran en PR #14.

