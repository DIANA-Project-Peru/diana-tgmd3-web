# 35 · Despliegue y reversión de 0.4.0-rc.1

Nada de esto se ha ejecutado. Cada paso necesita su autorización.

## Orden de despliegue

1. **Revise** la rama `feature/distribution-drive-review` y las capturas de `docs/capturas/0.4.0/`.
2. **Pruebas locales** (desde Phantom):
   ```bash
   cd ~/workspaces/diana_dtw_workspace/DIANA_TGMD3_Web && npm ci && npm test && npm run test:rules && npm run test:e2e
   ```
3. **Piloto local con los videos reales**, sin Google ni Firebase reales:
   ```bash
   cd ~/workspaces/diana_dtw_workspace/DIANA_TGMD3_Web && npm run pilot:local -- --drive ../TGMD3_Local/Videos
   ```
   Abra `http://127.0.0.1:5173` por el túnel de VS Code. Las cuentas son `admin1`, `rater1`, `rater2`, `rater3` y `adj1` `@demo.test`, contraseña `demo-1234`. La cuenta de Google simulada es el mismo correo.
4. **Suba la rama** (no la mezcle todavía):
   ```bash
   cd ~/workspaces/diana_dtw_workspace/DIANA_TGMD3_Web && git push -u origin feature/distribution-drive-review
   ```
   Netlify creará una vista previa. Mientras el contexto «Deploy previews» no tenga `DIANA_FUNCTIONS_ENV`, sus funciones responderán «no configurado».
5. **Configure Google y Netlify** (docs/29).
6. **Publique las reglas** (amplían las actuales; los documentos existentes siguen siendo válidos):
   ```bash
   cd ~/workspaces/diana_dtw_workspace/DIANA_TGMD3_Web && npx firebase deploy --only firestore:rules --project diana-tgmd3-web
   ```
7. **Primera sincronización** (docs/30), con `--dry-run` antes de `--apply`.
8. **Mezcle en `main`** y deje que Netlify publique producción:
   ```bash
   cd ~/workspaces/diana_dtw_workspace/DIANA_TGMD3_Web && git switch main && git merge --no-ff feature/distribution-drive-review && git push origin main
   ```
9. **Comprobación en producción**, con una cuenta de evaluador de prueba que usted controle:
   1. vincular Google;
   2. elegir carpeta;
   3. descargar un participante;
   4. abrirlo;
   5. en «Distribución», «Actualizar accesos»;
   6. retirar la asignación y comprobar que el acceso desaparece en la sección «Compartir» del archivo en Drive.

## Reversión

| Qué revertir | Cómo | Efecto |
|---|---|---|
| Sitio | En Netlify, «Deploys» > el despliegue de 0.3.x > **Publish deploy** | Vuelve la interfaz anterior. Los datos nuevos (lotes, materiales, revisiones) quedan en Firestore sin usarse. |
| Funciones | Borre `DIANA_FUNCTIONS_ENV` en Netlify | Las funciones responden «no configurado»; las personas trabajan con carpetas locales. |
| Accesos de Drive | En DIANA: retirar asignaciones o deshabilitar usuarios y «Actualizar accesos». En Drive: quitar a la cuenta de servicio de `DIANA_TGMD3` | Las descargas dejan de funcionar; las copias locales siguen. |
| Reglas | `git show v0.3.0-rc.1:firestore.rules > /tmp/rules-0.3.rules` y `npx firebase deploy --only firestore:rules` con ese archivo | **Solo si no se crearon documentos de las colecciones nuevas que deban seguir escribiéndose.** Las reglas 0.3 ignoran los campos nuevos al leer y no permiten crearlos. |
| Código | `git revert` de los commits de esta rama en `main` | Sin pérdida de datos. |

Ningún paso de reversión borra evaluaciones, revisiones ni archivos de Drive.
