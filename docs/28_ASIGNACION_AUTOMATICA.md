# 28 · Lotes y asignación de participantes

## Lotes

En el estudio, pestaña **Lotes**:

1. **Crear lote**: el código se propone solo (L01, L02…); el nombre es libre («Primera distribución»).
2. **Distribuir**: abre el asistente con los participantes del lote o, si el lote está vacío, con todos los del estudio. Los distribuidos se añaden al lote.
3. **Renombrar**, **Cerrar** (impide asignar más con ese lote; lo asignado continúa), **Reabrir** y **Archivar** (solo un lote cerrado; oculta el lote sin borrar nada).
4. **Quitar sin asignar**: retira del lote a los participantes que no tienen asignaciones con él. Los que tienen evaluaciones en curso no se pueden retirar: primero hay que retirar esas asignaciones.

Nada se borra al cerrar, archivar o quitar: asignaciones, evaluaciones y su historial se conservan.

## Asistente de distribución

| Opción | Qué hace |
|---|---|
| **Repartir equitativamente** | Cada participante, a quien tenga menos carga; con empate, por código de evaluador. Con 77 y dos personas: 39 y 38. |
| **Equilibrar por tamaño** | Reparte por bytes, empezando por los videos más grandes, para igualar el peso de la descarga. |
| **Selección aleatoria** | Baraja con la semilla y reparte por cantidad. |
| **Asignar el mismo conjunto** | Todos los evaluadores elegidos reciben todos los participantes (concordancia entre ellos). |
| Evaluadores por participante | 1 = revisión individual; 2 o 3 = concordancia. |
| Solo participantes todavía no distribuidos | Omite los que ya tienen alguna asignación vigente (distribuciones incrementales). |
| Tener en cuenta lo pendiente | Quien tiene más asignaciones sin terminar recibe menos. |
| Muestra aleatoria | Toma N participantes al azar, por ejemplo para un piloto. |
| Semilla | La misma semilla con los mismos datos repite exactamente el mismo resultado. |

**Previsualizar distribución** muestra, por evaluador, los participantes nuevos, el peso estimado y la carga pendiente antes y después. **Previsualizar no escribe nada.**

**Confirmar distribución** escribe pareja por pareja (asignación + plantel en un mismo lote de escritura). Si se interrumpe, lo hecho queda completo y lo pendiente intacto. Volver a confirmar completa el resto sin duplicados: el identificador de la asignación es determinista y las parejas existentes se omiten. Nunca se sobrescribe una evaluación.

El **diseño de revisión** de cada caso se calcula con el total de evaluadores vigentes que tendrá después de distribuir. Si una evaluadora piloto recibe participantes que ya tiene otra persona **en la misma ronda**, esos casos pasan a concordancia. Para que el piloto sea independiente de la evaluación definitiva, cree antes una **ronda** («Crear ronda independiente», en la cabecera del estudio).

No se estratifica por edad, sexo, colegio u otras variables, porque la aplicación no tiene esos datos y no deben inventarse. Si en el futuro hubiera una variable fiable y autorizada, podría añadirse como criterio del reparto.

## Ejemplos

**Primera distribución (77 participantes, E01 y E02).** Lote L02 «Primera distribución» → Distribuir → E01 y E02 → Repartir equitativamente → 1 evaluador por participante → Previsualizar (E01 39, E02 38) → Confirmar.

**Piloto independiente (12 participantes para E03).** Crear ronda independiente «Piloto» → en la ronda, registrar desde el catálogo → Lote L01 «Piloto» → Distribuir → solo E03 → Muestra aleatoria 12, semilla `piloto-2026` → Confirmar.

**Segunda distribución (100 nuevos, E01, E02 y E03).** Sincronizar en Phantom (docs/30) → «Participantes» > «Registrar desde el catálogo» → Lote L03 → Distribuir → E01, E02 y E03 → Solo no distribuidos → Previsualizar (34, 33, 33) → Confirmar → «Distribución» > «Actualizar accesos». Cada persona solo descarga sus participantes nuevos: lo que ya tiene en su carpeta se reconoce por su huella y no se descarga otra vez.

## Asignación manual

«Participantes»: marque uno o varios, elija evaluador y, si quiere, un lote abierto, y pulse «Asignar». Para varios evaluadores, repítalo con cada uno. Usa la misma escritura idempotente que el asistente.
