# F08.06 — Paridad y aceptación v1

RF-08.06 / AT-F08.06 / AT-X05 / BR-17, BR-18. Alcance de sandbox sintético; no es certificación de pagos ni autorización de piloto. [Issue #37](https://github.com/CelizD/AULENTIS/issues/37).

## Oráculo y reproducibilidad

El corpus versionado `tests/fixtures/formula-parity-corpus.mjs` contiene entradas Studio tipadas, expresiones DSL, fórmulas equivalentes de hoja de cálculo, resultados de dominio esperados independientemente definidos y diferencias explícitas. Incluye 27 casos, 43 salidas comparables y cinco salvaguardas de dominio sin equivalente obligatorio en hojas de cálculo. Cuatro escenarios de pago docente, datos totalmente ficticios, cubren 20 salidas de base, bruto, deducción, neto y proporción. No representan contratos, impuestos, retenciones ni reglas reales.

La referencia `tests/fixtures/formula-parity-reference.json` almacena las salidas reales de un XLSX sintético generado con ExcelJS y recalculado independientemente con LibreOffice Calc (versión observada: LibreOfficeDev 26.8.0.0.alpha0 2c87e51eeaa2b413ff4ae097b2705eea1995d8e5). El SHA-256 del corpus es `6dea6abffa01344d8232fad28d01b52c4be909bb887395e151c017ac54d007a4`. Se comprobó la regeneración contra esa referencia. Es compatibilidad con fórmulas de hoja de cálculo, **no ejecución ni certificación de Microsoft Excel**; la versión alpha es una limitación de esta evidencia.

El script de captura utiliza exclusivamente fixtures mantenidos en el repositorio, genera un workbook temporal sin macros ni conexiones externas, ejecuta Calc headless con perfil temporal aislado y lee resultados cacheados. No acepta archivos de usuario, fórmulas arbitrarias ni ubicaciones externas. La captura no se expone en API, UI ni worker. No ejecutar hojas institucionales sin autorización, anonimización y revisión de contenido activo.

La comparación de enteros, decimales canónicos y dinero es exacta. Dinero de hoja expresado en unidades mayores se convierte exactamente a unidades menores del código de moneda declarado en el fixture; roles y tipos de moneda no se infieren del formato visual. No hay tolerancia numérica ni conversión FX implícita. Los errores se comparan por su semántica tipada (p. ej. división por cero), no por texto localizado. Se compara cada salida con el dominio esperado y con la referencia independiente; el hash y conjunto exacto de claves previenen resultados faltantes, extra u obsoletos.

## Resultado local y discrepancias

| Grupo | Resultado |
|---|---|
| Total | 43 comparaciones: 34 coincidentes, 9 explicadas, 0 inesperadas |
| Pago docente | 20/20 salidas coinciden en los cuatro casos sintéticos |
| Salvaguardas | 5/5: overflow entero y monetario, entero inválido, falta de entrada y presupuesto |
| Integración | Publicación, ejecución real del worker PostgreSQL, idempotencia, aislamiento/MFA, historia y recálculo selectivo |

Las nueve diferencias **explicadas en sandbox** se fijan individualmente por ambos resultados exactos; cambiar cualquiera de ellos o hacer desaparecer una diferencia sin revisión falla la suite. No equivalen a aprobación institucional.

| Fixture | AULENTIS | Calc | Causa |
|---|---|---|---|
| round_tie_even_positive | 1.24 | 1.25 | HALF_EVEN_TIE |
| round_tie_even_negative | -1.24 | -1.25 | HALF_EVEN_TIE |
| money_half_cent | 2 centavos MXN | 3 centavos MXN | HALF_EVEN_TIE |
| money_negative_half_cent | -2 centavos MXN | -3 centavos MXN | HALF_EVEN_TIE |
| money_round_dollars | 200 centavos MXN | 300 centavos MXN | HALF_EVEN_TIE |
| money_sum_blank | null | 1000 centavos MXN | NULL_PROPAGATION |
| decimal_blank_add | null | 10 | NULL_PROPAGATION |
| if_blank | null | 2 | NULL_PROPAGATION |
| mixed_currency | FORMULA_VALIDATION/CURRENCY_MISMATCH | 30 sin moneda | CURRENCY_GUARD |

AULENTIS propone half_even, null explícito y rechazo de suma entre monedas sin política aprobada; Calc aplicó su comportamiento en estos fixtures. No alterar el motor ni autorizar diferencias por conveniencia. El dominio institucional debe revisar y aprobar/rediseñar cada regla; un cambio requiere contrato versionado y nueva evidencia.

## Ejecución y reportes

- `pnpm --silent run formula:parity`: JSON determinista; salida 0 si la suite sintética pasa, 1 si hay discrepancia inesperada, salvaguarda fallida o referencia inválida.
- `pnpm formula:parity:reference`: verificación opcional con `soffice` disponible; recalcula el XLSX sintético y compara contra el archivo versionado. El CI ordinario no instala Calc; consume la referencia congelada.
- `node scripts/refresh-formula-parity-reference.mjs --write`: renovación explícita, solo revisar y versionar con el cambio del corpus y la explicación correspondiente. No regenerar el oráculo para ocultar una regresión.
- `pnpm test`: seis unitarias nuevas y regresiones previas.
- `pnpm test:db`: incluye `apps/api/tests/formula-parity.integration.mjs`, publicación, cola, worker, resultados históricos y cambio de entrada selectivo con verificación de valores precisos y de registro origen intacto.
- `pnpm --silent run formula:parity:gate`: JSON idéntico y salida 2 si sandbox pasa pero aceptación institucional sigue bloqueada; salida 1 si hay fallo técnico. No es un bypass de cierre.

CI genera `artifacts/f08/parity-report.json` y publica el artefacto `f08-formula-parity` incluso ante fallo. El reporte contiene únicamente datos sintéticos. Campos de aceptación declaran explícitamente `microsoftExcelVerified:false` y `phaseClosed:false`; la validación institucional no se simula.

## Aceptación pendiente

Propietario de dominio y producto deben aprobar fixtures anonimizados/deidentificados y registrar fuente, hoja/celdas, versión de Microsoft Excel o fuente aprobada, fecha, valores calculados y tipos/unidades; sin PII, sin archivos activos ni datos reales en el repositorio. Verificar cálculos docentes reales representativos (casos normales, límites, pagos nulos y excepciones), reglas de redondeo por etapa, nulabilidad, moneda, porcentajes, errores, fechas si corresponden y tratamiento de fórmulas no soportadas. Las reglas de F16 y futuras fases no están implementadas por estos ejemplos.

Revisar cada diferencia con resultados esperados aprobados, resolver las inesperadas, conservar evidencia del SHA final con CI/main verde y obtener acta de ingeniería, producto, dominio y seguridad según aplique. No cerrar F08 por el éxito sintético. Ver [acta candidata](../progress/F08_CLOSURE_CANDIDATE.md).
