# 13 · Auditoría de lateralidad

Fuente: imágenes del *Examiner Record Form* (ERF, © 2019 PRO-ED), páginas 1 a 4, disponibles en el proyecto v3. Aquí no se reproduce su texto. La clasificación es una propuesta técnica (`tgmd3-lat-prop.1`) **pendiente de validación especializada**; el código está en `src/domain/tgmd3/laterality.ts`.

## ¿16 o 12?

Ambas cifras son correctas y cuentan cosas distintas.

| Recuento | Qué cuenta |
|---|---|
| **12** (Codex) | Criterios que nombran la mano, el pie o el lado **preferido o no preferido**. No se pueden puntuar con seguridad sin saber cuál es |
| **16** (auditoría v3) | Los 12, más 4 de lanzamiento que hablan del lado **opuesto a la mano que lanza**. Esa mano se ve en el video |

La primera iteración repitió el 16 sin hacer esta distinción. El dato que importa para la recogida es **12**.

| Dependencia | Criterios |
|---|---:|
| Mano preferida | 4 |
| Pie preferido | 4 |
| Dirección preferida | 4 |
| Lado ejecutor observable | 8 |
| Lado contrario al movimiento, observable | 6 |
| Ninguna | 24 |
| **Total** | **50** |

Los 12 suman 24 de las 100 decisiones de una evaluación.

## Qué dice el formulario

- La sección 1 registra **mano preferida** y **pie preferido**, cada uno con tres casillas: derecha, izquierda y **no establecida**.
- En el salto en un pie, el pie preferido debe establecerse **antes** de la prueba.
- En el desplazamiento lateral, el niño decide hacia dónde ir primero. El formulario **no** dice que esa sea la dirección preferida ni tiene campo para anotarla.

Por eso el sistema distingue «no establecida» (se comprobó y no hay preferencia) de «sin registro» (nadie lo anotó).

## Qué hay en los datos de DIANA

Se revisaron las cabeceras de 4.240 CSV y las primeras filas de 13 libros Excel del equipo de trabajo, además de la documentación de los proyectos.

- **No se encontró ningún registro de lateralidad por participante.** La tabla demográfica disponible no tiene esas columnas.
- El único archivo con `preferred_direction` y `preferred_foot` contiene siempre `unknown`: son columnas vacías de un experimento de análisis.
- La guía de nueva recolección no menciona la lateralidad.

La búsqueda cubre este servidor. **Pueden existir fichas en papel o en otro equipo**: es lo primero que hay que preguntar a quienes hicieron la captura.

## Qué hace ahora la aplicación

1. Dirección registra mano, pie y dirección por caso, cada uno con su fuente. Un valor sin fuente se rechaza, también en las reglas.
2. Nada viene marcado por defecto: el valor inicial es «sin registro».
3. El evaluador ve la referencia solo en las seis habilidades que la necesitan, y es la misma para todos.
4. Queda fija al empezar la primera evaluación. Corregirla exige una versión nueva del caso, con las evaluaciones anteriores conservadas.
5. Cada cambio queda en el registro de auditoría.
6. La incertidumbre se exporta: `laterality_dependency`, `laterality_reference`, `laterality_source` y `laterality_status` (`not_required`, `available`, `unresolved`).
7. **La puntuación no cambia.** Un criterio sin referencia no se convierte en 0 ni en «no observable». Quien analice puede separar esas decisiones con `laterality_status`.

## Decisiones abiertas

| Código | Pregunta |
|---|---|
| D1 | Sin registro, ¿cómo se puntúa? |
| D2 | Con preferencia «no establecida», ¿qué lado se toma como referencia? |
| D3 | En el desplazamiento lateral, ¿el lado preferido es el que el niño elige primero? |
| D4 | «Pie no preferido» y «hombro o cadera no preferidos»: ¿se refieren al pie registrado o al lado contrario a la mano que golpea? Importa en niños con mano y pie de lados distintos |
| D5 | Si el niño lanza con la mano no preferida, ¿se evalúan igual los criterios del lado opuesto? |

