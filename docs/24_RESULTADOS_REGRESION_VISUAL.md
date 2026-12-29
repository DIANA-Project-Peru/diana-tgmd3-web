# 24 · Resultados de la regresión visual y funcional

28 de diciembre de 2026 · 0.3.0-rc.1 · Linux, Node 20.20, Chromium, emuladores de Firebase. **No se contactó Firebase ni Netlify reales** ni se modificó ningún dato existente.

| Prueba | 0.2.0 | 0.3.0 |
|---|---:|---:|
| Unitarias con la colección real | 85 | 85 |
| Reglas de Firestore | 48 | 48 |
| E2E sintéticas | 26 | 33 |
| E2E con la colección real | 6 | 6 |
| **Total** | **165** | **172** |

También pasan tipos, estilo, `check:privacy` y la compilación de producción en una copia limpia.

## Pruebas nuevas (`tests/e2e/design.spec.ts`)

1. Acceso: marca, fuentes propias, mostrar contraseña, recuperación y errores.
2. Campañas vacías y con avance, filtros de usuarios, menú con teclado y ayuda.
3. Solo se puntúa el intento en pantalla; 1 y 0 con el mismo color.
4. Línea de tiempo: puntero, clic, márgenes y evidencias.
5. Lista plegable, «Ampliar» y guía sin mover los criterios.
6. Las 13 habilidades en seis resoluciones.
7. Sin recursos externos ni errores de consola.

El análisis de accesibilidad se añadió además a cinco pantallas de `pilot.spec`.

## Qué cambió en las pruebas anteriores

Ninguna se eliminó ni perdió comprobaciones.

| Cambio | Motivo |
|---|---|
| «Ingresar» → «Iniciar sesión» | Nuevo texto del botón |
| Cerrar sesión pasa por el menú de usuario | Nueva ubicación |
| Selector del nombre de la habilidad | Ahora el número es un elemento aparte |
| Las capturas pasan a `shots.spec.ts` | Un solo recorrido, con la figura sintética |

## Colección real

58 pares, 1.538 segmentos, 30 selecciones y 90 repeticiones recorridas sin decidir ninguna. Los 58 videos se decodifican.

| Medida | 0.2.0 | 0.3.0 |
|---|---|---|
| Validar la carpeta | 0,14 s | 0,16 s |
| Verificar un video | 2,9 s | 2,9 s |
| Cambio de intento, mediana y máximo | 0,19 y 0,33 s | 0,17 y 0,29 s |
| Memoria tras seis videos | 6,4 a 7,2 MB | 6,8 a 7,6 MB |
| Evaluación completa | 12 peticiones, 12 KB | 12 peticiones, 12 KB |

Medido en un servidor de 32 núcleos. Las diferencias de tiempo entran en la variación normal.

## Sin cambios

`firestore.rules`, `src/domain/`, `src/services/`, `src/media/`, `src/firebase/` y el guardado son idénticos a la 0.2.0. Versiones vigentes: catálogo `tgmd3-erf2019-es-prop.1`, guías `tgmd3-guide-es-prop.1`, motor `tgmd3-raw.1`, segmentación `diana-seg.1`, exportación `diana-tgmd3-export.2`, lateralidad `tgmd3-lat-prop.1`.

En configuración solo cambia la CSP, que añade `font-src 'self'`.

## Capturas

[Antes](capturas/0.2.0/) y [después](capturas/0.3.0/), a 1366 × 768, con los mismos datos y el mismo fotograma. Hay cuatro más a 1920 × 1080 y en tableta.

| Pantalla | Antes | Después |
|---|---|---|
| Acceso | ![](capturas/0.2.0/01_acceso.png) | ![](capturas/0.3.0/01_acceso.png) |
| Mis evaluaciones | ![](capturas/0.2.0/07_mis_evaluaciones.png) | ![](capturas/0.3.0/07_mis_evaluaciones.png) |
| Evaluación | ![](capturas/0.2.0/09_evaluacion_cinco_criterios.png) | ![](capturas/0.3.0/09_evaluacion_cinco_criterios.png) |
| Guía abierta | ![](capturas/0.2.0/10_guia_observacion.png) | ![](capturas/0.3.0/10_guia_observacion.png) |
| Elección de intentos | ![](capturas/0.2.0/06_seleccion_intentos.png) | ![](capturas/0.3.0/06_seleccion_intentos.png) |
| Adjudicación | ![](capturas/0.2.0/12_adjudicacion.png) | ![](capturas/0.3.0/12_adjudicacion.png) |
| Resultados | ![](capturas/0.2.0/13_resultados.png) | ![](capturas/0.3.0/13_resultados.png) |

## No probado

Firebase y Netlify reales con esta versión, portátiles, Safari, Firefox, lectores de pantalla y personas.
