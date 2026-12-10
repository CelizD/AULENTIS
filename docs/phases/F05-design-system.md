# F05 — Design System, experiencia y accesibilidad

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F01, F04.  
**Situación comprobada / alcance actual:** Layout responsive y CSS inicial sin auditoría de accesibilidad.

## 01. Objetivo y alcance
Convertir el CSS inicial en un sistema de diseño reutilizable y verificable para operación administrativa intensiva.

**Incluye / límites:** Componentes, interacción, estado y navegación; sin reglas de dominio duplicadas en UI.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F01, F04).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** Tokens, componentes, patrones de formulario/tabla, rutas y estados.

**Interfaces candidatas:** Componentes tipados: Field, DataTable, Dialog, ConfirmAction, EmptyState, ErrorState, LoadingState, AppShell. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Accesibilidad WCAG 2.2 AA como objetivo; nunca usar color como único estado; textos y moneda locales; UI no es control de seguridad.

## 04. Work breakdown y aceptación por bloque
Los identificadores F05.01–F05.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F05.01 — Tokens y temas
- **RF-05.01 / prioridad:** Must.
- **Implementación:** Definir paleta AULENTIS, Inter/Geist, escalas, estados, contraste y modo oscuro; branding bajo límites.
- **Entregable:** Tokens CSS y documentación de temas.
- **AT-F05.01:** Contraste de textos y controles cumple objetivo; marca configurable no reduce legibilidad.
- **Evidencia:** `node --test tests/design-tokens.test.mjs` 7/7; CI 46/46. Ver [registro F05](../progress/F05_DESIGN_SYSTEM.md). Estado: validado en rama.

### F05.02 — Componentes base
- **RF-05.02 / prioridad:** Must.
- **Implementación:** Crear botones, campos, selector, tabla, diálogo, notificación y navegación; composición tipada.
- **Entregable:** Catálogo de componentes y pruebas.
- **AT-F05.02:** Componentes soportan teclado, foco, disabled y error sin duplicación de estilos.
- **Evidencia:** catálogo /design-system, `node tests/browser-ui.mjs` en CI, typecheck local. Estado: validado en rama; CI 48/48.

### F05.03 — Patrones de captura y datos
- **RF-05.03 / prioridad:** Must.
- **Implementación:** Diseñar formularios largos, validación por campo, tablas paginadas, filtros y confirmaciones destructivas.
- **Entregable:** Patrones reutilizables y estados de recuperación.
- **AT-F05.03:** Error de validación mantiene entrada y enfoca campo; tabla soporta vacío/carga/error.
- **Evidencia:** `node tests/browser-ui.mjs` catálogo local aprobado; CI de demo completa 48/48 aprobado. Estado: validado en rama.

### F05.04 — Layout y navegación
- **RF-05.04 / prioridad:** Must.
- **Implementación:** Crear shell multi-campus, breadcrumb, búsqueda, menú según permisos y responsive.
- **Entregable:** Diseños escritorio/tablet/móvil.
- **AT-F05.04:** Rutas esenciales funcionan a 360 px y escritorio; controles no quedan inaccesibles.
- **Evidencia:** CI 48460726924 / 48460734349, 50/50; Chrome a 360/768/1280. Estado: validado en rama.

### F05.05 — Internacionalización
- **RF-05.05 / prioridad:** Must.
- **Implementación:** Etiquetas traducibles, fecha/moneda/zonas explícitas, pluralización y mensajes de error.
- **Entregable:** Catálogo es/en y pruebas locales.
- **AT-F05.05:** Cambiar idioma no cambia valores ni lógica; monedas no son ambiguas.
- **Evidencia:** pruebas unitarias de localización y navegador; traducción de editores y mensajes, idioma de documento y errores activos. CI 48547895008 / 48547904428, 50/50, validación técnica en rama.

### F05.06 — Auditoría visual y accesibilidad
- **RF-05.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Ejecutar pruebas automatizadas y manuales con teclado y lector; revisar formularios, contraste y diálogos.
- **Entregable:** Informe a11y, capturas y regresiones.
- **AT-F05.06:** AT-X08: sin hallazgos críticos abiertos; flujos esenciales completables con teclado.
- **Evidencia:** auditoría AX automatizada y capturas; [revisión manual pendiente](../progress/F05_ACCESSIBILITY.md). No acredita AT-X08 integral.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-05.01 | F05.01 | AT-F05.01: Tokens y temas | Contraste 7/7; CI 46/46 |
| RF-05.02 | F05.02 | AT-F05.02: Componentes base | CI 48/48 aprobado |
| RF-05.03 | F05.03 | AT-F05.03: Patrones de captura y datos | CI 48/48 aprobado |
| RF-05.04 | F05.04 | AT-F05.04: Layout y navegación | CI 50/50 |
| RF-05.05 | F05.05 | AT-F05.05: Internacionalización | CI 50/50 aprobado |
| RF-05.06 | F05.06 | AT-F05.06: Auditoría visual y accesibilidad | CI 50/50 previo; cierre manual pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F05.01–F05.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F05.01 | PR #15 / 11e40bc | CI 48454405736 / 48454430283, 46/46 | Aprobado en rama | Ingeniería |
| F05.02 | PR #15 / e669fb1 | CI 48455479979 / 48455486227, 48/48 | Aprobado en rama | Ingeniería |
| F05.03 | PR #15 / c2e2075 | CI 48456458324 / 48456464890, 48/48 | Aprobado en rama | Ingeniería |
| F05.04 | PR #15 / 09ea6dd | CI 48460726924 / 48460734349 | Aprobado en rama | Ingeniería |
| F05.05 | PR #15 / f4c0247 | CI 48547895008 / 48547904428 | Aprobado técnicamente en rama | Ingeniería |
| F05.06 | PR #15 / f4c0247 | Auditoría automática CI 50/50; incremento de cierre en validación | Lector real y aceptación pendientes | Ingeniería / propietario |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.

