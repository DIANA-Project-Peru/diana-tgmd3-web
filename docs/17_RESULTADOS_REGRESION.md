# 17 · Resultados de regresión

> Segunda iteración. Los resultados actuales están en el [documento 24](24_RESULTADOS_REGRESION_VISUAL.md).

28 de diciembre de 2026 · 0.2.0-rc.1 · Linux, Node 20.20, Chromium, emuladores de Firebase. Todas las evaluaciones fueron simuladas; no se contactó ningún servicio real.

| Prueba | Primera | Segunda |
|---|---:|---:|
| Unitarias con la colección real | 58 | 85 |
| Reglas de Firestore | 27 | 48 |
| E2E sintéticas | 14 | 26 |
| E2E con la colección real | 4 | 6 |
| **Total** | **103** | **165** |

TypeScript, ESLint, compilación, `check:privacy` e instalación limpia desde un clon: correctos.

## Regresiones por requisito

| Requisito | Dónde se prueba |
|---|---|
| Sustituir a B por C, tercer evaluador, retirada, reaperturas con la misma suma, orden | `unit/results`, `rules`, `pilot.spec` F |
| Creación simultánea de la adjudicación | `rules` (id único) y `workflow.spec` |
| Continuar una adjudicación con fuentes caducadas | `rules`, `pilot.spec` F |
| Sin video, video o CSV incorrecto, archivo cambiado en la sesión, cierre sin verificar, sin discrepancias, histórico | `pilot.spec` E y F |
| Tiempos fuera del video | `pilot.spec` B, `unit/segmentation` |
| Exportar tras reabrir, retirar, sustituir versión o añadir un tercero | `unit/results`, `workflow.spec`, `pilot.spec` F |
| Segunda sesión y cambio durante la generación | `pilot.spec` F |
| CSV y JSON coherentes | `unit/results`, `pilot.spec` F |
| Sin red, reconexión, recarga, cierre, conflicto entre dispositivos, dos pestañas | `workflow.spec`, `unit/draftStore` |
| Almacenamiento bloqueado o lleno, ráfaga de respuestas, respaldo | `unit/draftStore`, `pilot.spec` |
| Usuario deshabilitado o asignación retirada con pendientes; dos usuarios en un navegador | `pilot.spec` |
| Clasificación lateral de los 50 criterios | `unit/laterality` |
| Red, repositorio y compilación | `pilot.spec` G, `workflow.spec`, `check:privacy` |

La creación simultánea desde dos navegadores distintos no tiene una prueba E2E propia: la cubren el id único que imponen las reglas y la relectura del cliente.

## Colección real

| Comprobación | Resultado |
|---|---|
| Pares / segmentos | 58 / 1.538 |
| Directos / con adicionales | 35 / 23 |
| Subconjunto de ocho desde la carpeta completa, con dos evaluadores | 16 asignaciones; seis casos de 26 segmentos y dos de 28 |
| Recorrido de las selecciones pendientes | 23 casos, 30 habilidades y 90 repeticiones visibles; ninguna decidida |
| Videos decodificados | 58 de 58 |
| Validar la carpeta / verificar un MP4 de 471 MB | 0,13 s / 2,9 s |
| Cambio de intento | mediana 0,19 s; máximo 0,33 s |
| Memoria tras seis videos | de 6,4 a 7,2 MB |

Medido en un servidor de 32 núcleos: un portátil será más lento.

## Pantallas

Comprobadas a 1366 × 768, 1440 × 900, 1920 × 1080, 1024 × 768 y 820 × 1180: sin desplazamiento horizontal y, en las de escritorio, con todos los criterios y controles visibles. Las capturas de entonces, rehechas con la figura sintética, están en [capturas/0.2.0](capturas/0.2.0/).

## No probado

Firebase y Netlify reales, selector nativo de carpetas, Safari, Firefox, portátiles y uso por personas.
