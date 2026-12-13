# AULENTIS Formula v1 — lenguaje y tipos (F08.01)

Contrato de sintaxis/validación de dominio, no un intérprete ni un sistema de cálculo activo. Solo expresiones escritas explícitamente en este DSL; el contenido activo de Excel sigue rechazado por F07. No es una implementación de Excel ni afirma paridad de fórmulas institucionales. Ejemplos sintéticos.

## Gramática y semántica estática

EBNF, sensible a mayúsculas; espacios ASCII, tab, CR y LF separan tokens. La fuente completa es una expresión, sin prefijo "=". Referencias con "$" y una clave de campo Studio de la entidad actual (sin punto, acceso a propiedades/índices, rutas, funciones de usuario, rangos ni referencias entre entidades).

```ebnf
expression  = additive [ comparison additive ] ;
comparison  = "==" | "!=" | "<" | "<=" | ">" | ">=" ;
additive    = product { ("+" | "-") product } ;
product     = unary { ("*" | "/") unary } ;
unary       = ("+" | "-") unary | primary ;
primary     = integer | decimal | text | "true" | "false" | "null"
            | reference | "(" expression ")" | call ;
reference   = "$" key ;
key         = lower { lower | digit | "_" } ;
integer     = "0" | nonzero { digit } ;
decimal     = integer "." digit { digit } ;
text        = JSON-double-quoted-string ;
call        = ("IF" | "SUM" | "ROUND") "(" [ expression { "," expression } ] ")" ;
```

Los operadores binarios tienen precedencia aritmética habitual (unario, multiplicación/división, suma/resta, comparación); son asociativos a izquierda. Comparaciones no encadenadas salvo agrupación explícita y tipos compatibles. No concatenación con +, operadores lógicos, %, potencia, asignación, acceso externo, notación científica, separadores de miles, coma decimal, símbolos monetarios ni fechas interpretadas automáticamente. Sin ceros iniciales salvo 0; signo es un nodo unario. Texto Unicode bien formado, sin caracteres de control; escapes JSON válidos. Un literal no se convierte silenciosamente a otro tipo. Las claves reservadas de Studio no son referencia válida.

## Tipos

El catálogo de referencias es una proyección de campos del schema publicado y autorizado, construida por un futuro llamador servidor confiable (no suministrada como permiso por el cliente): {key, type, required, currency?}. type incluye los nueve tipos de Studio; relation/attachment se reconocen en catálogo pero no se admiten expresiones con ellos. Moneda solo MXN/USD, obligatoria para money y no presente en los demás. No hay consulta a base, acceso a valores, permisos implícitos ni resolución multi-tenant. El motor no sabe si el llamador mintió: al integrar F08.05, el servidor debe fijar tenant, esquema/revisión, campo y autorización antes de entregar catálogo. Cada tipo inferido contiene kind, nullable y currency si es money.

| Operación | Tipos admitidos y resultado |
|---|---|
| Literales | integer/decimal como strings canónicos exactos; text, boolean o null; ningún literal monetario implícito |
| +, - | integer/decimal (promoción a decimal si alguno decimal); money ± money de misma moneda |
| *, / | numérico × numérico (decimal si alguno decimal o división); money × scalar y scalar × money; money / scalar → money; money / money misma moneda → decimal. No money × money, scalar / money ni mezcla de monedas |
| +x, -x | integer, decimal, money; conserva tipo |
| ==, != | mismo tipo, numeric compatibles, enum/text por clave; money misma moneda. Comparación con operando de tipo null produce boolean no nullable; otros casos propagan nullabilidad |
| <, <=, >, >= | numéricos compatibles, fechas entre campos date, money misma moneda. No orden léxico arbitrario ni orden de enum/boolean |
| IF(test, yes, no) | test boolean; ramas de tipo compatible: mismo tipo, numéricos promovidos, enum/text → text, null compatible con cualquier rama. Propaga nullabilidad de test o ramas; dos null → null |
| SUM(x, ...) | 1–16 argumentos numéricos compatibles, o money de una sola moneda. No ignora errores ni acepta scalar + money |
| ROUND(x, n) | dos argumentos; x numérico o money; n literal integer 0–6 (money 0–2); conserva tipo lógico de x. [F08.02](FORMULA_PRECISION_V1.md) define primitivas de redondeo y precisión; la evaluación queda F08.04 |

