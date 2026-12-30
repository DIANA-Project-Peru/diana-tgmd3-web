# 05 · Seguridad y privacidad

> Desde la versión 0.4, los videos pueden descargarse desde una carpeta privada de Google Drive directamente al equipo de cada persona: vea [docs/33](33_PERMISOS_Y_PRIVACIDAD_DISTRIBUCION.md). Siguen sin pasar por Firebase, Netlify ni GitHub.

## Qué sale del equipo

| Dato | ¿Se envía? |
|---|---|
| Video, fotogramas, audio | **No** |
| Archivo CSV | **No**. Se guardan sus tiempos, identificadores y huella |
| Nombre de carpeta o ruta | **No** |
| Código seudónimo, tamaño y huellas | Sí |
| Decisiones, instantes, notas | Sí |
| Nombre y correo del **personal** | Sí, para su cuenta |
| Edad, sexo o nombre del participante | No se piden ni existen campos para ellos |

Las notas son texto libre: la interfaz recuerda no escribir datos identificables, pero no puede impedirlo.

## Cómo se garantiza

- **CSP** en `netlify.toml`: `connect-src` admite solo la propia web, Authentication y Firestore; `media-src` solo `blob:`. El navegador bloquearía un envío a cualquier otro destino.
- No hay analítica, fuentes externas, CDN, service worker ni mapas de código.
- La prueba E2E registra todas las peticiones y busca firmas MP4, cabeceras CSV, nombres de archivo y rutas.
- `npm run check:privacy` revisa el repositorio y las compilaciones.
- Firebase Storage no se usa ni se importa.

## Autorización

Las reglas de Firestore son la única barrera real; la interfaz solo las refleja. Se resumen en el [documento 04](04_MODELO_DATOS_FIRESTORE.md).

| Amenaza | Control |
|---|---|
| Alguien crea una cuenta con la clave pública de la API | Sin perfil no lee ni escribe nada |
| Elevar el propio rol | Solo un admin escribe perfiles, y nadie cambia su propio rol o estado |
| Cuenta deshabilitada con sesión abierta | Cada operación comprueba el estado |
| Leer respuestas de otro evaluador | Denegado por documento y por consulta |
| Modificar tras enviar | Denegado siempre; reabrir crea otro documento |
| Revisor que evaluó el caso | Denegado |
| Adjudicación con fuentes incompletas o caducadas | El servidor recalcula su id y la contrasta con el plantel vigente |
| Eventos de auditoría inventados | Cada evento debe estar enlazado desde el documento que cambia en ese lote |
| Operación crítica sin rastro | Exige un evento de auditoría en el mismo lote, con hora del servidor y autor reales |

## Datos en el equipo

- **Cambios sin sincronizar**, en `localStorage`: casillas, valores y notas, sin video. Se borran al confirmarse. No están cifrados.
- Al cerrar sesión con pendientes, la aplicación pregunta: volver, borrarlos o conservarlos. En equipos compartidos no los conserve.
- La sesión dura hasta cerrar la pestaña, salvo que se marque «Mantener la sesión en este equipo».
- Las exportaciones descargadas quedan bajo responsabilidad de quien las descarga.

## Límites conocidos

- Los administradores leen evaluaciones enviadas antes de que terminen las demás. No pueden evaluar con esa cuenta; no dé ese rol a quien aún evalúa.
- Quien administra el proyecto en la consola de Firebase puede leer y cambiar todo, sin pasar por las reglas.
- **Cegamiento.** Un evaluador puede deducir por `started` que otra persona empezó el caso. Si el estudio usa «el primer evaluador elige», los demás ven además su identificador interno (no su nombre ni código). Con elección por administrador eso no ocurre.
- Un evaluador retirado sigue pudiendo leer el caso y sus propias evaluaciones, no las ajenas.
- No hay permisos por estudio. Un administrador ve todos los estudios.
- La declaración de material verificado la hace el navegador del revisor. Las reglas comprueban que cita las huellas del caso, no que el archivo existiera ni que se haya visto.
- El tiempo activo y la versión de la aplicación también los declara el navegador.
- Las reglas no limitan la longitud de cada nota; lo hace la interfaz.
- `npm audit` señala dos grupos. El primero son herramientas de desarrollo (`firebase-tools` y sus dependencias: `tar`, `basic-ftp`, `re2` y otras), que solo se ejecutan en el equipo de desarrollo y no se publican. El segundo es `@grpc/grpc-js`, dependencia de Firebase para Node. No forma parte de la aplicación compilada. Se corrige con Firebase 13, cuyas herramientas de prueba exigen Node 24.
