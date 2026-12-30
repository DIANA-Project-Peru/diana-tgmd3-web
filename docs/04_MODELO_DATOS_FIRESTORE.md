# 04 · Modelo de datos Firestore

> Las colecciones y los campos opcionales añadidos en la versión 0.4 (lotes, rondas, materiales, accesos, entregas, liberaciones y revisiones individuales) se describen en [docs/27](27_MODELO_DATOS_DISTRIBUCION.md).

Los tipos exactos están en `src/domain/model.ts`. Colecciones de primer nivel, sin subcolecciones ni consultas de grupo.
Ningún documento se borra: `allow delete: if false` en todas las colecciones.

| Colección | Id | Contenido |
|---|---|---|
| `users` | uid de Auth | Perfil, rol único y estado |
| `campaigns` | código (`CAMP01`) | Estudio o proyecto |
| `cases` | `{campaign}__{video}__v{n}` | Material congelado: huellas, segmentos, pareja de intentos |
| `assignments` | `{case}__{uid}` | Un evaluador en un caso, y su progreso (sin puntuaciones) |
| `evaluations` | `{case}__{uid}__r{revision}` | Decisiones de un evaluador |
| `rosters` | `{case}` | Evaluadores vigentes del caso y su revisión. No lo leen los evaluadores |
| `adjudications` | `{case}__adj_{sha256}` | Decisión final, separada de las originales. La huella identifica las fuentes exactas |
| `audit_events` | aleatorio | Registro de solo inserción |

## Principios

1. **La pareja de intentos vive en el caso**, no en la evaluación. Todos los evaluadores del caso puntúan los mismos segmentos.
2. **`started` congela la selección y la lateralidad.** Pasa a `true` en el mismo lote que crea la primera evaluación. Para cambiarla después se crea otra versión del caso y la anterior queda `superseded`, con sus evaluaciones intactas.
3. **Cegamiento por reglas.** Un evaluador solo lee sus asignaciones, sus evaluaciones y los casos en que está asignado. El caso no revela quién más lo evalúa.
4. **Una evaluación enviada es inmutable.** Reabrir aumenta `assignments.revision`; el evaluador trabaja en un documento nuevo `r{n+1}` y `r{n}` no cambia.
5. **Concurrencia optimista.** Cada escritura exige `seq == anterior + 1`.
6. **Auditoría obligatoria.** Las operaciones críticas escriben `audit_ref` con el id de un `audit_events` creado en el mismo lote; las reglas lo verifican con `getAfter`.
7. **Una adjudicación se identifica por sus fuentes exactas.** Id = `{case_id}__adj_` + SHA-256 hexadecimal en minúsculas de los `evaluation_id` ordenados y unidos con `|`. Cambiar, añadir, retirar o reabrir un evaluador produce otro id; la anterior queda como histórica.
8. **El plantel (`rosters`) permite comprobar en el servidor que no falta ningún evaluador vigente**, algo que las reglas no pueden deducir consultando asignaciones.

## Reglas de acceso y transición

Usuario activo = existe `users/{uid}` con `status == 'active'` y rol `admin`, `rater` o `adjudicator`. Solo `admin` gestiona el estudio.

**audited(type, target)**: `getAfter(audit_events/{request.resource.data.audit_ref})` existe y cumple `at == request.time`, `actor_uid == auth.uid`, `type` y `target` esperados (`target` = `coleccion/id`).

### users
- Leer: el propio usuario (aunque esté deshabilitado, para informarle) o dirección activa.
- Crear: solo admin activo; `uid == id`; rol y estado válidos; `code` cumple `^[A-Za-z0-9_-]{2,20}$`; `audited('user_created')`.
- Actualizar: solo admin activo; cambian únicamente `display_name, code, role, status, updated_at, audit_ref`; `audited('user_updated')`. Nadie cambia su propio `role` o `status`.

