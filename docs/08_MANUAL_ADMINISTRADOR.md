# 08 · Manual de administración y supervisión

## Usuarios (administrador)

- **Invitar usuario** crea la cuenta y envía un correo para elegir contraseña. No hay registro público.
- El **código** (por ejemplo `E01`) aparece en las exportaciones. Guarde aparte la relación entre códigos y personas. Cambiarlo no altera lo ya registrado.
- **Deshabilitar** corta el acceso de inmediato y conserva las evaluaciones.
- Si una invitación queda a medias («Ya existe una cuenta con ese correo»), copie el UID desde la consola de Firebase o desde la pantalla «Cuenta no habilitada» y úselo en «La cuenta ya existe en Firebase».

| Rol | Puede |
|---|---|
| Administrador | Todo lo del supervisor, y gestionar usuarios |
| Supervisor | Campañas, casos, intentos, asignaciones, resultados |
| Evaluador | Solo lo que tiene asignado |
| Adjudicador | Comparar evaluaciones enviadas y registrar la decisión final |

Una persona que evalúa no debe recibir además otro rol: supervisores y adjudicadores leen evaluaciones enviadas.

## Preparar una campaña

1. **Crear campaña**, con código corto y quién elige los intentos cuando hay repeticiones adicionales.
2. En **Participantes**, abra la carpeta y pulse «Registrar». Se guardan códigos, huellas y tiempos.
3. **Elegir intentos** en los participantes marcados «Por elegir». Hágalo antes de asignar.
4. Seleccione participantes, elija un evaluador y pulse **Asignar**. Repita con otro evaluador para una evaluación independiente.
5. Entregue la carpeta a cada evaluador por el medio seguro que use el proyecto. Debe contener **los mismos archivos**, sin convertir ni volver a guardar en Excel.

## Seguimiento

La franja superior resume la campaña. «Asignaciones» muestra avance, incidencias y última actividad, sin respuestas.

| Necesidad | Acción |
|---|---|
| Corregir una evaluación enviada | **Reabrir**: el evaluador trabaja sobre una copia; la enviada se conserva |
| Pasar un caso a otra persona | **Retirar** y asignar a la otra |
| Corregir el CSV, el video o la pareja después de empezar | **Crear versión nueva**: los evaluadores empiezan de cero; lo anterior se conserva |
| Corregir la pareja antes de empezar | **Cambiar intentos** |

## Adjudicación

Un participante aparece cuando tiene dos o tres evaluaciones enviadas y ninguna pendiente. El adjudicador ve los mismos segmentos, compara y justifica cada discrepancia. Los acuerdos se proponen; cambiarlos también exige justificación. Los evaluadores aparecen como A, B y C.

Si después se reabre una evaluación, la adjudicación anterior se conserva y deja de ser vigente.

## Exportar

| Archivo | Una fila por |
|---|---|
| `_criterios.csv` | criterio × intento (100 por evaluación) |
| `_habilidades.csv` | habilidad |
| `_participantes.csv` | evaluación |
| `_pares.csv` | casilla × par de evaluadores |
| `.json` | todo, con segmentos y elección de intentos |

- «Solo vigentes» deja la última revisión de la versión activa. «Todas» añade las anteriores.
- `record_type` separa evaluaciones de adjudicaciones: **no las promedie juntas**.
- `NA` es un puntaje no computable, nunca cero.
- Los CSV llevan BOM UTF-8 para Excel. En R: `read.csv(archivo, fileEncoding = "UTF-8-BOM")`. En pandas: `read_csv(archivo)`, que lee `NA` como dato faltante.
