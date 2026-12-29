# 12 · Limitaciones y pendientes

## Implementado, pendiente de verificación

- **Firebase y Netlify reales.** Todo se probó con emuladores y con las cabeceras de `netlify.toml` en un servidor local. Faltan el correo de invitación, las cuotas y la latencia reales.
- **Botón «Abrir carpeta»** (File System Access API). El selector nativo no se puede automatizar; las pruebas usan la opción alternativa, que comparte el resto del código. Igual con arrastrar y soltar.
- **Equipos de los evaluadores.** El rendimiento se midió en un servidor de 32 núcleos, sin disco externo. Un portátil modesto será más lento, sobre todo al verificar desde USB y al decodificar AV1 en 1080p y 60 fps.
- **Navegadores.** Solo Chromium. Safari decodifica AV1 únicamente en equipos Apple recientes; Firefox no se probó.
- **Uso prolongado** con personas y lectores de pantalla.

- **Rediseño 0.3.0.** Se validó con video sintético y análisis automático, no con evaluadores.

## Límites de diseño

- A 1366 × 768 el video ocupa algo menos que en la 0.2.0; «Ampliar» lo compensa ([documento 23](23_VALIDACION_UX.md)).
- La lista de campañas lee los casos y asignaciones de cada una. Con decenas de campañas grandes convendría guardar el resumen.

- La carpeta se vuelve a abrir tras recargar la página: el navegador no conserva el acceso.
- La adjudicación admite dos o tres evaluadores por caso. Con cuatro o más, el caso no aparece como adjudicable.
- Corregir la lateralidad después de empezar obliga a repetir el caso entero, también los criterios que no dependen de ella.
- La adjudicación se guarda con un botón, no automáticamente.
- Las tablas cargan la campaña completa. Es cómodo con cientos de casos; con miles habría que paginar.
- Los eventos de usuarios no pertenecen a una campaña y solo se consultan en la consola de Firebase.
- Los atajos están documentados, pero no se pueden reconfigurar.
- El catálogo y las 100 casillas se repiten en `firestore.rules`. Una versión nueva del catálogo con otros criterios exige actualizar ambos.

## Pendiente de implementación

- Conservar, con confirmación explícita, las decisiones no afectadas al crear una versión nueva.
- Entrenamiento y calibración dentro de la aplicación.
- ICC y kappa con intervalos: conviene hacerlos con el CSV de pares.
- Firebase 13, cuando el equipo use Node 24.

## Pendiente de validación científica

Ver el [documento 19](19_DECISIONES_CIENTIFICAS_PENDIENTES.md).

## Piloto

Ver el [documento 16](16_PROTOCOLO_PRUEBA_PILOTO.md).
