# 36 · Limitaciones y pendientes de la cuarta iteración

## Requieren configuración o validación externa

| Pendiente | Por qué |
|---|---|
| Probar con Google Drive, OAuth y Netlify reales | Todo se validó con el simulador local de Google y los emuladores de Firebase. No se creó ninguna credencial ni se tocó ningún permiso real. |
| Primera subida real a `gdrive:DIANA_TGMD3` | Solo se ejecutó la simulación: 77 nuevos, 29,81 GB, 0 errores. |
| Dominio de descarga de Drive en la CSP | Se permite `www.googleapis.com`. Si Google redirige el contenido a otro dominio, el navegador lo bloqueará y habrá que añadirlo (docs/29). |
| Aviso «aplicación no verificada» y nueva autorización cada 7 días | Propio del modo «Testing» de OAuth con `drive.readonly`. Se evita con el tipo «Interno» (Workspace) o con la verificación de Google. |
| Alternativa `drive.file` + Google Picker | No implementada: requiere el cliente real para comprobar su comportamiento con archivos compartidos. |

## Limitaciones funcionales

| Limitación | Alternativa actual |
|---|---|
| Liberación de espacio para revisores | El panel autoriza solo a evaluadores. El revisor borra a mano tras cerrar su revisión. |
| Versión nueva de un caso desde el catálogo | «Crear versión nueva» usa la carpeta local abierta o la misma segmentación. Tras `--new-version`, abra la carpeta con el CSV corregido para crear la versión. |
| Reanudación entre sesiones | Una descarga cortada se reanuda dentro de la misma pestaña. Si se cierra la pestaña, empieza de nuevo, sin dejar archivos a medias. |
| Espacio libre en disco | El navegador no informa del espacio libre de la carpeta. Se muestra el tamaño antes de descargar, y si se agota se avisa y se descarta el archivo incompleto. |
| Equipo local | DIANA solo sabe lo que el navegador comprueba o lo que la persona declara (borrados «comprobados» frente a «manuales»). |
| Estratificación del reparto | Por cantidad, tamaño, azar reproducible y carga pendiente. No por variables demográficas, porque la aplicación no tiene esos datos. |
| Cuotas de Firestore | Cifras medidas con emuladores (docs/34). En el plan Spark, un uso muy intenso el mismo día podría acercarse a 50.000 lecturas. |

## Decisiones científicas que siguen abiertas

D1, D2, D3 y D7 (docs/19) siguen bloqueando el piloto. Esta iteración no las resuelve ni introduce criterios nuevos: la revisión individual registra decisiones justificadas, pero no define cómo tratar la lateralidad sin registro ni la práctica en casos con dos segmentos.

## Dependencias

`npm audit` señala vulnerabilidades preexistentes en `@grpc/grpc-js`, que llega por el SDK completo de Firestore (en el navegador se usa Firestore Lite), y en herramientas de desarrollo. Corregirlas exige pasar a Firebase 13: queda para una actualización aparte, con sus propias pruebas.
