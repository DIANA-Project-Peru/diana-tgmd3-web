# 04 · Modelo de datos Firestore

Los tipos exactos están en `src/domain/model.ts`. Colecciones de primer nivel, sin subcolecciones ni consultas de grupo.
Ningún documento se borra: `allow delete: if false` en todas las colecciones.

| Colección | Id | Contenido |
|---|---|---|
| `users` | uid de Auth | Perfil, rol único y estado |
| `campaigns` | código (`CAMP01`) | Campaña o proyecto |
| `cases` | `{campaign}__{video}__v{n}` | Material congelado: huellas, segmentos, pareja de intentos |
| `assignments` | `{case}__{uid}` | Un evaluador en un caso, y su progreso (sin puntuaciones) |
| `evaluations` | `{case}__{uid}__r{revision}` | Decisiones de un evaluador |
| `adjudications` | `{case}__adj{k}` | Decisión final, separada de las originales |
| `audit_events` | aleatorio | Registro de solo inserción |

## Principios

1. **La pareja de intentos vive en el caso**, no en la evaluación. Todos los evaluadores del caso puntúan los mismos segmentos.
2. **`started` congela la selección.** Pasa a `true` en el mismo lote que crea la primera evaluación. Para cambiarla después se crea otra versión del caso y la anterior queda `superseded`, con sus evaluaciones intactas.
3. **Cegamiento por reglas.** Un evaluador solo lee sus asignaciones, sus evaluaciones y los casos en que está asignado. El caso no revela quién más lo evalúa.
4. **Una evaluación enviada es inmutable.** Reabrir aumenta `assignments.revision`; el evaluador trabaja en un documento nuevo `r{n+1}` y `r{n}` no cambia.
5. **Concurrencia optimista.** Cada escritura exige `seq == anterior + 1`.
6. **Auditoría obligatoria.** Las operaciones críticas escriben `audit_ref` con el id de un `audit_events` creado en el mismo lote; las reglas lo verifican con `getAfter`.

## Reglas de acceso y transición

Usuario activo = existe `users/{uid}` con `status == 'active'`. Dirección = rol `admin` o `supervisor`.

**audited(type, target)**: `getAfter(audit_events/{request.resource.data.audit_ref})` existe y cumple `at == request.time`, `actor_uid == auth.uid`, `type` y `target` esperados (`target` = `coleccion/id`).

### users
- Leer: el propio usuario (aunque esté deshabilitado, para informarle) o dirección activa.
- Crear: solo admin activo; `uid == id`; rol y estado válidos; `code` cumple `^[A-Za-z0-9_-]{2,20}$`; `audited('user_created')`.
- Actualizar: solo admin activo; cambian únicamente `display_name, code, role, status, updated_at, audit_ref`; `audited('user_updated')`. Nadie cambia su propio `role` o `status`.

### campaigns
- Leer: usuario activo. Crear: dirección; id según `ID_PATTERN` y sin `__`; `created_by == auth.uid`; `status == 'active'`.
- Actualizar: dirección; solo `name, project, selection_mode, status, updated_at`.

### cases
- Leer: dirección, adjudicador, o evaluador con `assignments/{case}__{uid}` existente.
- Crear: dirección; campaña activa; id == `{campaign_id}__{video_id}__v{version}`; `video_id` según `ID_PATTERN` y sin `__`; huellas de 64 hex; `status=='active'`, `started==false`, `superseded_by==null`; `required_slots.size() <= 100`; `catalog_version` igual al de la campaña. Si `version > 1`, la versión anterior queda `superseded` en el mismo lote y apunta a esta.
- Confirmar selección: dirección, o el usuario activo `selection_delegate`. Exige `status=='active'` y `started==false`. Cambian solo `selection, selection_state, selection_source, selected_by, required_slots, updated_at, audit_ref`; `selection_state=='confirmed'`, `selected_by==auth.uid`; `selection_source` es `supervisor` o `rater` según quién confirma; `audited('selection_confirmed')`.
- Cambiar `selection_delegate` (y `updated_at`): dirección, con `started==false`.
- Iniciar: evaluador asignado; cambia solo `started` de `false` a `true` (con `updated_at`), y en el mismo lote existe su evaluación de la revisión vigente.
- Sustituir: dirección; `active → superseded`; cambian `status, superseded_by, updated_at, audit_ref`; el caso nuevo existe tras el lote; `audited('case_superseded')`.
- El resto de campos es inmutable.

