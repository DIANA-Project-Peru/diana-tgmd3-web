# 34 · Resultados de pruebas de la cuarta iteración

Ejecutadas el 30 de diciembre de 2026 en Phantom, cada suite de navegador en su propia red aislada, con emuladores de Firebase, el simulador local de Google (`scripts/mock-google.mjs`) y datos sintéticos, salvo la suite con la colección real. **No se probó contra Firebase, Google Drive ni Netlify reales.**

## Resumen

| Suite | Antes (línea base) | Ahora |
|---|---:|---:|
| Unitarias | 84 + 1 fallida (colección de 58) | **102** |
| Funciones de Netlify (simuladas) | — | **52** |
| Sincronización (rclone simulado) | — | **11** |
| Reglas de Firestore | 48 | **58** |
| Navegador, datos sintéticos | 35 | **45** (14 + 13 + 7 + 1 + 8 distribución + 2 escala) |
| Navegador, colección real (77) | 1 fallida, 5 sin ejecutar | **6** |
| **Total** | 167 de 174 | **274, sin fallos** |

Tipos, estilo (`eslint .`) y revisión de privacidad (325 archivos): sin errores.

## Qué se adaptó en las pruebas anteriores (sin quitar comprobaciones)

| Prueba | Cambio | Motivo |
|---|---|---|
| Colección real (unitaria y navegador) | 58 → 77 pares; 1.538 → 2.038 segmentos; 35/23 → 49/28; 30 → 36 selecciones; 23/30/90 → 28/36/108 recorridas | La colección creció. Cifras verificadas con el lector de la aplicación. |
| Recursos con seis videos | Las posiciones fijas se calculan como seis participantes con intentos directos | Con 77, alguna posición fija caía en un caso sin elegir. |
| Diseño: enlace del estudio «DIS» | Localizador exacto | El nuevo menú «Distribución» también contiene «Dis». |
| Evaluador: «Carpeta sin abrir» → «No comprobado»; «Ver» → «Consultar» | Rótulos pedidos en la especificación | Misma comprobación. |

## Escenarios nuevos cubiertos

**Distribución.** 77 entre dos (39/38, en pruebas de funciones y de dominio); muestra piloto reproducible con semilla; 100 nuevos entre tres (34/33/33) sin tocar los anteriores; incorporación incremental; repetir una confirmación no duplica; cambio de evaluador tras retirar una asignación; concordancia con dos evaluadores; carga pendiente; equilibrio por tamaño; 1.000 participantes y 4 evaluadores en menos de 200 ms.

**Descargas.** Corte de red a mitad, reanudado con `Range` (siete peticiones de contenido para seis archivos); archivo existente y válido (no se vuelve a descargar); archivo distinto (no se sobrescribe hasta pulsar «Reemplazar»); solo falta el CSV (se descarga solo el CSV); token caducado (401, se pide otro y continúa); permiso retirado (403, sin archivos a medias); material corrupto (la huella no coincide: se descarta); navegador sin acceso a carpetas (enlaces restringidos de Drive, sin afirmar nada); carpeta recordada tras recargar.

**Seguridad.** Petición directa de un evaluador por un participante ajeno («No tiene asignado este participante», sin permiso creado en Drive); enlace personal abierto por otra persona; enlace revocado; enlace profundo sin sesión, que vuelve a la entrega después de ingresar; reglas: lotes, materiales, entregas, liberaciones, informes locales y revisiones contra intentos de escalada; las colecciones del servidor no se pueden escribir desde el navegador. Funciones: tokens ausentes o inválidos, usuario deshabilitado, rol retirado, rol incorrecto, cuenta de Google ya vinculada a otra persona, emuladores frente a producción, ningún secreto en los registros.

**Accesos.** Previsualizar no escribe; conceder lo nuevo (2 permisos); retirar al quitar una asignación (2 permisos, confirmados), conservando los de otras asignaciones; un permiso compartido por dos asignaciones no se retira al quitar una; los permisos externos no se tocan; límite de Drive (se detiene sin avanzar y se reanuda sin duplicar); errores permanentes registrados.

**Revisión.** Individual con decisión revisada y justificada (la evaluación original no cambia); concordancia que espera la segunda evaluación; diseño sin definir; reapertura (la revisión deja de ser vigente); un revisor que también evaluó el caso no puede revisarlo; exportación `.3`.

**Liberación.** Autorización solo de lo enviado; lo no enviado se excluye; borrado comprobado (huellas, ausencia posterior e informe `deleted_verified`); confirmación del usuario; el resto de la carpeta queda intacto.

**Sincronización.** Simulación sin escrituras; incremental; conflicto sin `--new-version` (código 2, nada sobrescrito); versión nueva explícita (histórico con el mismo ID); CSV inválido, huérfanos, nombres no válidos y duplicados; subida interrumpida reanudada sin duplicados; fallo de verificación (`sync_state: error`); campos exactos según las reglas; ningún secreto en la salida.

## Simulación real en Phantom (solo lectura)

```text
npm run sync:drive -- --dry-run --no-registry
Pares locales válidos 77.
Nuevos 77, sin cambios 0, conflictos 0, errores 0.
Bytes por transferir 29809309869, transferidos 0.
```

Tardó 50 s la primera vez, por las huellas de 30 GB, que quedaron en caché. Drive no se modificó: `DIANA_TGMD3/` sigue sin existir.

## Rendimiento (emuladores, Chromium sin interfaz gráfica, en este servidor)

| Medida | Resultado |
|---|---:|
| «Mis evaluaciones» con 400 asignaciones | 0,3–0,9 s, 6 peticiones a Firestore |
| Estudio con 1.000 participantes | 1,4 s |
| Previsualizar el reparto de 600 entre dos | 0,08 s |
| «Distribución» con 1.000 materiales | 0,2 s, 11 peticiones |
| Plan de accesos con 1.000 casos | 0,23 s |
| Descarga de 600 MB con verificación SHA-256 (red local) | 7,5–8,2 s |
| Memoria JS de la página durante esa descarga | 6 → 7 MB |
| Memoria residente del navegador durante esa descarga (perfil en disco) | +190–205 MB |
| Colección real: importar y validar 77 CSV | 0,15–0,2 s |
| Colección real: abrir y verificar el primer video | 2,9 s |
| Colección real: cambio de intento, mediana / máximo | 195 / 299 ms |
| Colección real: memoria JS tras seis videos | 7,8 → 8,7 MB |
| Colección real: 77 videos decodificados | 77 de 77 |

## Accesibilidad y diseño

Las pantallas nuevas («Mis evaluaciones» con descargas, sin acceso a carpetas, «Distribución», «Actualizar accesos», «Lotes», asistente, revisiones del administrador y del revisor, revisión individual) pasan el análisis automático WCAG 2.1 A/AA y no tienen desplazamiento horizontal a 1366×768, 1440×900, 1920×1080, 2560×1440 y 820×1180. Las capturas están en `docs/capturas/0.4.0/`.

## No probado

Google Drive, OAuth, Netlify Functions y Firestore reales; navegadores distintos de Chromium; equipos de los evaluadores (portátiles antiguos, conexiones lentas reales); lectores de pantalla; personas reales.
