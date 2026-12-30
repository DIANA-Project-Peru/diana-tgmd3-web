# 32 · Manual del revisor

## La cola de revisión

En **Revisiones** (estudio > pestaña «Revisiones») cada participante aparece con su **modalidad**:

| Modalidad | Cuándo | Estado |
|---|---|---|
| **Individual** | El diseño prevé una sola evaluación | «Pendiente» cuando se envía; antes, «Esperando evaluaciones» |
| **Concordancia** | Dos o tres evaluaciones independientes | «Pendiente» cuando llegan todas; antes, «Esperando evaluaciones» |
| Sin definir | Plantel anterior con una sola evaluación | El administrador decide si es individual o si espera otra |

Filtros: modalidad, lote, «Solo con incidencias» y Por hacer / Cerradas / Todas. Nunca puede revisar un participante que usted mismo evaluó.

## Descargar solo lo necesario

El panel **Videos para revisar** funciona como el de los evaluadores (docs/31): vincule su cuenta de Google, elija su carpeta y descargue solo los participantes que va a revisar, sin necesidad de bajar toda la colección. Cada descarga se autoriza en el servidor.

## Revisión individual

1. Pulse **Revisar**. Verá la evaluación original casilla por casilla, con su instante de evidencia y sus notas.
2. Para cambiar una decisión, elija la nueva: la casilla queda como «original → revisada» y exige una **justificación**. «Mantener la decisión original» deshace el cambio.
3. Resultado:
   - **Aprobar la evaluación sin cambios.**
   - **Solicitar correcciones al evaluador**, con observaciones obligatorias. El administrador las usará al reabrir la evaluación.
   - **Decisiones revisadas**: se elige solo si cambia alguna decisión, y exige tener el video verificado en su equipo.
4. **Cerrar revisión**. Ya no podrá modificarse.

La evaluación original no se modifica nunca. En los resultados, la revisión se exporta aparte (`record_type=review`), con las decisiones originales y los cambios justificados aplicados. **Una revisión individual no es concordancia entre evaluadores**: no aporta datos de acuerdo.

Si después se reabre la evaluación o cambia el diseño del caso, la revisión deja de ser vigente y pasa a «Revisiones históricas».

## Revisión por concordancia

Igual que antes: discrepancias casilla por casilla, evaluadores anónimos (A, B, C), decisión final justificada y evaluaciones originales intactas. Si no hay discrepancias, puede cerrar sin abrir el video.

## Liberar espacio

En esta versión, el panel del administrador autoriza la liberación solo a evaluadores. Cuando termine una revisión, puede borrar a mano de su carpeta los dos archivos de ese participante. La autorización y la comprobación automática para revisores quedan pendientes (docs/36).
