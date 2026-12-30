# Registro de cambios

La versión del aplicativo es independiente de las del catálogo, las guías, el motor y el contrato de segmentación.

## 0.4.0-rc.1 — 2026-12-30

Distribución de materiales por Google Drive, lotes, asignación automática, revisión individual y liberación de espacio. No cambian el catálogo, la puntuación, las reglas de selección de intentos, la lateralidad ni las versiones científicas.

### Añadido
- **Lotes** dentro de cada ronda y **rondas independientes** (piloto, capacitación), sin cambiar identificadores existentes.
- **Asistente de distribución**: por cantidad, por tamaño, aleatoria con semilla o el mismo conjunto; muestra piloto, solo no distribuidos, carga pendiente. Previsualizar no escribe; confirmar es idempotente.
- **Catálogo de materiales** (`materials`, `material_segmentations`) y registro de participantes desde él.
- **Herramienta de sincronización** para Phantom (`npm run sync:drive`), con simulación por defecto, subida inmutable, verificación y versionado explícito.
- **Funciones de Netlify**: vínculo de la cuenta de Google, plan y ejecución por bloques de los accesos, autorización de descargas. Ningún video pasa por ellas.
- **Descargas al equipo** (Chrome y Edge): carpeta recordada por usuario, cola con dos en paralelo, progreso, velocidad y tiempo restante, reanudación con Range, SHA-256 durante la descarga, sin archivos a medias y sin sobrescribir archivos distintos.
- **Enlaces personales de entrega** (`/descargas/{id}`).
- **Liberación de espacio**: autorización auditada, aviso persistente y borrado comprobado, o declaración de borrado manual.
- **Revisión individual** (`reviews`), diferenciada de la concordancia: aprobar, solicitar correcciones o revisar decisiones con justificación, sin tocar la evaluación original.
- Página **Distribución** y resumen de distribución y revisiones en el Inicio del estudio.

### Cambiado
- Exportación `diana-tgmd3-export.3`: conserva las columnas de `.2` y añade al final `study_id`, `round_kind`, `lot_id`, `review_mode` y `review_outcome`, además de `record_type=review`.
- CSP: añade `accounts.google.com/gsi/` y `www.googleapis.com`. COOP pasa a `same-origin-allow-popups`.
- «Mis evaluaciones»: estados «No comprobado», «Ausente», «Incompleto», «Disponible» y «Verificado»; el botón de una evaluación enviada se llama «Consultar».
- Las tablas desplazables se pueden recorrer con el teclado.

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