### campaigns
- Leer: dirección o revisor. Crear: dirección; id según `ID_PATTERN` y sin `__`; `created_by == auth.uid`; `status == 'active'`.
- Actualizar: dirección; solo `name, project, selection_mode, status, updated_at`.

### cases
- Leer: dirección, revisor, o evaluador con `assignments/{case}__{uid}` existente.
- Crear: dirección; estudio activo; id == `{campaign_id}__{video_id}__v{version}`; `video_id` según `ID_PATTERN` y sin `__`; huellas de 64 hex; `status=='active'`, `started==false`, `superseded_by==null`; `required_slots.size() <= 100`; `catalog_version` igual al de la estudio. `laterality` válida (ver abajo). En el mismo lote existe `rosters/{case}`. Si `version > 1`, la versión anterior queda `superseded` en el mismo lote y apunta a esta.
- Confirmar selección: dirección, o el usuario activo `selection_delegate`. Exige `status=='active'` y `started==false`. Cambian solo `selection, selection_state, selection_source, selected_by, required_slots, updated_at, audit_ref`; `selection_state=='confirmed'`, `selected_by==auth.uid`; `selection_source` es `supervisor` o `rater` según quién confirma; `audited('selection_confirmed')`.
- Registrar lateralidad: dirección; `status=='active'` y `started==false`; cambian solo `laterality, updated_at, audit_ref`; `laterality.recorded_by==auth.uid`; `audited('laterality_recorded')`.
- `laterality` válida: claves exactas del tipo; valores `right|left|not_established|unknown`; fuentes `original_record|documented_observation|unknown`; en cada aspecto, valor `unknown` si y solo si la fuente es `unknown`; `note` ≤ 500; `recorded_by` texto o null.
- Cambiar `selection_delegate` (y `updated_at`): dirección, con `started==false`.
- Iniciar: evaluador asignado; cambia solo `started` de `false` a `true` (con `updated_at`), y en el mismo lote existe su evaluación de la revisión vigente.
- Sustituir: dirección; `active → superseded`; cambian `status, superseded_by, updated_at, audit_ref`; el caso nuevo existe tras el lote; `audited('case_superseded')`.
- El resto de campos es inmutable.

### rosters
- Leer: dirección y revisor. Nunca un evaluador.
- Crear: dirección; en el mismo lote se crea su caso (no existía antes); id == `case_id`; `campaign_id` igual al del caso; `raters` mapa de hasta 20 evaluadores; `changed` texto.
- Actualizar: dirección; cambian solo `raters, changed, updated_at`; en `raters` cambia únicamente la clave `changed`; tras el lote, si la asignación `{case}__{changed}` está `withdrawn` la clave no existe, y en otro estado su valor es `assignment.revision`.

### assignments
- Leer: dirección, revisor, o el propio evaluador (`rater_uid == auth.uid`, también en consultas con ese filtro).
- Crear: dirección; id == `{case_id}__{rater_uid}`; caso activo (tras el lote); huellas, estudio y video iguales a los del caso; el destinatario es un `rater` activo y `rater_code` es su código; `status=='assigned'`, `revision==1`, `decided==0`. Tras el lote, `rosters/{case}.raters[uid] == 1`.
- Evaluador (`assigned|reopened → in_progress`): en el mismo lote existe su evaluación `r{revision}` en `draft`.
- Evaluador (`in_progress`): cambia solo `decided, incident, updated_at`. En `assigned|reopened` puede cambiar solo `incident, updated_at`. `decided` es entero entre 0 y `required`; `incident` ≤ 1000 caracteres.
- Evaluador (`in_progress → submitted`): tras el lote su evaluación vigente está `submitted`.
- Dirección reabre (`submitted|withdrawn → reopened`): `revision + 1`, `reopen_reason` no vacío (≤ 500), caso activo, `audited('assignment_reopened')`. Tras el lote, `raters[uid] == revision`.
- Dirección retira (`assigned|in_progress|reopened|submitted → withdrawn`): `audited('assignment_withdrawn')`. Tras el lote, `raters` no contiene al evaluador.
- Dirección ajusta `required` (con `updated_at`) solo mientras `decided == 0` y `status=='assigned'`, e igual a `required_slots.size()` del caso tras el lote.
  Quien confirma como `selection_delegate` puede hacer ese mismo ajuste en su propia asignación.

