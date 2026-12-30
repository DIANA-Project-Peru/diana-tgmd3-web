# 33 · Permisos y privacidad en la distribución

Los videos son de participantes menores de edad y se tratan como material confidencial de investigación.

## Dónde está cada cosa

| Dato | Dónde | Quién accede |
|---|---|---|
| Videos originales sin comprimir | OneDrive institucional | Sin cambios en esta iteración |
| Videos comprimidos y CSV | Google Drive del propietario, carpeta privada `DIANA_TGMD3` | El propietario; la cuenta de servicio (editora); cada evaluador y revisor **solo** los archivos que necesita (lectura) |
| Copia de trabajo | Carpeta DIANA en el equipo de cada persona | Esa persona |
| Usuarios, asignaciones, evaluaciones, catálogo y accesos | Firestore | Según las reglas (abajo) |
| Videos o fotogramas | **Nunca** en Firestore, Firebase Storage, Netlify, GitHub ni en las funciones | — |

## Controles

**Las funciones validan cada llamada.** El token de Firebase se comprueba con Google, y en cada llamada se lee el perfil: debe estar activo y tener el rol requerido. Esto se hace explícitamente porque la cuenta de servicio no está sujeta a las reglas de Firestore. Un evaluador solo obtiene acceso a los casos que tiene asignados y no retirados. Un revisor, solo a casos activos que no evaluó.

**Permisos en Drive.** Lectura por archivo y por persona, sin correo de aviso. No se usan enlaces públicos, «cualquiera con el enlace», `rclone link` ni carpetas compartidas con evaluadores. La carpeta entera se comparte solo con la cuenta de servicio.

**Revocación.** Se retira lo que ya no tiene ninguna autorización vigente: asignación retirada, usuario deshabilitado o con otro rol, cuenta desvinculada o cambiada. Solo se marca como retirado tras confirmarlo con Drive. Los permisos previos a DIANA no se tocan.

**Enlaces personales.** El identificador es aleatorio, de 128 bits, pero no autoriza nada: solo el destinatario puede leer la entrega, y cada descarga se vuelve a autorizar.

**Credenciales.**
- La clave de la cuenta de servicio vive solo en una variable de Netlify con alcance «Functions», marcada como secreta.
- El token de Google de cada persona vive solo en la memoria de su pestaña y se olvida al cambiar de usuario.
- La contraseña del administrador en Phantom se pide en cada `--apply` y no se guarda; la sesión de la herramienta queda en un archivo 0600.
- La configuración de `rclone` no se lee ni se copia.
- Ninguna función registra tokens, correos de otras personas ni rutas; solo códigos de error.

**Escrituras desde Phantom.** La herramienta escribe con la sesión del administrador, así que las reglas de Firestore validan cada material.

**Equipos compartidos.** La carpeta recordada es por usuario y se puede olvidar. El navegador vuelve a pedir permiso en cada sesión salvo que la persona elija «permitir siempre».

**CSP.** Solo se añaden `https://accounts.google.com/gsi/` y `https://www.googleapis.com`, ambos necesarios, y COOP `same-origin-allow-popups` para la ventana de Google.

## Reglas de Firestore (resumen de lo nuevo)

| Colección | Escritura | Lectura |
|---|---|---|
| `lots`, `materials`, `material_segmentations`, `deliveries` | Administrador activo, con forma y campos exactos | Administrador y revisores (`deliveries`: el destinatario) |
| `releases` | Administrador activo, con evento de auditoría obligatorio | Administrador y el destinatario |
| `local_reports` | El propio evaluador, solo dentro de una autorización vigente que incluya ese participante | Administrador y la propia persona |
| `reviews` | Revisor independiente (sin asignación en el caso), sobre la única evaluación vigente de un caso con `planned == 1`; justificación obligatoria por decisión cambiada; auditado al cerrar | Administrador y revisores |
| `drive_links`, `drive_grants`, `access_jobs` | **Nadie desde el navegador** | La propia persona y el administrador (`access_jobs`: administrador) |

Las 48 pruebas de reglas anteriores siguen pasando, y otras 10 cubren lo nuevo, incluidos los intentos de escalada: un evaluador que se atribuye un lote, otra cuenta de Google o la revisión de su propia evaluación.
