# 29 · Configuración de Google Drive, OAuth y Netlify Functions

Ningún paso de este documento se ha ejecutado contra los servicios reales: requiere su cuenta y su autorización. Todo se probó con emuladores y con el simulador de Google (`scripts/mock-google.mjs`).

## 1. Proyecto de Google Cloud

Use el proyecto de Firebase existente (`diana-tgmd3-web`), visible también en Google Cloud Console.

1. **APIs y servicios > Biblioteca**: habilite **Google Drive API**.
2. **APIs y servicios > Pantalla de consentimiento de OAuth** (Google Auth Platform):
   - Tipo de usuario **Externo**. Si la cuenta es de Google Workspace y todos los evaluadores pertenecen a ese dominio, elija **Interno**: no hay verificación ni caducidad semanal.
   - Nombre «DIANA TGMD-3», correo de asistencia y dominio autorizado `netlify.app` (o el dominio del sitio).
   - Alcances: `openid`, `.../auth/userinfo.email` y `https://www.googleapis.com/auth/drive.readonly`.
   - Estado **Testing**. En **Usuarios de prueba**, añada la cuenta de Google de cada evaluador y revisor (máximo 100).
   - En Testing, Google muestra «Google no ha verificado esta aplicación», con un botón para continuar, y pide autorizar de nuevo cada 7 días.
3. **Credenciales > Crear credenciales > ID de cliente de OAuth**:
   - Tipo **Aplicación web**.
   - Orígenes autorizados: `https://diana-tgmd3-web.netlify.app` (y el del sitio de pruebas, si existe).
   - No hacen falta URI de redirección: el inicio de sesión de Google funciona con ventana emergente.
   - Anote el **ID de cliente**. No es secreto. No cree ni use el «secreto de cliente».

## 2. Cuenta de servicio (solo para las funciones)

1. **IAM y administración > Cuentas de servicio > Crear**: `diana-drive-access`. Rol **Usuario de Cloud Datastore** (`roles/datastore.user`) en el proyecto, y ningún otro.
2. **Claves > Agregar clave > JSON**. Descárguela en su equipo y **no la suba a ningún repositorio ni carpeta compartida**. Si la organización tiene la política `iam.disableServiceAccountKeyCreation`, un administrador de la organización debe permitir la creación de claves para este proyecto.
3. Copie el `client_email` de la clave: lo usará en el paso 3.

## 3. Carpeta de Google Drive

1. Ejecute la primera sincronización (docs/30). Crea `DIANA_TGMD3/Videos` y `DIANA_TGMD3/Historico` en su Drive.
2. En drive.google.com, carpeta `DIANA_TGMD3` > Compartir: añada el `client_email` de la cuenta de servicio como **Editor**, sin notificar. Es la única persona o cuenta con la que se comparte la carpeta entera.
3. No active «Cualquier persona con el enlace». Compruebe en la configuración de la carpeta que los editores **pueden** cambiar permisos (es lo predeterminado): la cuenta de servicio concede y retira la lectura de cada archivo.
4. Anote el ID de la carpeta `Videos` (la parte final de su URL): es `DRIVE_FOLDER_ID`.

## 4. Variables de entorno en Netlify

**Site configuration > Environment variables.** Las de las funciones deben tener alcance **Functions** (no **Builds**) y valores distintos por contexto (Production / Deploy previews).

| Variable | Alcance | Valor | ¿Secreta? |
|---|---|---|---|
| `VITE_FIREBASE_*`, `VITE_APP_ENV` | Builds | Las actuales (docs/10) | No |
| `VITE_DRIVE_ENABLED` | Builds | `true` | No |
| `VITE_GOOGLE_CLIENT_ID` | Builds | ID de cliente de OAuth | No |
| `DIANA_FUNCTIONS_ENV` | Functions | `production` (o `staging` en el proyecto de pruebas) | No |
| `FIREBASE_PROJECT_ID` | Functions | `diana-tgmd3-web` | No |
| `FIREBASE_WEB_API_KEY` | Functions | El mismo valor que `VITE_FIREBASE_API_KEY` | No |
| `GOOGLE_OAUTH_CLIENT_ID` | Functions | El mismo ID de cliente de OAuth | No |
| `GOOGLE_SA_EMAIL` | Functions | `client_email` de la clave | No |
| `GOOGLE_SA_PRIVATE_KEY` | Functions | `private_key` de la clave, tal cual (con `\n`) | **Sí**: márquela como secreta |
| `DRIVE_FOLDER_ID` | Functions | ID de `DIANA_TGMD3/Videos` | No |

- **No ponga nunca la clave ni el correo de la cuenta de servicio en una variable `VITE_*`**: el navegador las vería.
- No defina en Netlify ninguna variable `*_EMULATOR_HOST` ni `GOOGLE_*_URL`: las funciones se niegan a arrancar si las encuentran en producción.
- AWS Lambda limita el entorno de una función a 4 KB en total. Por eso se usan solo `client_email` y `private_key`, no el JSON completo.
- Para que las vistas previas no toquen producción, deje sin definir `DIANA_FUNCTIONS_ENV` en el contexto «Deploy previews», o asígnele el proyecto de pruebas. Sin configuración, las funciones responden «no configurado» y la aplicación sigue funcionando con carpetas locales.

## 5. Funciones y seguridad del sitio

- `netlify.toml` declara `netlify/functions`. Las rutas son `/api/drive-status`, `/api/drive-link`, `/api/access-plan`, `/api/access-run` y `/api/download-access`.
- La CSP añade solo `https://accounts.google.com/gsi/` (inicio de sesión de Google) y `https://www.googleapis.com` (API de Drive). Si al probar en producción el navegador bloquea una descarga y la consola nombra otro dominio de Google, añádalo **solo** a `connect-src` y anótelo aquí.
- `Cross-Origin-Opener-Policy` pasa de `same-origin` a `same-origin-allow-popups`, que la ventana de autorización de Google necesita.

## 6. Publicar las reglas

Las reglas de esta iteración solo amplían las anteriores. Despliéguelas antes que el sitio:

```bash
npx firebase deploy --only firestore:rules --project diana-tgmd3-web
```

## Pasar de «Testing» a producción en OAuth

Con un alcance restringido (`drive.readonly`) y más de 100 usuarios, o para quitar el aviso, Google exige verificar la aplicación, lo que puede incluir una evaluación de seguridad. Para el equipo actual (menos de 10 personas) no es necesario. La alternativa sin alcance restringido es `drive.file` con el Google Picker: la persona elegiría los archivos en un diálogo de Google en cada descarga. Implementarla requiere probarla con el cliente real (docs/36).
