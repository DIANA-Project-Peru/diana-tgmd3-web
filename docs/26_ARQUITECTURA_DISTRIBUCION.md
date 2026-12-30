# 26 · Arquitectura de distribución

## Esquema seleccionado

```text
PHANTOM (servidor del proyecto, solo bajo demanda)
  Videos/ (MP4 + CSV procesados)
  npx tsx scripts/sync-drive.ts --apply
     │  rclone copyto --immutable (nunca sync ni delete)
     ▼
GOOGLE DRIVE del propietario
  DIANA_TGMD3/Videos/      un solo ejemplar de cada archivo, carpeta privada
  DIANA_TGMD3/Historico/   versiones sustituidas (conservan su ID de archivo)
     ▲                                   ▲
     │ permisos de lectura               │ descarga directa (API de Drive,
     │ por archivo y persona             │ token de Google de cada persona)
     │                                   │
NETLIFY FUNCTIONS (60 s, bajo demanda)   NAVEGADOR DEL EVALUADOR / REVISOR
  drive-status · drive-link              Chrome o Edge: guarda en su carpeta
  access-plan · access-run               (File System Access API), verifica
  download-access                        SHA-256, reanuda con Range
     │  cuenta de servicio: editora                 │
     │  de la carpeta y lectora/escritora           │
     │  de Firestore                                │
     ▼                                              ▼
FIREBASE: Authentication + Firestore (usuarios, estudios, lotes, asignaciones,
evaluaciones, revisiones, catálogo de materiales, accesos)
```

Los videos nunca pasan por Netlify, Firebase, GitHub ni por las funciones. Van de Google Drive al equipo de quien los necesita.

## Evaluación de la propuesta inicial

| Aspecto de la propuesta | Decisión | Motivo |
|---|---|---|
| Phantom + rclone + script bajo demanda | Adoptado | Sin procesos permanentes, sin exponer Phantom. El script es TypeScript (no Python) para usar **exactamente** el mismo lector de CSV que la aplicación: una validación duplicada en Python podría discrepar. |
| Una sola colección en Drive | Adoptado | Un archivo por versión; los permisos son por archivo. Drive ya no permite que un archivo esté en varias carpetas, así que «carpetas por evaluador» obligarían a duplicar videos. |
| Netlify Functions para permisos | Adoptado | Límite actual de 60 s por invocación síncrona: suficiente con procesamiento por bloques. No se usan funciones de fondo ni programadas. |
| Credenciales del propietario del Drive en las funciones | **Sustituido** por una cuenta de servicio | Un token de refresco del propietario con alcance `drive` (restringido) caduca a los 7 días si la aplicación de OAuth está en modo «Testing», y pasar a «Producción» exige verificación de Google. Una cuenta de servicio añadida como editora de la carpeta no depende de la pantalla de consentimiento ni caduca. |
| Descarga directa Drive → equipo | Adoptado | Con el token de Google **de la propia persona** (Google Identity Services en el navegador), nunca con credenciales del propietario. |

## Autenticación con Google Drive: análisis de alcances

| Opción | Funciona con archivos subidos por rclone | Inconveniente |
|---|---|---|
| `drive.file` (no sensible) | **No** por sí solo. Cubre archivos creados por esta aplicación o elegidos por la persona en el Google Picker. Un archivo compartido no basta. | Obligaría a usar el Picker: la persona marcaría a mano cada archivo en un diálogo de Google. Probarlo exige configurar el cliente; se deja documentado como alternativa. |
| `drive.readonly` (restringido) | **Sí**, para los archivos que se le compartan | Permite leer todo el Drive de la persona; requiere verificación de Google para más de 100 usuarios o para quitar el aviso. **Elegido**: el token vive solo en memoria y solo se envía a `www.googleapis.com` (y una vez a `drive-link`, que lo valida y lo descarta). |
| Credenciales del propietario en el navegador | — | **Prohibido**: entregaría acceso a todo el Drive del propietario. |
| Enlaces públicos o «cualquiera con el enlace» | — | **Prohibido** (material de menores). No se usan en ningún caso. |

