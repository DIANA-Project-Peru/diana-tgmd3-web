# DIANA TGMD-3 Web

Aplicación web para que evaluadores humanos puntúen los criterios TGMD-3 sobre videos ya segmentados.
Los videos y los CSV se leen en el equipo del evaluador y **nunca se envían**; Firebase guarda solo cuentas, asignaciones y decisiones seudónimas.

React · TypeScript · Vite · Firebase Authentication · Cloud Firestore · Netlify

## Empezar en local (sin cuentas ni servicios reales)

Requisitos: Node 20.19 o superior y Java 21 para el emulador (`JAVA_HOME`, el `PATH` o `.tools/jre`).

```bash
npm ci
```

```bash
npm run pilot:local
```

Abra <http://127.0.0.1:5173> en Chrome o Edge. **Ctrl+C** guarda y detiene; la próxima vez se recupera todo desde `.pilot-data/` (no se versiona).

- Copia automática cada 2 minutos, y una de seguridad antes de cada arranque; conserva las cinco últimas.
- Crea las cuentas solo si no existen. Nunca usa Firebase real: el proyecto es `demo-*` y todo escucha en 127.0.0.1.
- Si trabaja contra un servidor remoto, reenvíe los puertos **5173, 8180 y 9199**. La carpeta de videos se abre en el equipo donde está el navegador.
- Para empezar de cero, detenga el entorno y borre `.pilot-data/`.

Cuentas de prueba, contraseña `demo-1234`: `admin1`, `rater1`, `rater2`, `rater3` y `adj1`, todas `@demo.test`.

Recorrido: `admin1` entra al estudio, abre la carpeta, registra y asigna → `rater1` abre la misma carpeta y evalúa.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Desarrollo con `.env.local` (proyecto Firebase real o de pruebas) |
| `npm run pilot:local` | Emuladores persistentes, cuentas y servidor, en un paso |
| `npm run emulators` + `seed:emulator` + `dev:emulator` | Lo mismo por separado y sin persistencia |
| `npm run build` / `preview` | Compilación de producción en `dist/` |
| `npm run typecheck` / `lint` | Tipos y estilo |
| `npm test` | Pruebas unitarias |
| `npm run test:rules` | Reglas de Firestore en el emulador |
| `npm run test:e2e` | Flujo completo en Chromium con la CSP de producción (requiere `ffmpeg` con `libaom-av1`) |
| `npm run check:privacy` | Busca material sensible en lo versionable y en las compilaciones |

Con `DIANA_DATA_DIR=/ruta/a/Videos`, `npm test` y `npm run test:e2e` comprueban además la colección real de ese equipo. No guardan imágenes. `DIANA_PILOT_IDS=id1,id2,…` indica qué ocho participantes usar en la prueba del piloto.

Con `DIANA_SHOTS=<carpeta>`, `npm run test:e2e -- shots` genera las capturas con una figura sintética.

## Código

```text
src/domain/tgmd3/         catálogo, guías y puntuación (sin React ni Firebase)
src/domain/segmentation/  contrato e importación de CSV
src/domain/cases/         elección de intentos y puntaje del caso
src/domain/comparison/    discrepancias, acuerdo y kappa
src/domain/results/       qué registros son vigentes
src/domain/export/        CSV, JSON, ZIP y manifiesto
src/media/                carpeta local, inventario y huella SHA-256
src/firebase/, services/  configuración y acceso a datos
src/state/                sesión, archivos abiertos y guardado automático
src/design/               sistema de diseño DIANA
src/ui/, src/pages/       interfaz
firestore.rules           permisos reales (la interfaz solo los refleja)
```

## Documentación

1. [Auditoría inicial](docs/01_AUDITORIA_INICIAL.md)
2. [Arquitectura](docs/02_ARQUITECTURA.md)
3. [Contrato de segmentaciones](docs/03_CONTRATO_SEGMENTACIONES.md)
4. [Modelo de datos](docs/04_MODELO_DATOS_FIRESTORE.md)
5. [Seguridad y privacidad](docs/05_SEGURIDAD_Y_PRIVACIDAD.md)
6. [Motor de puntuación](docs/06_MOTOR_PUNTUACION_TGMD3.md)
7. [Manual del evaluador](docs/07_MANUAL_EVALUADOR.md)
8. [Manual de administración](docs/08_MANUAL_ADMINISTRADOR.md)
9. [Configuración de Firebase](docs/09_CONFIGURACION_FIREBASE.md)
10. [Despliegue en Netlify](docs/10_DESPLIEGUE_NETLIFY.md)
11. [Resultados de pruebas](docs/11_RESULTADOS_PRUEBAS.md)
12. [Limitaciones y pendientes](docs/12_LIMITACIONES_Y_PENDIENTES.md)
13. [Auditoría de lateralidad](docs/13_AUDITORIA_LATERALIDAD.md)
14. [Correcciones de la segunda iteración](docs/14_CORRECCIONES_SEGUNDA_ITERACION.md)
15. [Protocolo de selección de intentos](docs/15_PROTOCOLO_SELECCION_INTENTOS.md)
16. [Protocolo de la prueba piloto](docs/16_PROTOCOLO_PRUEBA_PILOTO.md)
17. [Resultados de regresión](docs/17_RESULTADOS_REGRESION.md)
18. [Lista previa al despliegue](docs/18_CHECKLIST_PRE_DESPLIEGUE.md)
19. [Decisiones científicas pendientes](docs/19_DECISIONES_CIENTIFICAS_PENDIENTES.md)
20. [Auditoría visual](docs/20_AUDITORIA_VISUAL_DIANA.md)
21. [Sistema de diseño](docs/21_SISTEMA_DISENO_DIANA.md)
22. [Comparación del reproductor](docs/22_COMPARACION_FUNCIONAL_REPRODUCTOR.md)
23. [Validación de la experiencia](docs/23_VALIDACION_UX.md)
24. [Resultados de la regresión visual](docs/24_RESULTADOS_REGRESION_VISUAL.md)

[Registro de cambios](CHANGELOG.md) · [Capturas](docs/capturas/)

### Estudios y permisos

Inicio abre el único estudio activo. Si hay varios activos, permite escoger. Si no existe ninguno, el primer ingreso del administrador a Inicio crea el estudio DIANA. Los evaluadores entran directamente en Mis evaluaciones y los revisores acceden a Revisiones.

Para actualizar una instalación, compruebe que existe una cuenta activa de administrador y publique las reglas de Firestore junto con la web. Netlify solo despliega la web. Desde Usuarios, asigne explícitamente un rol a las cuentas que indiquen «Reasignar rol». Los perfiles antiguos de supervisor quedan bloqueados hasta ese cambio. El rol interno del revisor sigue siendo `adjudicator`. En los registros históricos y nuevos, `supervisor` en `selection_mode` y `selection_source` identifica la selección administrativa de intentos, sin conceder permisos. Se conservan los identificadores, colecciones y nombres de archivos de exportación.
