# 11 · Resultados de pruebas (0.1.0)

> Primera iteración. Los resultados actuales están en el [documento 17](17_RESULTADOS_REGRESION.md).

28 de diciembre de 2026. Linux, Node 20.20, Chromium de Playwright 1.62, emuladores de Firebase 15.24. Todas las evaluaciones fueron simuladas y locales; ningún sistema de producción fue contactado.

| Conjunto | Resultado |
|---|---|
| Tipos y estilo | Sin errores |
| Unitarias | 57 superadas; 58 con la colección real |
| Reglas de Firestore | 27 superadas |
| E2E sintético, compilación con la CSP de producción | 14 superadas |
| E2E con la colección real | 4 superadas |
| Instalación limpia (`npm ci`, compilación y unitarias en una copia) | Correcta |
| `check:privacy` | Sin hallazgos |

## Colección real

| Comprobación | Resultado |
|---|---|
| Pares reconocidos | 58 |
| Segmentos | 1.538 |
| Casos directos / con repeticiones adicionales | 35 / 23 |
| Habilidades con repeticiones adicionales | 30 |
| Intentos tras elegir (26 por participante) | 1.508 |
| MP4 cuya SHA-256 coincide con el CSV | 58 de 58 |
| Videos decodificados y con duración suficiente | 58 de 58 |
| Evaluación completa: 13 habilidades, 26 intentos, 100 decisiones, recarga | Correcta en un video |

La elección de repeticiones adicionales se probó con datos sintéticos; en los 23 casos reales debe hacerla una persona.

## Rendimiento

Medido en un servidor de 32 núcleos con los archivos en disco local. No representa un portátil.

| Medida | Valor |
|---|---|
| Abrir la carpeta y validar 58 CSV | 0,13 s |
| Abrir y verificar un MP4 de 471 MB | 2,9 s |
| Mostrar el inicio de otro intento | mediana 0,18–0,20 s; máximo 0,37 s |
| Fotogramas perdidos en 2 s de reproducción | 0–1 de unos 227 |
| Memoria JavaScript tras seis videos seguidos | de 6,3 a 7,0 MB |
| Registrar 58 casos y asignarlos | 0,97 MB enviados |
| Evaluación completa por teclado | 12 KB enviados en 12 peticiones |
| Descarga inicial del evaluador | unos 200 KB comprimidos |

Las 12 peticiones corresponden a un ritmo de tecleo automático, que agrupa muchas decisiones. Una persona generará más: ver el costo estimado en el documento 02.

## Privacidad

La prueba registró todo el tráfico del flujo sintético completo. Solo hubo contacto con la propia web, Auth y Firestore. Ningún envío superó 60 KB ni contenía firmas MP4, cabeceras CSV, nombres de archivo o rutas.

## Errores encontrados y corregidos durante las pruebas

| Error | Corrección |
|---|---|
| Tras escribir una nota y pulsar un botón, los atajos seguían escribiéndose en la nota | El botón retira el foco del texto |
| Pasos rápidos de fotograma saltaban dos | Se ignoran avisos tardíos de fotogramas anteriores |
| Abrir dos veces a la vez una evaluación o una adjudicación daba error | Las llamadas comparten el resultado y se relee si otra sesión se adelantó |
| Reabrir una asignación retirada antes de empezar fallaba | Reglas y cliente admiten que la revisión anterior no exista |
| Iniciar un caso no actualizaba su fecha, y las reglas lo rechazaban | Se añade `updated_at` |

## No probado

Firebase y Netlify reales, el selector nativo de carpetas, Safari y Firefox, portátiles y uso por personas.
