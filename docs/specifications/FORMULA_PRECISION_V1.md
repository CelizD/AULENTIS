# AULENTIS Formula v1 — Dinero y precisión (F08.02)

Contrato de dominio puro complementario al [lenguaje y tipos v1](FORMULA_LANGUAGE_V1.md). RF-08.02, AT-F08.02, BR-17/18. Solo sandbox con ejemplos sintéticos; no autorización de reglas de pago, financiamiento, contabilidad ni uso institucional. No ejecutar fórmulas de Excel, no evaluar AST todavía, no modificar cálculos legacy, no persistencia ni endpoints.

## Representaciones exactas

- Decimal JSON inmutable: {kind:"decimal",coefficient:"-1234",scale:3} representa -1.234. Coeficiente entero firmado como string, escala decimal entera no negativa; representación canónica normaliza ceros finales de fracción y cero negativo (cero único: coefficient "0", scale 0). Valores recuperados se validan otra vez, no se confía en el tipo TypeScript; no se acepta precisión falsa ni metadatos extra.
- Money JSON inmutable: {kind:"money",currency:"MXN",amountMinor:"1234"} representa MXN 12.34. Unidades menores enteras como string, moneda explícita MXN o USD, escala monetaria fija 2. Signo permitido para ajustes sintéticos. Rango simétrico ±9,007,199,254,740,991 unidades menores (compatible con enteros seguros de Studio); no desbordar, saturar, convertir FX ni sumar monedas incluso cuando una cantidad es cero.
- Entrada decimal: string de signo negativo opcional, parte entera canónica (sin ceros iniciales salvo 0), separador punto y fracción opcional. Rechaza Numbers de JavaScript (aunque sean finitos), espacios, coma decimal, signos +, exponente, NaN/Infinity, agrupaciones y valores no numéricos. parseDecimal acepta ceros finales dentro de las cuotas y normaliza; moneyFromMajor rechaza más de 2 decimales incluso si los restantes son cero. amountMinor exige string entero canónico (no -0); la entrada mayor y conversión de entero normalizan cero.
- Todas las operaciones se realizan con coeficientes/centavos BigInt, no Number/Math.round en importes. Number solo para metadatos (escala/longitudes) y adaptadores a integer o money de Studio después de verificar enteros seguros. JSON contiene strings, no BigInt desnudo. Arrays de agregados 1–16, valores JSON/objetos ordinarios estrictos sin getters, prototipos personalizados ni propiedades adicionales; sin datos ejecutables de terceros. Errores tipados NumericDomainError con code/path (sin valores, monedas de entrada ni texto de cálculos).

## Cuotas y fronteras

| Capa | Límite |
|---|---|
| Literales del DSL F08.01 | 15 dígitos totales, 6 fraccionarios; se conservan tal como se escribieron en el AST |
| Decimal de trabajo F08.02 | 30 dígitos del coeficiente canónico, escala 0–12. Entrada string máximo 30 dígitos incluyendo parte entera y fracción (antes de normalizar); 32 caracteres máximo contando signo/punto |
| Resultado exacto | Se quitan únicamente ceros fraccionarios finales; si no cabe exactamente dentro de 30/12, DECIMAL_PRECISION o DECIMAL_SCALE. Nunca se redondea automáticamente para que quepa |
| Money | escala 2, ±9,007,199,254,740,991 centavos; MONEY_OVERFLOW si sale del rango |
| ROUND de fórmula futuro | escala literal 0–6 numérico, 0–2 money, según F08.01; la primitiva de cálculo acepta hasta 12 para decimal |
| SUM | 1–16 operandos homogéneos (numéricos compatibles o misma moneda); se verifica el agregado exacto final. Cada operación binaria individual verifica su resultado aunque otra operación futura pudiera compensar |
| Destino Studio | decimal schema precision 1–15, scale 0–6 y <= precision; parte entera <= precision-scale (cero no consume dígito entero). integer seguro, money minor seguro y moneda exacta. Validar también los min/max y demás reglas del campo destino con validateStudioRecord |

Multiplicación exacta puede producir temporalmente escala ≤24 y coeficiente ≤60 dígitos antes de la comprobación; división escala exponentes ≤24, suma/comparación alinean a máximo 12. Estas cotas previenen exponentes y tamaños arbitrarios; no son presupuesto global de operaciones ni benchmark (F08.04/F22). Un producto de dos valores con 6 decimales puede mantenerse con 12 decimales exactos antes de un ROUND explícito. No se excede la cuota de trabajo para calcular un resultado aunque una operación posterior lo pudiera reducir.

## Política de redondeo versionada

