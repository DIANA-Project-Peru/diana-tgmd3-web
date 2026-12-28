# 06 · Motor de puntuación TGMD-3

Código: `src/domain/tgmd3/` (procedente de la v3) y `src/domain/cases/`.

| | Habilidades | Criterios | Máximo |
|---|---:|---:|---:|
| Locomoción | 6 | 23 | 46 |
| Habilidades con pelota | 7 | 27 | 54 |
| Total | 13 | 50 | 100 |

## Reglas

```text
criterio  = intento 1 + intento 2      solo si ambos son 1 o 0
habilidad = suma de sus criterios      solo si todos existen
subescala = suma de sus habilidades    solo si todas existen
total     = locomoción + pelota        solo si ambas existen
```

Si falta algo, ese nivel y los superiores son **no computables** (`NA`), y los niveles completos conservan su puntaje. Nunca se imputa cero ni se prorratea.

| Situación | Representación |
|---|---|
| Cumple / no cumple | `1` / `0` |
| No observable | `NO` y motivo: encuadre, oclusión, calidad, truncado, otro (con explicación) |
| Sin decidir | `PENDIENTE`; impide enviar |
| Intento ausente | `AUSENTE`; no se pide decisión |
| Habilidad no administrada | `NO_ADMINISTRADA` |

**Administrativamente completa** significa que todas las casillas pedidas tienen decisión. **Computable** significa que el total existe. Una evaluación puede ser lo primero sin lo segundo.

## Versiones

Cada evaluación guarda `catalog_version` (`tgmd3-erf2019-es-prop.1`), `guidance_version` y `scoring_version` (`tgmd3-raw.1`). Cambiar un texto exige otra versión del catálogo y conservar la anterior en `CATALOGS`, porque los casos existentes la usan.

## Pendiente de validación científica

- **Traducción.** Los textos en español son una propuesta del proyecto basada en el *Examiner Record Form*, sin validación especializada. No se reproduce el texto oficial en inglés.
- **Guías.** También son propuestas; no sugieren puntuaciones.
- **Lateralidad.** 12 criterios nombran el lado preferido. Ahora se registra y se muestra, pero falta decidir cómo puntuar cuando no se conoce ([documento 13](13_AUDITORIA_LATERALIDAD.md)).
- **Intento adicional.** El formulario lo prevé para un único criterio dudoso. Aquí se conserva como descartado y no entra en el puntaje.
- **Fases breves** («breve período con ambos pies en el aire»): falta decidir si basta con verla una vez.
- **Menos de cuatro repeticiones** en galope, salto en un pie, skip o bote: falta decidir cómo se puntúan los demás criterios.
- **Uso del instrumento.** Queda por confirmar con PRO-ED el uso de los criterios traducidos.

No se calculan percentiles, puntajes escalares ni edades equivalentes.

La concordancia por habilidad que muestra «Resultados» es exploratoria: agrupa casillas del mismo participante, que no son independientes.
