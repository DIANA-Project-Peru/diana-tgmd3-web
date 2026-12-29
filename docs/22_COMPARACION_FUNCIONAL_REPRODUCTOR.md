# 22 · Comparación funcional del reproductor

Original: `tdgm-annotator/src/components/`. Actual: `src/ui/SegmentPlayer.tsx`.

| Funcionalidad | Original | 0.2.0 | Acción en 0.3.0 |
|---|---|---|---|
| Reproducir y pausar | Botón con icono y clic en el video | Botón de texto y clic | Icono, botón principal centrado |
| Saltos breves | ±2 s | ±0,5 s | Se mantiene ±0,5 s: los intentos duran pocos segundos |
| Fotograma a fotograma | No | Sí, aproximado | Se mantiene |
| Velocidad | 0,25× a 2× | 0,1× a 1,5× | Se mantiene; recupera el cronómetro |
| Repetir el segmento | Vista previa a 0,5× | Bucle a cualquier velocidad | Se mantiene |
| Línea de tiempo | Pista propia con pulgar vertical | Control nativo | **Recuperada**: progreso morado, inicio y fin, margen con trama |
| Tiempo bajo el puntero | Sí | No | **Recuperado** |
| Miniatura bajo el puntero | Sí | No | No: exige decodificar AV1 por segunda vez y el arrastre ya muestra el fotograma |
| Segmentos sobre la línea | Todas las acciones del video | No | Sustituido por **evidencias**: cada instante marcado, con acceso directo |
| Matriz de cobertura | Habilidad por repetición | Cuadrícula con recuento | Lista lateral con recuento |
| Vista ampliada | Oculta paneles | No | **Recuperada**: «Ampliar» (V) |
| Pantalla completa, zoom, margen | No | Sí | Se mantienen, en la fila secundaria |
| Audio | Sí | Sí | Icono; empieza silenciado |
| Pose sobre el video | Opcional | No | No: automatizaría parte del juicio |
| Marcar inicio y fin | Sí | No | No: esta herramienta no segmenta |

La línea opera solo sobre el intervalo elegido. Los tiempos del CSV no cambian con el margen.
