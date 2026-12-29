# 18 · Lista previa al despliegue

## Repositorio
- [ ] `npm run check:privacy` sin hallazgos.
- [ ] Repositorio **privado** y acceso limitado al equipo.
- [ ] La rama `feature/diana-design-system` se revisó y se integró en `main`; se publica la etiqueta `v0.3.0-rc.1`.
- [ ] En la vista previa, los títulos se ven en Poppins: confirma que la CSP con `font-src 'self'` se desplegó.

## Firebase de pruebas (`diana-tgmd3-staging`)
- [ ] Proyecto nuevo, sin Analytics ni Storage.
- [ ] Solo correo y contraseña.
- [ ] Firestore en modo producción; región acordada.
- [ ] `npm run test:rules` y después reglas publicadas en **este** proyecto.
- [ ] Primer administrador creado, y un segundo de respaldo.
- [ ] Dominio de Netlify autorizado en Authentication.
- [ ] Copias de seguridad y alerta de gasto.

## Netlify
- [ ] Variables por contexto; `VITE_APP_ENV=staging` en vistas previas.
- [ ] Mientras no exista producción, también `staging` en Production.
- [ ] El sitio muestra «Entorno de pruebas».

## Comprobar en el sitio publicado
- [ ] Recargar una ruta interna no da 404.
- [ ] Consola sin errores de CSP.
- [ ] Llega el correo de invitación.
- [ ] «Abrir carpeta» funciona en un equipo real de evaluador.
- [ ] Un video se verifica y se ve con fluidez.
- [ ] Desconectar la red, puntuar, reconectar: termina en «Guardado».
- [ ] En la pestaña Red solo aparecen los tres dominios de Google.
- [ ] Un evaluador no puede abrir la dirección de la evaluación de otro.

## Antes de evaluaciones reales (`diana-tgmd3-production`)
- [ ] Todo lo anterior, en el proyecto de producción.
- [ ] Decisiones D1 a D7 aprobadas por escrito.
- [ ] Autorización ética y de protección de datos para este uso.
- [ ] Ninguna cuenta de prueba.

## Si se pierde el acceso
- **Contraseña:** «Olvidé mi contraseña», o restablecer desde la consola de Firebase.
- **Único administrador deshabilitado o sin cuenta:** otro propietario del proyecto edita `users/{uid}` en la consola (`role: admin`, `status: active`). Es la única operación fuera de las reglas: anótela.
- Mantenga al menos dos propietarios del proyecto en Google Cloud.