Configuración mínima viable para pocos usuarios: aplicación de OAuth en modo «Testing», con las cuentas de Google de los evaluadores y revisores como usuarios de prueba (máximo 100). En ese modo Google pide repetir la autorización a los 7 días: la persona pulsa «Vincular» o «Descargar» y vuelve a autorizar. Si la cuenta del proyecto es de Google Workspace y todos los usuarios pertenecen a ese dominio, el tipo «Interno» evita la verificación y la caducidad (docs/29).

## Vinculación de cuentas

El correo de Firebase puede ser distinto del de Google. La función `drive-link` recibe un token de Google obtenido en el navegador y lo comprueba con `tokeninfo`: debe estar emitido para el cliente OAuth de DIANA (`aud`/`azp`), tener el correo verificado y no estar caducado. Solo entonces escribe `drive_links/{uid}`. Nadie puede declarar la cuenta de otra persona, y una misma cuenta de Google no puede vincularse a dos usuarios de DIANA.

## Permisos y revocación

- `access-plan` calcula de forma **global** los permisos que deben existir: lectura del MP4 y del CSV de cada asignación vigente de un evaluador activo con cuenta vinculada, más las descargas pedidas por revisores. Previsualizar no escribe nada.
- `access-run` aplica el plan por bloques (60 operaciones o unos 40 s por llamada). La interfaz lo llama en bucle, con progreso y reanudación; un límite de Drive detiene el bloque sin avanzar, y se reintenta.
- Retirar un permiso exige que ninguna otra asignación, lote o ronda vigente de esa persona necesite el mismo archivo. Se confirma con Drive antes de marcarlo como `revoked`. Si falla, queda `pending_revoke` y se ve en «Distribución».
- Los permisos que una cuenta ya tenía antes de DIANA se registran como `external` y nunca se retiran.
- Al retirar una asignación, deshabilitar un usuario o desvincular su cuenta, la siguiente «Actualizar accesos» retira lo que ya no corresponda.

## Enlaces personales

`/descargas/{id}`, con 128 bits aleatorios. El enlace solo localiza la entrega. Las reglas impiden que otra persona lea el documento, y cada descarga se autoriza de nuevo en el servidor. Un enlace reenviado muestra «Este enlace no está disponible para su cuenta». Funciona con recarga, enlace profundo y la redirección SPA de Netlify. Si no hay sesión, se pide ingresar y se vuelve a la entrega.

## Límites verificados (diciembre de 2026)

| Servicio | Límite relevante | Cómo se respeta |
|---|---|---|
| Netlify Functions | 60 s por invocación síncrona; 125.000 invocaciones/mes en el plan gratuito; variables de entorno de funciones ≤ 4 KB | Bloques de ≤ 40 s; se usan dos variables cortas para la cuenta de servicio, no el JSON completo. |
| Firestore (Spark) | 50.000 lecturas y 20.000 escrituras diarias; al superarlas se bloquean | Plan de accesos ≈ 3.500 lecturas con 400 participantes; descarga ≈ 20 operaciones por participante; ejecución sin relecturas globales. |
| Drive API | Cuotas por minuto amplias; límite de compartición no publicado (`sharingRateLimitExceeded`) | Sin correos de notificación (`sendNotificationEmail=false`), cambios por archivo en serie, reintento con espera exponencial. |
| OAuth «Testing» | 100 usuarios de prueba; autorizaciones de 7 días | Suficiente para el equipo; docs/29 describe el paso a producción. |

## Funcionamiento sin Google Drive

Si las funciones no están configuradas, la interfaz lo indica y todo sigue como antes: registro desde una carpeta local, apertura de carpetas, verificación de huellas y evaluación. La configuración de Drive es opcional y reversible.
