# AULENTIS
Plataforma de gestión y automatización universitaria de Volantius.

## Estado
Prototipo local con datos ficticios. No es un ERP certificado, ni está conectado a CESUN. Las fases de piloto y producción requieren autorización y evidencia externa.

## Desarrollo
Requiere Node.js 22.22.0 y pnpm 10.28.2 (Corepack).
```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```
Abrir http://localhost:3000. El prototipo guarda sus registros en el navegador; no debe utilizarse con datos personales o reales. No proporciona autenticación ni aislamiento de usuarios en producción.

Monorepo: apps/web (demo), apps/api (health), apps/worker (idle), packages/domain, contracts, runtime, database y ui. Consulte docs/progress/F01_FOUNDATION.md para ejecución local, Compose y reversión.

Consulte docs/MASTER_SPECIFICATION.md, docs/ROADMAP.md y docs/SECURITY.md. El esquema SQL es una propuesta no conectada al prototipo. Las pruebas de integración, carga, migración, autorización e integraciones externas son requisitos de liberación.

© 2026 Volantius. Todos los derechos reservados, salvo autorización expresa. CESUN es un posible cliente, no un patrocinador ni una institución asociada confirmada.
