# 01 · Auditoría inicial

Fecha: 28 de diciembre de 2026. Los proyectos previos se leyeron sin modificarlos.

| Proyecto | Estado encontrado | Qué se aprovechó |
|---|---|---|
| Anotador de segmentación (`tdgm-annotator`) | React y Vite, sin cambios pendientes en Git. Sin `netlify.toml`. `App.tsx` de 1.074 líneas y CSS de 4.716. Incluye Express, SQLite y MediaPipe.. | Idea de perfiles aprobados. Nada de código |
| Anotador TGMD-3 v3 (`tgmd-mvp`) | 16 archivos modificados y 7 rutas sin versionar, conservados. Reglas de 1.130 líneas que mezclan segmentación, evaluación clínica antigua y v3. | Catálogo, guías, motor de puntuación y SHA-256 incremental, sin cambios de lógica. Principios de cegamiento, inmutabilidad y revisiones |
| Prototipo local (`TGMD3_Local`) | Funciona sin servidor; guarda en `localStorage` y el código de evaluador no autentica. | Comportamiento: pares MP4–CSV, verificación, bucle, elección de repeticiones |
| Segmentación ArUco (`tgmd_trials`) | Genera las revisiones y excepciones. | Semántica de `tgmd_scoring` |

El motor de `TGMD3_Local` es idéntico byte a byte al de la v3.

## Problemas encontrados y cómo se resolvieron

| Hallazgo | Consecuencia | Solución |
|---|---|---|
| La v3 exige una sesión de segmentación bloqueada en Firestore para crear un caso | No se puede evaluar un CSV externo | El caso se crea desde el CSV; no existe ninguna referencia a sesiones |
| La v3 guarda los cambios sin conexión solo en memoria | Cerrar la pestaña sin red los pierde | Cola con copia local por usuario, borrada al confirmarse |
| La v3 escribe por campo sin control de versión | Dos sesiones se sobrescriben en silencio | `seq` obligatorio en reglas y resolución explícita de conflictos |
| El caso v3 lista a sus evaluadores | Un evaluador ve quién más puntúa | Asignaciones en documentos separados |
| La v3 admite como máximo dos evaluadores | Limita los estudios de confiabilidad | Sin límite de asignación; adjudicación con dos o tres |
| En el prototipo cada evaluador elige su pareja de intentos | Dos personas pueden puntuar ejecuciones distintas | La pareja se confirma una vez y se congela en el caso |
| El prototipo muestra puntajes al completar, antes de cerrar | Puede influir en las decisiones | Los puntajes aparecen después de enviar |
| El prototipo rechaza habilidades con menos de dos intentos | Un video incompleto no se puede evaluar | Intento ausente y habilidad no administrada, sin imputar ceros |

## Datos reales comprobados

58 pares; 1.538 segmentos; 35 videos con dos intentos en todas las habilidades; 23 con repeticiones adicionales, en 30 habilidades con tres cada una; 1.508 intentos tras elegir. Ningún solapamiento. Todos AV1, 1920 × 1080, 59,94 fps. Las 58 huellas de los MP4 coinciden con las de sus CSV.
Los segmentos duran entre 1,6 y 28,2 s.

## Semántica del exportador ArUco

| Estado de la habilidad | Filas en el CSV | `tgmd_scoring` | `tgmd_scoring_reason` |
|---|---|---|---|
| Normal | 2 | `eligible` | vacío |
| `extra_attempts` | 3 o más | `evaluator_choice` | `extra_attempts` |
| `single_attempt` | 1 | `not_eligible` | `single_attempt` |
| `not_performed` | **ninguna** | — | — |

Como `not_performed` no deja filas, una habilidad sin segmentos es ambigua: pudo no administrarse o faltar en la segmentación. La aplicación pide que una persona lo indique.
