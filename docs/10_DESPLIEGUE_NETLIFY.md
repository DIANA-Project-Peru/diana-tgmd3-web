# 10 · Despliegue en Netlify

No se ha creado ningún repositorio remoto ni sitio. Estos pasos los ejecuta el equipo.

## 1. Repositorio privado

```bash
npm run check:privacy
```

```bash
gh repo create diana-tgmd3-web --private --source=. --push
```

## 2. Sitio

1. Netlify → **Add new project → Import from GitHub** y elija el repositorio. Defina las variables del paso 3 antes del primer despliegue.
2. `netlify.toml` ya define `npm run build`, `dist`, Node 22, las cabeceras y la redirección de rutas internas.
3. En **Environment variables** cree las seis variables de `.env.example`, con valores distintos por contexto:

| Contexto | Proyecto Firebase |
|---|---|
| Production | producción |
| Deploy Previews y Branch deploys | pruebas |

`VITE_USE_FIREBASE_EMULATORS` es `false` en todos. `VITE_APP_ENV` es `production` solo en el contexto Production, y `staging` en el resto. Mientras solo exista el proyecto de pruebas, ponga `staging` también en Production.

La compilación **se detiene con un mensaje** si faltan variables o si una vista previa apunta a producción.

4. Añada el dominio a los dominios autorizados de Firebase.

Desde entonces, cada `git push origin main` publica. Una *pull request* genera un despliegue de prueba.

## 3. Comprobar tras publicar

- [ ] La ruta `/evaluaciones` recargada no da 404.
- [ ] La consola del navegador no muestra errores de CSP.
- [ ] Un usuario invitado recibe el correo y entra.
- [ ] En la pestaña Red, al reproducir un video solo hay peticiones a `firestore.googleapis.com`, `identitytoolkit.googleapis.com` y `securetoken.googleapis.com`.

## Notas

- Vite incorpora las variables al compilar: tras cambiarlas hay que volver a desplegar.
- No active Netlify Analytics por inyección de código, formularios ni *snippets*: la CSP los bloquearía.
- Para probar en local la compilación con las cabeceras reales: `node scripts/serve-dist.mjs dist 4173`.
- Si cambian las reglas de Firestore, publíquelas **antes** que la aplicación.
