# DIANA TGMD-3 Web

Aplicación web para que evaluadores humanos puntúen los criterios TGMD-3 sobre videos ya segmentados.
Los videos y los CSV se leen en el equipo del evaluador y **nunca se envían**; Firebase guarda solo cuentas, asignaciones y decisiones seudónimas.

React · TypeScript · Vite · Firebase Authentication · Cloud Firestore · Netlify

## Empezar en local (sin cuentas ni servicios reales)

Requisitos: Node 20.19 o superior y Java 21 para el emulador (`JAVA_HOME`, el `PATH` o `.tools/jre`).

```bash
npm ci
npm run emulators        # terminal 1
npm run seed:emulator    # terminal 2: borra el emulador y crea cuentas de prueba
npm run dev:emulator     # terminal 2: http://127.0.0.1:5173
```

Cuentas de prueba, contraseña `demo-1234`: `admin1`, `sup1`, `rater1`, `rater2` y `adj1`, todas `@demo.test`.

Recorrido: `sup1` crea una campaña, abre la carpeta, registra y asigna → `rater1` abre la misma carpeta y evalúa.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Desarrollo con `.env.local` (proyecto Firebase real o de pruebas) |
| `npm run dev:emulator` | Desarrollo contra los emuladores |
| `npm run build` / `preview` | Compilación de producción en `dist/` |
| `npm run typecheck` / `lint` | Tipos y estilo |
| `npm test` | Pruebas unitarias |
| `npm run test:rules` | Reglas de Firestore en el emulador |
| `npm run test:e2e` | Flujo completo en Chromium con la CSP de producción (requiere `ffmpeg` con `libaom-av1`) |
| `npm run check:privacy` | Busca material sensible en lo versionable y en las compilaciones |

Con `DIANA_DATA_DIR=/ruta/a/Videos`, `npm test` y `npm run test:e2e` comprueban además la colección real de ese equipo. No guardan imágenes.

## Código

```text
src/domain/tgmd3/         catálogo, guías y puntuación (sin React ni Firebase)
src/domain/segmentation/  contrato e importación de CSV
src/domain/cases/         elección de intentos y puntaje del caso
src/domain/comparison/    discrepancias, acuerdo y kappa
src/domain/export/        CSV y JSON científicos
src/media/                carpeta local, inventario y huella SHA-256
src/firebase/, services/  configuración y acceso a datos
src/state/                sesión, archivos abiertos y guardado automático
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
