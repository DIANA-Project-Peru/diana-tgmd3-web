# 27 · Modelo de datos: estudios, rondas, lotes y materiales

Los contratos están en `src/domain/distribution/types.ts` y `src/domain/model.ts`; `firestore.rules` los hace cumplir. Ningún documento contiene videos, fotogramas, rutas locales ni nombres de participantes.

## Conceptos

| Concepto | Qué es | Dónde vive |
|---|---|---|
| Estudio | Unidad científica (p. ej. `DIANA`) | `campaigns/{id}` sin `round_of` |
| Ronda | Evaluación independiente del mismo estudio (piloto, capacitación) | `campaigns/{estudio}-{SUFIJO}` con `round_of`, `round_kind`, `round_label` |
| Participante | Código de video (`X000_V000001`) | `video_id` |
| Material audiovisual | Una versión exacta del MP4 + CSV | `materials/{video}__{sha16 video}_{sha16 csv}` |
| Caso | Un participante en una ronda, con su versión de material | `cases/{ronda}__{video}__v{n}` |
| Lote | Entrega administrativa dentro de una ronda | `lots/{ronda}__{L01}` |
| Asignación | Un caso para un evaluador | `assignments/{caso}__{uid}`, con `lot_id` |
| Evaluación | Las decisiones de un evaluador (por revisión) | `evaluations/{caso}__{uid}__r{n}` |
| Revisión individual | Revisión de la única evaluación prevista | `reviews/{evaluación}__rev` |
| Adjudicación | Resolución de discrepancias entre 2 o 3 evaluaciones | `adjudications/{caso}__adj_{sha}` |

### Por qué las rondas son documentos `campaigns` aparte

Una evaluación piloto y una definitiva del mismo video y del mismo evaluador deben poder convivir sin mezclarse. Con rondas como estudios vinculados, los identificadores de caso, asignación y evaluación ya son distintos (`DIANA__X000…` frente a `DIANA-PILOTO__X000…`). Las reglas, la vigencia y las exportaciones existentes funcionan sin cambios. La alternativa de añadir la ronda a cada identificador habría obligado a reescribir todas las reglas y a migrar datos.

### Lotes y evaluaciones

Pertenecer a varios lotes no duplica evaluaciones: la evaluación depende del caso y del evaluador, no del lote. El lote queda registrado en la asignación (`lot_id`) y en la lista del lote (`video_ids`). Si el mismo evaluador debe evaluar dos veces el mismo video de forma independiente, se usa una ronda.

## Colecciones nuevas

| Colección | Escribe | Lee | Contenido |
|---|---|---|---|
| `lots` | Administrador | Administrador y revisores | `lot_id`, `campaign_id`, `name`, `status` (`open`/`closed`/`archived`), `video_ids` (≤ 1.000) |
| `materials` | Administrador (herramienta de sincronización con su sesión) | Administrador y revisores | Huellas, tamaños, ID de Drive, resumen de la segmentación, validación y estado de sincronización |
| `material_segmentations` | Administrador, en el mismo lote de escritura que el material | Administrador y revisores | La segmentación completa (inmutable). Va aparte para que listar materiales sea liviano. |
| `drive_links` | **Solo el servidor** | La propia persona y el administrador | Cuenta de Google comprobada (`google_email`, `google_sub`) |
| `drive_grants` | **Solo el servidor** | La propia persona y el administrador | Un permiso de lectura por persona y archivo, su estado y por qué existe |
| `access_jobs` | **Solo el servidor** | Administrador | Plan de «Actualizar accesos» y su avance |
| `deliveries` | Administrador | Administrador y el destinatario | Enlace personal de entrega (`active`/`revoked`) |
| `releases` | Administrador (auditado) | Administrador y el destinatario | Autorización para borrar copias locales, con las huellas de cada par |
| `local_reports` | El evaluador, dentro de una autorización vigente | Administrador y la propia persona | `deleted_verified` (la aplicación borró y comprobó) o `deleted_manual` (la persona lo declaró) |
| `reviews` | Revisor independiente | Administrador y revisores | Resultado (`approved`, `changes_requested`, `revised`), observaciones, decisiones cambiadas con su justificación |

## Campos añadidos a colecciones existentes (todos opcionales)

| Colección | Campo | Uso |
|---|---|---|
| `campaigns` | `round_of`, `round_kind`, `round_label` | Ronda de un estudio |
| `assignments` | `lot_id` | Lote con el que se asignó (debe existir, ser de la misma ronda y estar abierto) |
| `assignments` | `video_size` | Copia del tamaño del caso, comprobada por las reglas; evita leer cada caso al listar |
| `rosters` | `planned` (1, 2 o 3) | Diseño previsto: 1 = revisión individual; 2 o 3 = concordancia |

## Compatibilidad y migración

**No hay migración ni cambio destructivo.** Los documentos anteriores no tienen los campos nuevos y siguen siendo válidos:

- Asignaciones sin `lot_id`: aparecen como «Sin lote».
- Asignaciones sin `video_size`: «Mis evaluaciones» lee su caso para conocer el tamaño (solo esas).
- Planteles sin `planned`: con dos o más evaluadores se tratan como concordancia, como antes. Con uno solo aparecen como «Diseño sin definir», y el administrador elige en «Revisiones» si es una evaluación individual o si el caso espera otra evaluación.
- Estudios sin `round_of`: son estudios principales.

## Exportación `diana-tgmd3-export.3`

Conserva todas las columnas de `.2`, en el mismo orden y con el mismo significado. Añade al final de cada fila `study_id`, `round_kind`, `lot_id`, `review_mode` (`individual`/`concordance`/`undefined`) y `review_outcome`. Las revisiones individuales cerradas se exportan como `record_type=review`, con las decisiones originales y los cambios justificados aplicados; la evaluación original se exporta aparte, sin cambios. El conjunto «Revisados» reúne adjudicaciones y revisiones individuales; los tres conjuntos siguen siendo disjuntos. El manifiesto añade `current_reviews`, `individual_cases` y una nota con las evaluaciones individuales sin revisión cerrada.