Primitivas que puedan perder precisión requieren explícitamente {version:1,scale:n,mode:"exact"|"half_even"|"half_away"}. Sin política válida no calculan. El divisor se comprueba contra cero antes de cualquier división BigInt. Se calcula cociente entero y resto exactos, compare 2*abs(resto) vs abs(divisor); ajusta signo correctamente, sin truncamiento silencioso ni doble redondeo.

| Modo | Regla | Ejemplo +2.5 a 0 decimales | -2.5 |
|---|---|---:|---:|
| exact | si queda resto distinto de cero, INEXACT_RESULT | error | error |
| half_even | más cercano; empate al entero par | 2 | -2 |
| half_away | más cercano; empate alejándose del cero | 3 | -3 |

Propuesta técnica sandbox SANDBOX_PRECISION_POLICY_V1 (inmutable, seleccionada explícitamente por el futuro evaluador): división decimal a escala 6 con half_even, cálculo monetario a escala 2 con half_even y ROUND explícito con half_even a la escala indicada en DSL. No existe default oculto en operaciones; la política de negocio real deberá aprobarse por dominio/Finanzas y versionarse junto a la fórmula y resultado antes de F08.05/06. No redondear previamente factores, no usar Math.round (comportamiento distinto en negativos). Redondeo moneyRound a escala 0/1/2 sigue devolviendo centavos de la misma moneda. Se comprueba overflow después de redondear. Ejemplo sintético: MXN 100.01 × 2.5 = 250.02 half_even; 250.03 half_away; exact rechaza medio centavo. No implica regla de remuneración real.

## API de dominio

`@aulentis/domain/precision` (version:1).
- Decimal: parseDecimal, decimalToString, decimalFromInteger/decimalToInteger, decimalFromStudio/decimalToStudio(value,precision,scale). Adapter decimalFromStudio exige formato persistido canónico a escala fija; decimalToStudio rellena ceros solo si representación exacta (no redondea ni trunca). Adaptador integer requiere número seguro de Studio e integral exacto al retornar.
- decimalAdd/Subtract/Multiply/Negate/Compare/Sum exactos; decimalDivide(a,b,policy) y decimalRound(value,policy) explícitas. decimalCompare retorna -1/0/1, no importe.
- Money: moneyFromMinor(string,currency), moneyFromMajor(string,currency), moneyFromDecimal(decimal,currency,policy a escala 2), moneyToDecimal (importe mayor sin información monetaria, representación auxiliar; no utilizar para eliminar moneda o FX), moneyToMajor (string con 2 cifras), moneyFromStudio/moneyToStudio (objeto amountMinor seguro Number y currency). Estos adaptadores no reemplazan al validador de schema ni conceden acceso a valores.
- moneyAdd/Subtract/Negate/Compare/Sum requieren misma moneda (en binarios/agregado). moneyMultiply/Divide(money,decimal,policy a escala 2), moneyRatio(money,money,policy) exige misma moneda y devuelve decimal, moneyRound(money,policy a escala 0–2). Producto y cociente monetarios redondean directamente en unidades menores una única vez. No Money×Money, decimal/Money, conversión entre monedas, ni sumar Money + Decimal.
- roundingPolicy(scale,mode) construye objeto versión 1; toda política recibida se vuelve a validar. No aceptar políticas arbitrarias de clientes al publicar; usar reglas aprobadas del servidor.

Errores: INVALID_DECIMAL, DECIMAL_PRECISION, DECIMAL_SCALE, INVALID_INTEGER, INTEGER_OVERFLOW, INVALID_STUDIO_PRECISION, INVALID_MONEY, MONEY_OVERFLOW, INVALID_CURRENCY, CURRENCY_MISMATCH, INVALID_POLICY, INVALID_OPERANDS, INEXACT_RESULT, DIVISION_BY_ZERO. No se convierten errores/null a cero. La propagación de null, presupuesto de operaciones, IF perezoso y evaluación de AST se implementan en [F08.04](FORMULA_EVALUATOR_V1.md); [F08.03 grafo/orden/ciclos de dependencias](FORMULA_GRAPH_V1.md) candidato local; F08.05 versionado y recálculo autorizado; F08.06 paridad aprobada. Sin cambios de DB, migración, API, UI, lockfile o dependencias externas.

## Aceptación AT-F08.02

tests/precision.test.mjs y tests/precision-contract.typecheck.mts: 0.1+0.2 exactos para Decimal y Money, escala y máximos, BigInt y signos, política explícita con empate negativo/positivo, división por cero, centavos sin doble redondeo, distintas monedas (incluso cero), overflow, objetos falsos, ida/vuelta JSON y Studio con validación de schema real sintético; producto de dos literales de hasta 6 decimales, propiedades de suma/resta/producto con enteros pequeños; compilación del contrato TypeScript. Las pruebas componen directamente primitivas, no acreditan un intérprete ni pago institucional.
