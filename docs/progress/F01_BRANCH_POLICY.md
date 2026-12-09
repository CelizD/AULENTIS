# F01 — Política operativa de ramas
- main recibe PRs revisados; no push directo para cambios de aplicación.
- CI verify en SHA exacto requerido antes de integrar; verificar main después.
- La cuenta de CI solo tiene contents: read; no credenciales de producción.
- No aprobar cambios de lockfile sin revisar licencias y hallazgos de auditoría.
- Los cambios de protección administrativa de GitHub requieren confirmar reglas efectivas; esta política documental no implica que estén configuradas.
