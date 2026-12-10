# F05 — Design system
Base: main beb9a7078a98a4172925c44c676715bde6a3b133, CI 48453141137, PR #14 cerrado técnicamente.
## F05.01 — Tokens y temas (candidato)
Paquete compartido `packages/ui/globals.css`: tokens semánticos de color, escala tipográfica/espacial, radios, altura mínima de controles, foco y estados. Tema sistema (preferencia del navegador), claro y oscuro explícitos; controles nativos con color-scheme; soporte de forced-colors.
Marca: AULENTIS azul o verde petróleo, pares de acción preauditados. No se aceptan colores/CSS arbitrarios ni se cambia el branding institucional persistente de F04; el selector de apariencia es una vista previa de demo temporal, no un cambio de tenant ni autorización. No se solicita ninguna fuente externa: Inter/Geist cuando estén instaladas, fuentes del sistema de respaldo; empaquetado de fuentes queda pendiente de decisión/licencia.
Contraste: pruebas de las declaraciones CSS reales en cinco combinaciones de tema/marca (4.5:1 texto normal, 3:1 controles/foco); correspondencia entre preferencia automática y explícita, contraste de navegación y aria-current. `node --test tests/design-tokens.test.mjs`: 7/7 local. CI del candidato pendiente.
No acredita WCAG 2.2 AA integral ni AT-X08 todavía. Validación real de lector, teclado, formularios, layout responsive y panel HTML autenticado corresponden a siguientes bloques. El prototipo permanece sintético y sin permisos reales.
Rollback: revertir cambios de UI y documentación, sin migraciones ni cambios de sesión.
## Siguiente
F05.02 componentes reutilizables tipados; F05.03 patrones de datos; F05.04 navegación; F05.05 i18n; F05.06 auditoría integral.