Opciones y consecuencias en el [documento 19](19_DECISIONES_CIENTIFICAS_PENDIENTES.md).

## Tabla por criterio

«Evidencia» es la página del ERF. En ningún criterio existe hoy un dato de lateralidad del participante.

| Identificador | Habilidad | Dependencia lateral | Información necesaria | Evidencia | Comportamiento actual | Comportamiento recomendado | Validación humana pendiente |
|---|---|---|---|---|---|---|---|
| `run__c1` | Carrera | Lado contrario observable | Ninguna previa: se ve en el video | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `run__c2` | Carrera | Ninguna | Ninguna | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `run__c3` | Carrera | Ninguna | Ninguna | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `run__c4` | Carrera | Lado ejecutor observable | Ninguna previa: se ve en el video | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `gallop__c1` | Galope | Ninguna | Ninguna | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `gallop__c2` | Galope | Lado ejecutor observable | Ninguna previa: se ve en el video | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `gallop__c3` | Galope | Ninguna | Ninguna | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `gallop__c4` | Galope | Ninguna | Ninguna | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `hop__c1` | Salto en un pie | Lado ejecutor observable | Ninguna previa: se ve en el video | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `hop__c2` | Salto en un pie | Lado ejecutor observable | Ninguna previa: se ve en el video | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `hop__c3` | Salto en un pie | Ninguna | Ninguna | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `hop__c4` | Salto en un pie | Pie preferido | Pie preferido registrado | ERF p. 2 | Muestra la referencia o «sin registro»; exporta el estado | Puntuar con referencia registrada; sin ella, aplicar la regla que se apruebe | D1, D2 |
| `skip__c1` | Skip (paso-salto alternado) | Lado ejecutor observable | Ninguna previa: se ve en el video | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `skip__c2` | Skip (paso-salto alternado) | Lado contrario observable | Ninguna previa: se ve en el video | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `skip__c3` | Skip (paso-salto alternado) | Ninguna | Ninguna | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `horizontal_jump__c1` | Salto horizontal | Ninguna | Ninguna | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `horizontal_jump__c2` | Salto horizontal | Ninguna | Ninguna | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `horizontal_jump__c3` | Salto horizontal | Ninguna | Ninguna | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `horizontal_jump__c4` | Salto horizontal | Ninguna | Ninguna | ERF p. 2 | Sin aviso | Mantener | Confirmar clasificación |
| `slide__c1` | Desplazamiento lateral (slide) | Dirección preferida | Dirección preferida, que el formulario no registra | ERF p. 2 | Muestra la referencia o «sin registro»; exporta el estado | Definir antes qué es el lado preferido (D3) | D1, D3 |
| `slide__c2` | Desplazamiento lateral (slide) | Dirección preferida | Dirección preferida, que el formulario no registra | ERF p. 2 | Muestra la referencia o «sin registro»; exporta el estado | Definir antes qué es el lado preferido (D3) | D1, D3 |
| `slide__c3` | Desplazamiento lateral (slide) | Dirección preferida | Dirección preferida, que el formulario no registra | ERF p. 2 | Muestra la referencia o «sin registro»; exporta el estado | Definir antes qué es el lado preferido (D3) | D1, D3 |
| `slide__c4` | Desplazamiento lateral (slide) | Dirección preferida | Dirección preferida, que el formulario no registra | ERF p. 2 | Muestra la referencia o «sin registro»; exporta el estado | Definir antes qué es el lado preferido (D3) | D1, D3 |
| `strike_two_hands__c1` | Golpe con dos manos a una pelota estática | Mano preferida | Mano preferida registrada | ERF p. 3 | Muestra la referencia o «sin registro»; exporta el estado | Puntuar con referencia registrada; sin ella, aplicar la regla que se apruebe | D1, D2 |
| `strike_two_hands__c2` | Golpe con dos manos a una pelota estática | Mano preferida | Mano preferida registrada | ERF p. 3 | Muestra la referencia o «sin registro»; exporta el estado | Puntuar con referencia registrada; sin ella, aplicar la regla que se apruebe | D1, D2, D4 |
| `strike_two_hands__c3` | Golpe con dos manos a una pelota estática | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `strike_two_hands__c4` | Golpe con dos manos a una pelota estática | Pie preferido | Pie preferido registrado | ERF p. 3 | Muestra la referencia o «sin registro»; exporta el estado | Puntuar con referencia registrada; sin ella, aplicar la regla que se apruebe | D1, D2, D4 |
| `strike_two_hands__c5` | Golpe con dos manos a una pelota estática | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `strike_one_hand__c1` | Golpe de derecha con una mano a una pelota autobotada | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `strike_one_hand__c2` | Golpe de derecha con una mano a una pelota autobotada | Pie preferido | Pie preferido registrado | ERF p. 3 | Muestra la referencia o «sin registro»; exporta el estado | Puntuar con referencia registrada; sin ella, aplicar la regla que se apruebe | D1, D2, D4 |
| `strike_one_hand__c3` | Golpe de derecha con una mano a una pelota autobotada | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `strike_one_hand__c4` | Golpe de derecha con una mano a una pelota autobotada | Mano preferida | Mano preferida registrada | ERF p. 3 | Muestra la referencia o «sin registro»; exporta el estado | Puntuar con referencia registrada; sin ella, aplicar la regla que se apruebe | D1, D2, D4 |
| `dribble_one_hand__c1` | Bote estacionario con una mano | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `dribble_one_hand__c2` | Bote estacionario con una mano | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `dribble_one_hand__c3` | Bote estacionario con una mano | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `catch_two_hands__c1` | Recepción con dos manos | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `catch_two_hands__c2` | Recepción con dos manos | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `catch_two_hands__c3` | Recepción con dos manos | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `kick__c1` | Patear una pelota estática | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `kick__c2` | Patear una pelota estática | Ninguna | Ninguna | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `kick__c3` | Patear una pelota estática | Lado ejecutor observable | Ninguna previa: se ve en el video | ERF p. 3 | Sin aviso | Mantener | Confirmar clasificación |
| `kick__c4` | Patear una pelota estática | Pie preferido | Pie preferido registrado | ERF p. 3 | Muestra la referencia o «sin registro»; exporta el estado | Puntuar con referencia registrada; sin ella, aplicar la regla que se apruebe | D1, D2 |
| `overhand_throw__c1` | Lanzamiento por encima del hombro | Lado ejecutor observable | Ninguna previa: se ve en el video | ERF p. 4 | Sin aviso | Mantener | Confirmar clasificación |
| `overhand_throw__c2` | Lanzamiento por encima del hombro | Lado contrario observable | Ninguna previa: se ve en el video | ERF p. 4 | Sin aviso | Mantener | D5 |
| `overhand_throw__c3` | Lanzamiento por encima del hombro | Lado contrario observable | Ninguna previa: se ve en el video | ERF p. 4 | Sin aviso | Mantener | D5 |
| `overhand_throw__c4` | Lanzamiento por encima del hombro | Lado contrario observable | Ninguna previa: se ve en el video | ERF p. 4 | Sin aviso | Mantener | D5 |
| `underhand_throw__c1` | Lanzamiento por debajo del hombro | Mano preferida | Mano preferida registrada | ERF p. 4 | Muestra la referencia o «sin registro»; exporta el estado | Puntuar con referencia registrada; sin ella, aplicar la regla que se apruebe | D1, D2 |
| `underhand_throw__c2` | Lanzamiento por debajo del hombro | Lado contrario observable | Ninguna previa: se ve en el video | ERF p. 4 | Sin aviso | Mantener | D5 |
| `underhand_throw__c3` | Lanzamiento por debajo del hombro | Ninguna | Ninguna | ERF p. 4 | Sin aviso | Mantener | Confirmar clasificación |
| `underhand_throw__c4` | Lanzamiento por debajo del hombro | Lado ejecutor observable | Ninguna previa: se ve en el video | ERF p. 4 | Sin aviso | Mantener | Confirmar clasificación |
