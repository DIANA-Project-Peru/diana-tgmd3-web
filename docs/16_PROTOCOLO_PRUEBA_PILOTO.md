# 16 · Protocolo de la prueba piloto

Las partes marcadas con ◆ son **propuestas metodológicas pendientes de aprobación**.

## Objetivo

Comprobar que el procedimiento funciona con personas y descubrir qué criterios resultan ambiguos. **No** es estimar la concordancia definitiva ni producir la referencia para los modelos: ocho participantes no bastan.

## Diseño ◆

| Elemento | Valor |
|---|---|
| Participantes | 8: seis directos y dos con intentos adicionales |
| Evaluadores independientes | 2 |
| Administrador / revisor | 1 / 1, personas distintas de los evaluadores |
| Evaluaciones | 16 |
| Intentos observados | 416 (8 × 26 × 2) |
| Decisiones | 1.600 como máximo |
| Pares de decisiones | 800 como máximo |

La lista de participantes la guarda el investigador responsable fuera de este repositorio.

## Antes de empezar

1. Resolver, al menos, **D1, D2, D3 y D7** del [documento 19](19_DECISIONES_CIENTIFICAS_PENDIENTES.md).
2. Buscar las fichas de captura y registrar la lateralidad que conste.
3. Acordar cuándo usar «no observable» en lugar de 0.
4. ◆ Capacitar con videos **ajenos al piloto** y comentar los 50 criterios.
5. Entregar a cada persona los mismos MP4 y CSV por un medio autorizado. No abrir ni guardar los CSV con Excel: cambiaría su huella.
6. Comprobar en cada equipo que un video se reproduce con fluidez en Chrome o Edge.

## Procedimiento

1. **Administrador.** Crea el estudio con «Un administrador, antes de evaluar». Abre la carpeta completa y marca solo los ocho.
2. **Administrador.** En «Preparación», elige los intentos y registra la lateralidad.
3. **Administrador.** Asigna los ocho a cada evaluador.
4. **Evaluadores.** Trabajan por separado, sin comentar respuestas. ◆ Cada uno en un orden distinto. ◆ Descanso tras dos participantes seguidos.
5. **Incidencias.** Si un video o un tiempo falla, «Informar incidencia» y seguir con otro.
6. **Cierre.** Cuando ambos envían, el caso pasa al revisor.
7. **Revisor.** Resuelve cada discrepancia viendo el video y la justifica.
8. **Administrador.** «Resultados → Exportar todo (ZIP)» y guarda el archivo con su manifiesto.

### Criterios con lateralidad

Doce criterios muestran una referencia. Si dice «sin registro», aplicar la regla aprobada para D1. **Si no se aprobó ninguna, no empezar.**

### No observable

Significa que no se puede ver, no que se haga mal. Siempre lleva motivo.

## Qué analizar

| Pregunta | Archivo | Columnas |
|---|---|---|
| Tiempo por participante | `vigentes/participantes.csv` | `active_sec`, `elapsed_sec` |
| Evaluaciones completas | `asignaciones.csv` | `assignment_status`, `decided`, `required` |
| No observables y motivos | `vigentes/criterios.csv` | `decision`, `reason` |
| Acuerdo y discrepancias por criterio | `vigentes/pares.csv` | `criterion_id`, `decision_a`, `decision_b`, `agree` |
| Efecto de la lateralidad | `vigentes/criterios.csv` | `laterality_status` |
| Incidencias | `asignaciones.csv` | `incident` |
| Casos adjudicados | `manifiesto.json` | `counts` |

### Cómo se miden los tiempos

- **`elapsed_sec`**: del momento en que se abre la evaluación al envío, según el servidor. Incluye pausas y noches.
- **`active_sec`**: suma de los intervalos entre señales de actividad (teclado, puntero o video en reproducción) con la pestaña visible. Un hueco de más de 60 s cuenta como pausa y no suma. Lo calcula el navegador, así que es una aproximación. No incluye la verificación del video ni la elección de intentos. Al reabrir una evaluación empieza en cero.

### Concordancia

Las decisiones de un mismo niño no son independientes. **No se debe presentar un único kappa de todas las casillas como resultado.** Se recomienda informar por criterio, junto a la prevalencia, y usar un modelo que tenga en cuenta al participante.

## Para ampliar a los 58 ◆

El equipo debe fijar los umbrales **antes** de ver los datos. Condiciones que conviene comprobar:

- [ ] Ninguna pérdida de respuestas.
- [ ] Incidencias técnicas resueltas o entendidas.
- [ ] Criterios con peor acuerdo revisados, y corregido el texto o la capacitación.
- [ ] Decisiones D1 a D7 cerradas por escrito.
- [ ] Umbral de concordancia fijado de antemano y alcanzado.
- [ ] Tiempo por participante compatible con la disponibilidad de los evaluadores.

Si cambian el catálogo, la guía o una regla, los datos del piloto no deben mezclarse con los definitivos.
