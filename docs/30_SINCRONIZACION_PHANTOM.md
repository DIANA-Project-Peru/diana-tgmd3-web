# 30 · Sincronización desde Phantom

La herramienta `scripts/sync-drive.ts` se ejecuta **bajo demanda**, por SSH, y termina al acabar. No hay procesos permanentes, cron ni puertos abiertos. Usa el `rclone` ya configurado (`gdrive:`) sin leer ni copiar su configuración, y valida cada CSV con el mismo lector que la aplicación.

## Qué hace

1. Lee `TGMD3_Local/Videos` (junto al repositorio) y empareja `ID.mp4` con `ID.csv`.
2. Valida nombres, duplicados (también por mayúsculas y por huella repetida) y cada CSV.
3. Calcula el SHA-256 de cada archivo. Las huellas quedan en caché local (`~/.cache/diana-tgmd3/hashes.json`): la primera vez tarda alrededor de un minuto con 30 GB; después, segundos.
4. Lista `gdrive:DIANA_TGMD3/Videos` y clasifica cada par como **nuevo**, **sin cambios** o **en conflicto** (mismo nombre con otro contenido).
5. Sube solo lo nuevo, con `rclone copyto --immutable`. **Nunca** usa `sync`, `delete` ni enlaces públicos, y nunca sobrescribe un archivo existente.
6. Vuelve a listar y comprueba tamaño y huella de cada archivo subido.
7. Registra los materiales en DIANA con **su** sesión de administrador, así que las reglas de Firestore se aplican. Sin rutas locales ni contenido de archivos.
8. Muestra un resumen y, con `--report`, escribe un informe JSON.

Sin `--apply` la herramienta solo simula: no sube nada ni escribe en DIANA. Un archivo que falla no detiene a los demás. Repetirla tras una interrupción solo hace lo que falta.

## Primera vez

Desde Windows (PowerShell):

```powershell
ssh phantom
```

Ya en Phantom:

```bash
cd ~/workspaces/diana_dtw_workspace/DIANA_TGMD3_Web
```

Guarde los datos públicos del proyecto en su perfil, para no escribirlos cada vez:

```bash
printf '%s\n' 'export DIANA_FIREBASE_PROJECT_ID=diana-tgmd3-web' 'export DIANA_FIREBASE_API_KEY=<el valor de VITE_FIREBASE_API_KEY>' 'export DIANA_ADMIN_EMAIL=<su correo de administrador en DIANA>' >> ~/.bashrc && . ~/.bashrc
```

La contraseña **no** se guarda: se pide al aplicar y no se muestra al escribirla. Después del primer ingreso queda un token de sesión en `~/.config/diana-tgmd3/` (solo legible por usted). Para borrarlo:

```bash
npm run sync:drive -- --logout --env production --project-id diana-tgmd3-web
```

## Cada vez que tenga videos nuevos (por ejemplo, otros 100)

**1. Copie los MP4 y CSV procesados** a `~/workspaces/diana_dtw_workspace/TGMD3_Local/Videos/`, en la misma carpeta y sin subcarpetas, con los nombres `ID.mp4` e `ID.csv`.

**2. Simule:**

```bash
npm run sync:drive -- --dry-run --env production
```

Compruebe el resumen: «Nuevos 100, sin cambios 77, conflictos 0, errores 0» y los bytes por transferir. Si hay errores o conflictos, no siga y vea la sección siguiente.

**3. Aplique:**

```bash
npm run sync:drive -- --apply --env production --report ~/sincronizacion-$(date +%F).json
```

Pedirá la contraseña de DIANA. La subida de unos 40 GB depende de la velocidad de subida del servidor; puede dejarla corriendo dentro de `tmux` o `screen` por si se corta el SSH, y si se corta, vuelva a ejecutar el mismo comando.

**4. En DIANA (navegador):**
1. Estudio > **Participantes** > «Registrar desde el catálogo de materiales» > Marcar todos > Registrar.
2. **Preparación**: elija los intentos de los que tengan repeticiones de más.
3. **Lotes** > Crear lote (L03 «Segunda distribución») > **Distribuir** > evaluadores > «Solo participantes todavía no distribuidos» > Previsualizar > Confirmar.
4. **Distribución** > **Actualizar accesos** > Previsualizar > Aplicar.
5. Copie el enlace personal de cada evaluador y envíelo por correo o WhatsApp.

## Opciones

| Opción | Uso |
|---|---|
| `--dry-run` | Simulación (predeterminado). |
| `--apply` | Sube y registra. |
| `--env production\|staging\|emulator` | Proyecto donde registrar. Sin `--env`, la simulación no consulta el registro. |
| `--only ID1,ID2` · `--only-file lista.txt` | Solo esos participantes. |
| `--new-version ID` | Sustituye explícitamente la versión en Drive de ese participante (ver abajo). |
| `--no-registry` | Solo Drive, sin tocar DIANA. |
| `--report archivo.json` | Informe sin secretos. |
| `--source`, `--remote`, `--history` | Otras carpetas (por defecto `../TGMD3_Local/Videos`, `gdrive:DIANA_TGMD3/Videos` y `gdrive:DIANA_TGMD3/Historico`). |

Códigos de salida: `0` sin problemas, `1` errores, `2` conflictos pendientes.

## Conflictos y versiones

Un conflicto significa que ya hay en Drive un archivo con ese nombre y otro contenido, por ejemplo un CSV corregido. Nunca se sobrescribe, porque puede haber evaluaciones vinculadas a la versión anterior.

1. Compruebe que el cambio es intencionado.
2. Ejecute `npm run sync:drive -- --apply --env production --new-version ID`. El archivo anterior se mueve, sin copiarlo, a `DIANA_TGMD3/Historico/` con su huella en el nombre. **Conserva su ID de Drive**, así que las evaluaciones de la versión anterior siguen pudiendo descargarlo. El material anterior queda «sustituido» en DIANA.
3. En DIANA, cree la versión nueva del caso desde «Participantes» > «Crear versión nueva», abriendo la carpeta con el CSV corregido (docs/36).

## Si algo falla

| Mensaje | Qué hacer |
|---|---|
| «No hay conexión de red para rclone» | Revise la red de Phantom y repita. |
| «Falló rclone …» | Ejecute `rclone about gdrive:` para comprobar la cuenta. Si el token de rclone caducó, ejecute `rclone config reconnect gdrive:` (lo hace usted, no la herramienta). |
| «Falló la verificación en Drive» | El material queda con estado «Error» en «Distribución». Repita el comando: solo reintenta lo que falta. |
| «Se requiere un administrador activo» | La cuenta indicada no es administradora en DIANA. |
| «Falló la autenticación de Firebase» | Contraseña incorrecta o sesión caducada: ejecute `--logout` y repita. |