Los campos no requeridos son nullable. El literal null solo combina con igualdad/desigualdad o unificación de ramas IF (no se trata como 0). Las anotaciones de nullabilidad son conservadoras; no implementan evaluación ni refinamiento por ramas. La evaluación futura debe respetar este contrato, definir errores y propagación explícita, división por cero, overflow, redondeo exacto, presupuesto de operaciones y cálculo perezoso de IF; la validación de tipos por sí sola no demuestra que una fórmula se pueda calcular con valores específicos. Por ejemplo, 2 / 0 es sintácticamente válida y decimal, pero no constituye resultado de cálculo. No FX, manual ni automático.

## API de dominio

Importar de `@aulentis/domain/formula`:
- `parseFormula(source)` retorna AST sintáctico canónico e inmutable.
- `validateFormulaAst(syntax, fields)` toma un árbol JSON sin anotaciones, valida allowlist/forma/catálogo/tipos y retorna {version:1,syntax,ast,resultType,references}. syntax es copia canónica sin anotaciones; ast incluye inferredType en todos los nodos. references es array ordenado de claves únicas, incluidas ambas ramas de IF. El resultado completo es inmutable. Se rechazan propiedades adicionales, objetos no planos, getters, arrays dispersos, objetos repetidos/cíclicos y anotaciones proporcionadas por usuario; volver a validar syntax al restaurar/persistir, nunca confiar en ast anotado. Contrato de datos JSON/objetos ordinarios; no aceptar objetos ejecutables JavaScript de terceros.
- `compileFormula(source, fields)` combina ambos. No evaluación ni escritura. `FormulaValidationError` contiene code, path lógico, offset UTF-16 para errores de lexer/parser cuando disponible (null para AST). Mensaje sin contenido fuente ni valores. Llamador debe devolver error no sensible y no registrar fórmulas/catálogo/valores privados.

Nodos (JSON exacto):
- literal: {kind:"literal",literalType:"integer"|"decimal"|"text"|"boolean"|"null",value}
- reference: {kind:"reference",key}
- unary: {kind:"unary",op,operand}
- binary: {kind:"binary",op,left,right}
- call: {kind:"call",name,args}

Límites v1: fuente 4096 bytes UTF-8 y unidades UTF-16, 512 tokens sin EOF, 128 nodos AST, profundidad máxima 24 (también nesting sintáctico y cadena unaria), 16 argumentos por llamada, 40 campos, 256 unidades UTF-16 por texto, 15 dígitos totales y 6 fraccionarios por literal numérico. Límites del literal alineados a Studio decimal; límites de cálculo y resultado en el [contrato de precisión](FORMULA_PRECISION_V1.md). Tipos de error estables incluyen INVALID_SOURCE, SOURCE_LIMIT, TOKEN_LIMIT, NODE_LIMIT, DEPTH_LIMIT, ARGUMENT_LIMIT, INVALID_TOKEN, UNEXPECTED_TOKEN, UNKNOWN_IDENTIFIER, CHAINED_COMPARISON, INVALID_LITERAL, NUMERIC_LIMIT, INVALID_REFERENCE, UNKNOWN_REFERENCE, UNSUPPORTED_REFERENCE_TYPE, INVALID_FIELD, DUPLICATE_FIELD, INVALID_OBJECT, INVALID_PROPERTIES, INVALID_LIST, INVALID_NODE, UNKNOWN_NODE, REPEATED_NODE, UNKNOWN_OPERATOR, UNKNOWN_FUNCTION, INVALID_ARITY, TYPE_MISMATCH, CURRENCY_MISMATCH, INVALID_ROUND_SCALE.

Ejemplo sintético: `IF($approved, ROUND($hours * $rate, 2), null)` sobre approved:boolean requerido, hours:decimal requerido, rate:money MXN requerido → {kind:"money",nullable:true,currency:"MXN"}; referencias approved, hours, rate. No se calcula ningún importe.

## Evolución y aceptación

[F08.02 exactitud, moneda/rounding y errores de frontera](FORMULA_PRECISION_V1.md) candidato local; [F08.03 grafo, versiones y ciclos de dependencias](FORMULA_GRAPH_V1.md) de fórmulas (distintos de ciclos del objeto AST rechazados aquí), candidato local; [F08.04 evaluación pura y presupuesto](FORMULA_EVALUATOR_V1.md); F08.05 publicación/recalculo autorizado y persistente; F08.06 paridad con reglas aprobadas. Cualquier futuro resultado publicado deberá validar contra las restricciones del campo de destino, como moneda, precisión, rango o pertenencia al enum. El catálogo no contiene enlaces a otros registros ni fórmulas publicadas en F08.01. No hay migraciones, UI, endpoints, cambios en cálculos previos, activación ni nuevos paquetes externos.
