# 25 · Auditoría de la cuarta iteración

Fecha: 30 de diciembre de 2026. Rama de trabajo: `feature/distribution-drive-review`, creada desde `main` (4697d9c).

## Estado inicial

| Elemento | Encontrado |
|---|---|
| Rama principal | `main` = `origin/main` = 4697d9c, sin cambios pendientes |
| Commits posteriores a la tercera iteración | c6e33ec (tiempos de espera y recuperación) y 4697d9c (tres perfiles y paneles por perfil) |
| Etiquetas | `v0.1.0`, `v0.2.0-rc.1`, `v0.3.0-rc.1` |
| Versión del paquete | `0.3.0-rc.1` |
| Perfiles | `admin` (Administrador), `rater` (Evaluador), `adjudicator` (mostrado como «Revisor»). El rol `supervisor` se retiró: las cuentas con ese rol quedan bloqueadas por las reglas. |
| «Campaña» | Se muestra como «Estudio». Las rutas `/campanas/*` redirigen a `/estudios/*`. El documento sigue siendo `campaigns/{id}`. |

## Diferencias respecto a la última intervención de Claude

1. Las correcciones de conectividad (proxy de Vite para el piloto por túnel SSH, tiempos de espera de 20 a 45 s) se integraron en `main` tal como se entregaron.
2. Codex retiró el rol Supervisor, consolidó tres perfiles, renombró campañas a estudios, añadió un panel por perfil (`Overview`, `Metrics`) y la creación automática del estudio `DIANA` al entrar por primera vez como administrador.
3. Las reglas de Firestore exigen ahora un rol vigente (`admin`, `rater`, `adjudicator`) en cada operación.
4. La colección local pasó de 58 a 77 participantes.

## Línea base verificada (antes de cambiar nada)

| Suite | Resultado |
|---|---|
| Tipos y estilo | Sin errores |
| Unitarias | 84 aprobadas, 1 fallida |
| Reglas de Firestore | 48 aprobadas |
| Navegador, datos sintéticos | 35 aprobadas (14 + 13 + 7 + 1) |
| Navegador, colección real | 1 fallida, 5 sin ejecutar |
| Privacidad del repositorio | Sin material sensible |

Las dos fallas de la línea base tienen la misma causa: las pruebas con la colección real esperaban 58 participantes. El informe anterior de «6 aprobadas con la colección real» no es reproducible con la colección actual. Se actualizaron a las cifras verificadas de los 77 sin rebajar ninguna comprobación.

## Colección real (verificada con el lector de la aplicación)

| Indicador | Valor |
|---|---:|
| Pares MP4 + CSV válidos | 77 |
| Segmentos temporales | 2.038 |
| Con dos intentos directamente elegibles | 49 |
| Con selección de intentos pendiente | 28 (36 habilidades) |
| Tamaño total | 29,81 GB (27,76 GiB); MP4 de 227 a 672 MB, media 387 MB |
| Códec (muestra de 13) | AV1 |

## Infraestructura comprobada (sin mostrar credenciales)

- `rclone` v1.74.1 con dos destinos: `gdrive:` (Google Drive, alcance `drive`, cliente OAuth predeterminado de rclone) y `onedrive_diana:` (OneDrive personal).
- Google Drive: 5 TiB, 255,7 GiB usados, 4,72 TiB libres. Todavía no existe `DIANA_TGMD3/`.
- No fue posible determinar, sin mostrar el correo, si la cuenta de Drive es personal o de Google Workspace: docs/29 cubre ambos casos.

## Auditoría de las dependencias

`npm audit` señala vulnerabilidades preexistentes: `@grpc/grpc-js` llega a través del SDK completo de Firestore, pero la aplicación usa Firestore Lite (REST) en el navegador; las demás están en herramientas de desarrollo (`firebase-tools`). Corregirlas exige pasar a Firebase 13, un cambio mayor que se deja para una actualización aparte. Esta iteración añade una sola dependencia de desarrollo (`tsx`) y ninguna de ejecución.

## Problemas encontrados y corregidos durante la iteración

| Problema | Corrección |
|---|---|
| `access-run` releía todas las colecciones en cada bloque: unas 105.000 lecturas en la primera sincronización de 400 participantes, por encima de la cuota gratuita diaria (50.000) | Cada operación se valida con una consulta acotada a esa persona (Codex). |
| La alternativa de reglas para cambiar el diseño del plantel aceptaba escrituras vacías (detectado por una prueba anterior) | Exige que `planned` cambie de verdad. |
| Listar cientos de materiales descargaría sus segmentos (unos 5 KB cada uno) | La segmentación vive en `material_segmentations`, que solo se lee al registrar. |
| Leer el caso de cada asignación para conocer su tamaño (unos 10 KB por caso) | Las asignaciones nuevas guardan `video_size`, comprobado por las reglas. |
| Una descarga quedaba colgada si la conexión se quedaba muda | El trabajador aborta y reanuda con `Range` tras 30 s sin datos. |
| Si faltaba solo el MP4 o solo el CSV, el par no podía completarse | Estado «Incompleto», que se descarga como pendiente. |
| La tabla de resumen de una revisión cerrada no era accesible con teclado | `DataTable` se vuelve enfocable solo cuando se desplaza. |
| Un administrador podía conceder acceso a material inválido | Se exige siempre `validation: 'valid'` (Codex). |
