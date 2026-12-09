# F02 — Acta de integración técnica
Fecha: 9 dic 2026. Alcance sintético; no autoriza producción.
- PR #10, SHA técnico c42b2afe02847d8a499c7929dfd658ea14c85aef.
- CI push [48246592568](https://github.com/CelizD/AULENTIS/actions/runs/48246592568) y PR [48246609569](https://github.com/CelizD/AULENTIS/actions/runs/48246609569): 23/23 cada uno.
- Integrado por solicitud del propietario en main SHA 4e55db6f208af44da3b6628a91ec3ea39a22b5d7. CI de main [48304049356](https://github.com/CelizD/AULENTIS/actions/runs/48304049356): 23/23.
- AT-F02.01–06: migraciones 001–004, FKs compuestas, roles y RLS, concurrencia, outbox/auditoría, restore cifrado y comparación de snapshots. Evidencia en packages/database/tests e integración pnpm test:db.
- AT-X01 y AT-X09 acreditados en alcance PostgreSQL sintético; no certifican caché/export E2E, staging institucional, RPO/RTO contractual ni DR productivo.
- Rollback: detener tráfico, restaurar backup aislado y verificar checksum/recuentos y RLS; no borrar migraciones ni datos históricos. Revisión de operador y seguridad antes de producción.
**Dictamen:** integrado y validado técnicamente en main, sin aprobación de producción ni cierre de casos transversales futuros.
