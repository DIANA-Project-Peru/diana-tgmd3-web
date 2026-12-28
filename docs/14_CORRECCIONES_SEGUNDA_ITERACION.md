# 14 · Correcciones de la segunda iteración

Línea base: etiqueta `v0.1.0`, con las 103 pruebas originales reproducidas antes de cambiar nada.

## Hallazgos de Codex

| Hallazgo | Causa | Corrección |
|---|---|---|
| **P1** Identidad de adjudicaciones | El id sumaba revisiones. Cinco conjuntos de fuentes distintos producían solo dos ids | Id = SHA-256 de las evaluaciones exactas, en orden canónico. Las reglas lo recalculan. `rosters/{caso}` permite comprobar en el servidor que no falta ni sobra ningún evaluador vigente |
| **P2** Adjudicar sin video | Editar y cerrar no dependían de la verificación | Editar exige identidad comprobada, video legible y tiempos dentro de su duración. Al cerrar se vuelve a leer el archivo. Sin discrepancias se puede cerrar sin video, pero no cambiar un acuerdo |
| **P3** Resultados desactualizados | La pantalla mezclaba evaluaciones nuevas con casos y asignaciones ya cargados, y aceptaba una adjudicación de A y B aunque existiera C | Lectura conjunta que se repite si algo cambió entre medias. Cada exportación parte de una lectura nueva. La vigencia exige fuentes idénticas. Tres conjuntos separados |
| **P4** Falsa protección local | Un fallo del almacenamiento se ignoraba | Estado propio «Recuperación local no disponible», aviso al salir y respaldo descargable. Si la copia no cabe, se borra la incompleta |
| **P5** Lateralidad | Cifra de 16 sin matices y sin registro | [Documento 13](13_AUDITORIA_LATERALIDAD.md) |

Ninguno era incorrecto. **Matiz a P1:** además del cliente, las reglas de 0.1.0 aceptaban cualquier id con el prefijo del caso, así que el servidor tampoco lo habría impedido. **Matiz a P4:** además de fallar al escribir, un navegador que bloquea `localStorage` por completo impedía abrir la evaluación.

## Problemas adicionales encontrados

| Problema | Corrección |
|---|---|
| El supervisor podía elegir intentos en un video más corto que su segmentación | Se comprueba la duración también al elegir |
| Los evaluadores podían leer los nombres de todas las campañas | Las reglas lo reservan a dirección y adjudicación |
| Un usuario activo podía crear eventos de auditoría sin operación detrás | Cada evento debe quedar enlazado desde el documento que cambia |
| Un identificador fabricado permitía sondear si existía una asignación (hallado por Codex) | Se comprueban caso y evaluador dentro de la asignación |
| Un borrador de adjudicación podía seguir guardándose con fuentes caducadas | Las reglas comprueban las fuentes en cada guardado |
| Un error de lectura del video obligaba a recargar | Botón «Reintentar» |
| `npm run seed:emulator` borraba el emulador sin preguntar | Se niega si hay cuentas, salvo `-- --reset` |
| Una vista previa de Netlify podía compilarse contra producción | La compilación se detiene |

Durante el desarrollo, una prueba original detectó un error mío: al crear una versión nueva, la pareja anterior pasaba ya confirmada, y los evaluadores podían empezar con el error que motivó el cambio. Se revirtió el código, no la prueba.

## Pruebas originales adaptadas

Ninguna se eliminó. Cambiaron porque cambió la interfaz o el contrato:

- **E2E:** registrar pide ahora marcar participantes. Los resultados se separan en tres conjuntos: donde había una tabla de 300 filas mezcladas se comprueban 200 vigentes y 100 adjudicadas. El recuento por revisión se mantiene.
- **Unitarias de exportación:** reciben la fecha de exportación y usan la vigencia en lugar del estado.
- **Reglas:** leer campañas como evaluador y crear un evento de auditoría suelto pasan de permitido a denegado; el resto usa el plantel y los ids nuevos.

## Compatibilidad

No hay datos reales de 0.1.0: solo existió en emuladores. Aun así, una adjudicación con id antiguo se conserva y se juzga por su `based_on`, nunca por su id. Los casos sin `laterality` se leen como «sin registro». Los casos creados con 0.1.0 no tienen plantel y habría que crear una versión nueva para adjudicarlos.

## Reparto

Codex: `firestore.rules` y `tests/rules/`. No pudo ejecutar el emulador en su entorno; las pruebas las ejecutó Claude, que también revisó el cambio completo. Claude: el resto.