### evaluations
- Leer: el propio evaluador activo, siempre; dirección y revisor solo si `status=='submitted'`. El revisor además no puede tener asignación en ese caso (consulta filtrada por `case_id` y `status`).
- Crear: evaluador activo; id == `{case_id}__{uid}__r{revision}`; asignación en `assigned|reopened` antes del lote e `in_progress` después, con la misma `revision`; caso activo y selección confirmada; huellas, revisión temporal, catálogo, estudio y video iguales a los del caso; `rater_code` igual al de la asignación; `seq==0`, `active_sec==0`, `application_version` texto ≤ 40, `status=='draft'`. `decisions` vacío si `revision==1`; en otra revisión, vacío o igual al de la revisión anterior (si existe).
- Actualizar borrador: propio; `draft → draft`; asignación `in_progress` con la misma `revision`; caso activo; `seq + 1`; `updated_at == request.time`; cambian solo `decisions, evidence, notes, active_sec, seq, updated_at`. `active_sec` es número y no disminuye. Claves de `decisions` y `evidence` ⊆ `required_slots`. Valores de `decisions` ∈ `1, 0, NO:out_of_frame, NO:occluded, NO:video_quality, NO:segment_truncated, NO:other`.
- Enviar: `draft → submitted`; cambian solo `status, submitted_at, updated_at, seq, active_sec, audit_ref`; `active_sec` no disminuye; `decisions` contiene todas las `required_slots`; asignación `submitted` tras el lote; `submitted_at == request.time`; `audited('evaluation_submitted')`.
- Una evaluación `submitted` no se actualiza nunca.

### adjudications
- Leer: dirección y revisor.
- **Fuentes vigentes**: `based_on` tiene 2 o 3 ids distintos en orden ascendente estricto; cada evaluación es del caso y está `submitted`; `rosters/{case}.raters` tiene exactamente ese número de evaluadores, y `raters[rater_uid] == revision` de cada una. Así no puede faltar ni sobrar nadie.
- Crear: rol `adjudicator`, sin asignación en el caso; id == `{case_id}__adj_` + `hashing.sha256(based_on.join('|')).toHexString()` en minúsculas; fuentes vigentes; caso activo; `status=='draft'`, `seq==0`, `material==null`, `application_version` texto ≤ 40; `final_decisions` solo con claves de `required_slots` y valores permitidos.
- Actualizar borrador: el mismo revisor; fuentes vigentes; caso activo; `seq + 1`; cambian solo `final_decisions, justifications, seq, updated_at`; claves ⊆ `required_slots` y valores permitidos.
- Finalizar: `draft → final`; cambian solo `status, finalized_at, updated_at, seq, material, audit_ref`; `final_decisions` contiene todas las `required_slots`; fuentes vigentes; `audited('adjudication_final')`. `material` tiene las claves exactas `state, video_sha256, csv_sha256`, con las huellas del caso, y `state` es `verified`, o `not_required` solo si `final_decisions` es idéntico a `decisions` de todas las fuentes. Después es inmutable.

### audit_events
- Crear: usuario activo; `actor_uid == auth.uid`, `actor_role` igual a su rol, `at == request.time`; claves exactas del tipo; `detail` ≤ 1000. `target` tiene la forma `coleccion/id`, con colección `users|cases|assignments|evaluations|adjudications`, y tras el lote ese documento tiene `audit_ref` igual al id de este evento: no se admiten eventos sin operación. Leer: dirección. Sin actualización.

Todas las creaciones limitan las claves con `hasOnly` a las del tipo TypeScript y las exigen con `hasAll`.
