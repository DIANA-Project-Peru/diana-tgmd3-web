# Registro de cambios

La versión del aplicativo es independiente de las del catálogo, las guías, el motor y el contrato de segmentación.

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
