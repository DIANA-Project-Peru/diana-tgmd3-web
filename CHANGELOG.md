# Registro de cambios

La versión del aplicativo es independiente de las del catálogo, las guías, el motor y el contrato de segmentación.

## 0.3.0-rc.1 — 2026-12-28

Rediseño con la identidad de DIANA. No cambian reglas, datos, exportaciones ni versiones científicas.

### Cambiado
- Sistema de diseño en `src/design/`, con logotipo, isotipo, Poppins e Inter alojadas en el proyecto.
- Encabezado, acceso, campañas, usuarios, listados, elección de intentos, adjudicación y resultados.
- Espacio de evaluación en tres columnas: habilidades, video y criterios. Cada una se desplaza por su cuenta.
- **Solo se puntúa el intento en pantalla:** el primer clic en la otra columna lo muestra; el segundo puntúa.
- 1 y 0 usan el mismo color al elegirlos.
- «Cerrar sesión» y la versión están en el menú de usuario.

### Añadido
- Línea de tiempo con inicio, fin, margen, tiempo bajo el puntero y evidencias.
- «Ampliar» (V), lista plegable y guía junto al video.
- Avance por campaña; búsqueda y filtros de usuarios; filtro por campaña y estado «En progreso».
- «Ayuda» según el rol, «Cambiar contraseña» e indicador de conexión.
- Pruebas de diseño y accesibilidad; recorrido de capturas con una figura sintética.

### Despliegue
- La CSP de `netlify.toml` añade `font-src 'self'`.

## 0.2.0-rc.1 — 2026-12-28

### Corregido
- Las adjudicaciones se identifican por sus evaluaciones exactas; ya no se reutiliza una con otras fuentes.
- Adjudicar discrepancias exige el video y el CSV del caso, verificados.
- Resultados y exportaciones parten siempre de una lectura coherente y separan vigentes, adjudicados e históricos.
- Si el navegador no puede conservar una copia local, se dice y se ofrece un respaldo.
- No se eligen intentos sobre tiempos que no caben en el video.
- Las columnas de puntuación no se mueven al cambiar de intento.

### Añadido
- Registro de lateralidad con fuente, congelado al empezar.
- Registro de un subconjunto de la carpeta y pestaña «Preparación» con cola de selección.
- Exportación ZIP con manifiesto, asignaciones, tiempos activo y transcurrido.
- `npm run pilot:local`: entorno local con datos persistentes.
- Consulta de adjudicaciones históricas.
- `VITE_APP_ENV` y bloqueo de vistas previas de Netlify contra producción.

### Seguridad
- Colección `rosters`; los evaluadores ya no leen campañas; sin eventos de auditoría sueltos.

### Versiones
- Exportación `diana-tgmd3-export.2`. Clasificación lateral `tgmd3-lat-prop.1` (nueva).
- Sin cambios: catálogo `tgmd3-erf2019-es-prop.1`, guías `tgmd3-guide-es-prop.1`, motor `tgmd3-raw.1`, segmentación `diana-seg.1`.

## 0.1.0 — 2026-12-28
Primera versión funcional.