### assignments
- Leer: dirección, adjudicador, o el propio evaluador (`rater_uid == auth.uid`, también en consultas con ese filtro).
- Crear: dirección; id == `{case_id}__{rater_uid}`; caso activo (tras el lote); huellas, campaña y video iguales a los del caso; el destinatario es un `rater` activo y `rater_code` es su código; `status=='assigned'`, `revision==1`, `decided==0`.
- Evaluador (`assigned|reopened → in_progress`): en el mismo lote existe su evaluación `r{revision}` en `draft`.
- Evaluador (`in_progress`): cambia solo `decided, incident, updated_at`. En `assigned|reopened` puede cambiar solo `incident, updated_at`. `decided` es entero entre 0 y `required`; `incident` ≤ 1000 caracteres.
- Evaluador (`in_progress → submitted`): tras el lote su evaluación vigente está `submitted`.
- Dirección reabre (`submitted|withdrawn → reopened`): `revision + 1`, `reopen_reason` no vacío (≤ 500), caso activo, `audited('assignment_reopened')`.
- Dirección retira (`assigned|in_progress|reopened|submitted → withdrawn`): `audited('assignment_withdrawn')`.
- Dirección ajusta `required` (con `updated_at`) solo mientras `decided == 0` y `status=='assigned'`, e igual a `required_slots.size()` del caso tras el lote.
  Quien confirma como `selection_delegate` puede hacer ese mismo ajuste en su propia asignación.

### evaluations
- Leer: el propio evaluador activo, siempre; dirección y adjudicador solo si `status=='submitted'`. El adjudicador además no puede tener asignación en ese caso (consulta filtrada por `case_id` y `status`).
- Crear: evaluador activo; id == `{case_id}__{uid}__r{revision}`; asignación en `assigned|reopened` antes del lote e `in_progress` después, con la misma `revision`; caso activo y selección confirmada; huellas, revisión temporal, catálogo, campaña y video iguales a los del caso; `rater_code` igual al de la asignación; `seq==0`, `status=='draft'`. `decisions` vacío si `revision==1`; en otra revisión, vacío o igual al de la revisión anterior (si existe).
- Actualizar borrador: propio; `draft → draft`; asignación `in_progress` con la misma `revision`; caso activo; `seq + 1`; `updated_at == request.time`; cambian solo `decisions, evidence, notes, seq, updated_at`. Claves de `decisions` y `evidence` ⊆ `required_slots`. Valores de `decisions` ∈ `1, 0, NO:out_of_frame, NO:occluded, NO:video_quality, NO:segment_truncated, NO:other`.
- Enviar: `draft → submitted`; cambian solo `status, submitted_at, updated_at, seq, audit_ref`; `decisions` contiene todas las `required_slots`; asignación `submitted` tras el lote; `submitted_at == request.time`; `audited('evaluation_submitted')`.
- Una evaluación `submitted` no se actualiza nunca.

### adjudications
- Leer: dirección y adjudicador.
- Crear: rol `adjudicator`, sin asignación en el caso; id empieza por `{case_id}__adj`; `based_on` con 2 o 3 evaluaciones distintas, todas del caso, `submitted` y de la revisión vigente de su asignación (que está `submitted`); caso activo; `status=='draft'`, `seq==0`.
- Actualizar borrador: el mismo adjudicador; `seq + 1`; cambian solo `final_decisions, justifications, seq, updated_at`; claves ⊆ `required_slots` y valores permitidos.
- Finalizar: `draft → final`; cambian solo `status, finalized_at, updated_at, seq, audit_ref`; `final_decisions` contiene todas las `required_slots`; las evaluaciones de `based_on` siguen vigentes; `audited('adjudication_final')`. Después es inmutable.

### audit_events
- Crear: usuario activo; `actor_uid == auth.uid`, `actor_role` igual a su rol, `at == request.time`; claves exactas del tipo; `detail` ≤ 1000. Leer: dirección. Sin actualización.

Todas las creaciones limitan las claves con `hasOnly` a las del tipo TypeScript y las exigen con `hasAll`.
