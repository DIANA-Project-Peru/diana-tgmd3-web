# 12 · Limitaciones y pendientes

## Implementado, pendiente de verificación

- **Firebase y Netlify reales.** Todo se probó con emuladores y con las cabeceras de `netlify.toml` en un servidor local. Faltan el correo de invitación, las cuotas y la latencia reales.
- **Botón «Abrir carpeta»** (File System Access API). El selector nativo no se puede automatizar; las pruebas usan la opción alternativa, que comparte el resto del código. Igual con arrastrar y soltar.
- **Equipos de los evaluadores.** El rendimiento se midió en un servidor de 32 núcleos, sin disco externo. Un portátil modesto será más lento, sobre todo al verificar desde USB y al decodificar AV1 en 1080p y 60 fps.
- **Navegadores.** Solo Chromium. Safari decodifica AV1 únicamente en equipos Apple recientes; Firefox no se probó.
- **Uso prolongado** con personas y lectores de pantalla.

## Límites de diseño

- La carpeta se vuelve a abrir tras recargar la página: el navegador no conserva el acceso.
- La adjudicación admite dos o tres evaluadores por caso.
- La adjudicación se guarda con un botón, no automáticamente.
- Las tablas cargan la campaña completa. Es cómodo con cientos de casos; con miles habría que paginar.
- Los eventos de usuarios no pertenecen a una campaña y solo se consultan en la consola de Firebase.
- Los atajos están documentados, pero no se pueden reconfigurar.
- El catálogo y las 100 casillas se repiten en `firestore.rules`. Una versión nueva del catálogo con otros criterios exige actualizar ambos.

## Pendiente de implementación

- Registro de lateralidad (depende de una decisión científica).
- Entrenamiento y calibración dentro de la aplicación.
- ICC y kappa con intervalos: conviene hacerlos con el CSV de pares.
- Firebase 13, cuando el equipo use Node 24.

## Pendiente de validación científica

Ver el [documento 06](06_MOTOR_PUNTUACION_TGMD3.md): traducción, guías, lateralidad, intento adicional, fases breves y repeticiones insuficientes. Decida además quién puede evaluar, el número de evaluadores por caso y el umbral de acuerdo **antes** del piloto.

## Recomendación para el piloto

1. Resolver por escrito lateralidad y criterio para «no observable».
2. Dos evaluadores, un supervisor y un adjudicador; 6 a 8 participantes, incluidos 2 con repeticiones adicionales.
3. Ambos evalúan todos los casos sin comentar resultados.
4. Medir tiempo por participante, proporción de «no observable» por criterio, incidencias y acuerdo por criterio.
5. Revisar primero los criterios con peor acuerdo: suelen señalar textos ambiguos, no malos evaluadores.
6. No usar los datos del piloto como referencia definitiva si después cambian el catálogo o la guía.
