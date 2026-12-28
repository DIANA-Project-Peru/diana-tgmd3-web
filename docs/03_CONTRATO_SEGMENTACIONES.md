# 03 · Contrato de segmentaciones

Un par por participante en la misma carpeta, con el mismo nombre base: `CAMP01_0001.mp4` y `CAMP01_0001.csv`. El nombre es el código seudónimo: letras, números, guion y guion bajo simple, máximo 40 caracteres. También se leen subcarpetas (hasta tres niveles); un nombre repetido es una incidencia de ese par.

## `diana-seg.1`

CSV UTF-8, con o sin BOM.

| Columna | Obligatoria | Regla |
|---|---|---|
| `source_id` | sí | Igual al nombre base |
| `action` | sí | Uno de los 13 identificadores. Se normalizan mayúsculas, espacios y guiones; no se adivinan sinónimos |
| `repeat_index` | sí | Entero positivo, único por habilidad |
| `start_sec`, `end_sec` | sí | Decimales no negativos, fin > inicio |
| `segment_index` | sí | Entero positivo, único en el video |
| `revision` | sí | Igual en todas las filas |
| `source_sha256` | no | 64 hexadecimales, igual en todas las filas |
| `fps` | no | > 0. Si falta, el paso usa 30 |
| `tgmd_scoring` | no | `eligible` (por omisión), `evaluator_choice`, `not_eligible` |
| `tgmd_scoring_reason`, `proposal_id` | no | Se conservan |

Las columnas desconocidas se ignoran.

## Incidencias

**Bloquean ese video, no la carpeta:** archivo ausente o duplicado; CSV ilegible; columnas ausentes o repetidas; filas mal formadas o duplicadas; identificador distinto; acción desconocida; repetición o segmento duplicado; intervalo inválido; solape de más de 0,05 s dentro de una habilidad; revisión, huella o fps contradictorios; estado desconocido. Al abrir el video se comprueba además que ningún tiempo exceda su duración.

**Advierten y permiten seguir:** habilidad sin segmentos, un solo segmento, tres o más, numeración no consecutiva, segmento menor de 0,5 s, solape entre habilidades distintas, huella o fps ausentes.

## Identidad

- La huella del CSV es la SHA-256 de sus bytes: cualquier cambio, incluso de formato, la altera.
- La del video es la SHA-256 completa del MP4. Si el CSV no la trae, se calcula al registrar el caso.
- El evaluador solo puede puntuar si ambas coinciden con las del caso.

## Añadir otra fuente

1. Cree un adaptador que implemente `SegmentationAdapter` (`src/domain/segmentation/types.ts`) con un `contract` nuevo.
2. Añádalo a `ADAPTERS` en `index.ts`. Gana el primero cuyo `matches` acepta la cabecera.
3. Copie la tabla de casos de `tests/unit/segmentation.test.ts`.

El motor TGMD-3, las reglas y la interfaz no cambian. Un cambio incompatible de columnas exige `diana-seg.2`.
