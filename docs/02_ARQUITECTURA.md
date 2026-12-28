# 02 · Arquitectura

```text
Navegador del evaluador
  carpeta local ──► inventario ──► CSV validado ──► caso esperado (huella CSV)
                 └► MP4 ──► Web Worker SHA-256 ──► caso esperado (huella video)
                        └► blob: ──► reproductor
  decisiones ──► DraftStore ──► transacción ──► Firestore
```

Netlify entrega archivos estáticos. No hay servidor propio ni Cloud Functions.

## Decisiones

| Decisión | Motivo |
|---|---|
| **Firestore Lite** | La aplicación solo necesita lecturas y transacciones puntuales. Evita listeners permanentes y la caché persistente del SDK, que dejaría anotaciones en el equipo, y reduce la red a REST, fácil de auditar |
| **Sin Admin SDK ni funciones** | El alta de usuarios usa una segunda instancia de Auth en memoria y las reglas protegen el perfil |
| **Rol único por cuenta** | Separa a quien evalúa de quien ve resultados o adjudica |
| **Pareja de intentos en el caso** | Garantiza que todos puntúan los mismos segmentos |
| **Versiones en vez de ediciones** | Cambiar CSV, video o pareja tras empezar crea `v{n+1}`; reabrir crea `r{n+1}` |
| **Verificar un video al abrirlo** | Con 22 GB, calcular todas las huellas al abrir la carpeta llevaría minutos |
| **Sin biblioteca de componentes ni gestor de estado** | HTML nativo (`dialog`, `table`, `fieldset`) cubre lo necesario; solo se añade el enrutador |

## Elección de intentos

1. Exactamente dos segmentos `eligible`: automática, en orden temporal.
2. Cualquier otro caso: decide una persona, que clasifica lo descartado y justifica lo que falta.
3. Según la campaña, decide **un supervisor** (recomendado) o **el primer evaluador asignado**. En ambas la pareja queda fijada antes de puntuar y es común.

La aplicación no sugiere qué repetición elegir y pide no hacerlo por la calidad de la ejecución.

## Guardado automático

`src/state/draftStore.ts`, sin dependencias de React ni Firebase.

1. Cada cambio queda pendiente y se copia a `localStorage`, con clave por usuario y evaluación.
2. A los 0,7 s se envían juntos en una transacción que lee el borrador, comprueba y escribe `seq + 1`.
3. «Guardado» aparece solo cuando el servidor confirma; entonces se borra la copia local.
4. Sin red: reintentos con espera creciente (máximo 30 s) y al recuperar la conexión.
5. Si el navegador no deja guardar la copia local, el estado es «Recuperación local no disponible»: no se anuncia una protección que no existe. Se avisa al salir y se puede descargar un respaldo.
6. Si otra sesión cambió la misma casilla: conflicto, y la persona elige. Las casillas distintas se combinan.
7. Un rechazo del servidor no se repite solo.

Dos pestañas del mismo navegador se coordinan con Web Locks: la segunda es de solo lectura hasta que la primera se cierra.

Se mantiene `localStorage` y no IndexedDB: son unos pocos KB y la escritura es síncrona, así que está hecha antes de que la pestaña pueda cerrarse.

## Vigencia y resultados

`src/domain/results/currency.ts` es la única definición de «vigente», compartida por la interfaz y las exportaciones. Una adjudicación lo es solo si sus fuentes son exactamente todas las evaluaciones vigentes del caso.

`loadSnapshot` lee casos, asignaciones, evaluaciones y adjudicaciones, y vuelve a leer los dos primeros al terminar. Si algo cambió, repite hasta tres veces; si no se estabiliza, falla. Firestore Lite no ofrece una lectura de todas las colecciones en un mismo instante.

## Reproductor

- Un único elemento `video` por caso; cambiar de habilidad solo mueve la posición.
- El límite del segmento se vigila con `requestAnimationFrame` y `timeupdate`.
- `requestVideoFrameCallback` informa qué fotograma se ve. El paso apunta al centro del fotograma siguiente.
- **El paso por fotograma es aproximado.** `HTMLVideoElement` no garantiza precisión exacta y el cálculo supone fps constante.
- Al salir se pausa, se retira la fuente y se revoca la URL `blob:`.

## Costo por evaluación

Cada guardado cuesta 1 lectura y 1 escritura, más hasta 3 lecturas que hacen las reglas. En el peor caso, con una decisión por guardado, una evaluación completa ronda **110 escrituras y 450 lecturas**. Es una estimación: el emulador no factura. Con la cuota gratuita de Firestore (20.000 escrituras y 50.000 lecturas al día) caben unas 100 evaluaciones completas diarias. Confirme las cuotas vigentes antes del piloto.
