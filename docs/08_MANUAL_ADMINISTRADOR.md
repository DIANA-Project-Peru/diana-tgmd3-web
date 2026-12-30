# 08 · Manual de administración y revisión

> **Desde la versión 0.4:** lotes y asistente de distribución ([28](28_ASIGNACION_AUTOMATICA.md)), sincronización desde Phantom ([30](30_SINCRONIZACION_PHANTOM.md)), configuración de Google Drive ([29](29_CONFIGURACION_GOOGLE_Y_NETLIFY.md)), página «Distribución» (accesos, enlaces personales, liberación) y revisión individual ([32](32_MANUAL_REVISOR.md)).

## Usuarios (administrador)

- **Invitar usuario** crea la cuenta y envía un correo para elegir contraseña. No hay registro público.
- El **código** (por ejemplo `E01`) aparece en las exportaciones. Guarde aparte la relación entre códigos y personas. Cambiarlo no altera lo ya registrado.
- **Deshabilitar** corta el acceso de inmediato y conserva las evaluaciones.
- Si una invitación queda a medias («Ya existe una cuenta con ese correo»), copie el UID desde la consola de Firebase o desde la pantalla «Cuenta no habilitada» y úselo en «La cuenta ya existe en Firebase».

| Rol | Puede |
|---|---|
| Administrador | Usuarios, estudios, casos, intentos, asignaciones, resultados |
| Evaluador | Solo lo que tiene asignado |
| Revisor | Comparar evaluaciones enviadas y registrar la decisión final |

Una persona que evalúa no debe recibir además otro rol: administradores y revisores leen evaluaciones enviadas.

## Preparar un estudio

1. **Inicio** abre el único estudio activo. Si aún no hay estudios, el primer acceso del administrador a Inicio crea DIANA automáticamente. Para un estudio adicional, use **Estudios → Crear estudio**. Elija quién confirma los intentos adicionales.
2. En **Participantes**, abra la carpeta completa, marque quiénes entran (puede buscar o filtrar) y pulse «Registrar». Se guardan códigos, huellas y tiempos.
3. En **Preparación**, elija los intentos pendientes ([protocolo](15_PROTOCOLO_SELECCION_INTENTOS.md)) y registre la lateralidad que conste. Hágalo antes de asignar: ambas cosas quedan fijas al empezar.
4. Seleccione participantes, elija un evaluador y pulse **Asignar**. Repita con otro evaluador para una evaluación independiente.
5. Entregue la carpeta a cada evaluador por el medio seguro que use el proyecto. Debe contener **los mismos archivos**, sin convertir ni volver a guardar en Excel.

## Seguimiento

La franja superior resume el estudio. «Asignaciones» muestra avance, incidencias y última actividad, sin respuestas.

| Necesidad | Acción |
|---|---|
| Corregir una evaluación enviada | **Reabrir**: el evaluador trabaja sobre una copia; la enviada se conserva |
| Pasar un caso a otra persona | **Retirar** y asignar a la otra |
| Corregir el CSV, el video, la pareja o la lateralidad después de empezar | **Crear versión nueva**: los evaluadores empiezan de cero; lo anterior se conserva |
| Corregir la pareja antes de empezar | **Cambiar intentos** |

## Revisión

Un participante aparece cuando tiene dos o tres evaluaciones enviadas y ninguna pendiente. El revisor ve los mismos segmentos, compara y justifica cada discrepancia. Los acuerdos se proponen; cambiarlos también exige justificación. Los evaluadores aparecen como A, B y C.

Para resolver discrepancias hay que tener el video y el CSV del caso, verificados. Si todos coinciden, se puede cerrar sin abrirlo.

Si después se reabre, retira o añade un evaluador, la revisión anterior pasa a «históricas», donde se puede consultar, y habrá que hacer otra.

## Exportar

**Exportar todo (ZIP)** es la forma recomendada: todos los archivos salen de la misma lectura y `manifiesto.json` incluye recuentos, avisos y la huella de cada uno.

| Conjunto | Contiene |
|---|---|
| Vigentes | Puntuaciones originales, última revisión, versión activa |
| Revisados | Decisión final de revisiones vigentes |
| Históricos | Todo lo demás, con `not_current_reason` |

**No los una sin filtrar por `record_type` e `is_current`.**

| Archivo | Una fila por |
|---|---|
| `criterios` | criterio × intento (100 por evaluación) |
| `habilidades` | habilidad |
| `participantes` | evaluación, con tiempos y recuentos |
| `pares` | casilla × par de evaluadores vigentes |
| `asignaciones` | asignación, también las no enviadas, con incidencias |
| `registros.json` | todo, con segmentos, intentos y lateralidad |

- Si aparece «Antes de usar estos resultados», léalo: indica casos incompletos o sin revisar.
- `NA` es un puntaje no computable, nunca cero.
- Los CSV llevan BOM UTF-8 para Excel. En R: `read.csv(archivo, fileEncoding = "UTF-8-BOM")`. En pandas: `read_csv(archivo)`, que lee `NA` como dato faltante.
