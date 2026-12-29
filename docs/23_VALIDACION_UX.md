# 23 · Validación de la experiencia

Con video sintético: una figura articulada que corre y golpea una pelota. **No participaron evaluadores**: falta confirmarlo con personas durante el piloto.

## Superficie del video

En píxeles, antes → después:

| Ventana | Evaluación | Con «Ampliar» | Adjudicación |
|---|---|---|---|
| 1366 × 768 | 759×427 → 708×398 | 856×482 | 759×427 → 691×389 |
| 1440 × 900 | 801×451 → 782×440 | 930×523 | 801×451 → 754×424 |
| 1920 × 1080 | 1074×604 → 1062×597 | 1344×756 | 1074×604 → 1044×587 |
| 2560 × 1440 | 1439×809 → 1638×921 | 1922×1081 | 1439×809 → 1610×906 |

**Compromiso conocido:** a 1366 × 768 el video es un 13 % menor en superficie que en la 0.2.0, a cambio de tener la lista a la vista. «Ampliar» (V) lo deja un 27 % por encima de la 0.2.0, con los criterios visibles. Con la guía abierta baja a 524×295; antes conservaba su tamaño, pero había que desplazarse para leerla.

## Comprobaciones automáticas

En 1366×768, 1440×900, 1920×1080, 2560×1440, 1024×768 y 820×1180:

- Sin desplazamiento horizontal en las 13 habilidades ni en las seis secciones de una campaña.
- En las cuatro de escritorio, los criterios de cada habilidad quedan completos sobre el pie del panel, sin mover la página.
- Ningún nombre de habilidad cortado.
- Ningún control de puntuación o transporte menor de 32 × 30.
- Los botones de puntuación no se mueven al cambiar de intento, de criterio ni al abrir la guía.

Accesibilidad (axe, WCAG 2.1 A y AA), a 1366×768 y sin infracciones: acceso, campañas vacías, las seis secciones, usuarios, menú, mis evaluaciones, evaluación, guía, revisión, elección de intentos, lateralidad y adjudicación.

## Corregido al observar las pantallas

1. Los criterios quedaban en una columna de 150 px, con hasta ocho líneas.
2. «Ampliar» apenas ganaba superficie: el límite era la altura. Ahora también retira el encabezado.
3. El texto del criterio activo se engrosaba y podía cambiar de línea, moviendo los botones bajo el puntero.
4. Los controles se partían en dos filas con la guía abierta.
5. En tableta, el encabezado del administrador se salía 10 px.
6. En monitores grandes el texto resultaba pequeño.

## Cambio de comportamiento

**Solo se puntúa el intento en pantalla.** Pulsar una casilla del otro intento lo muestra y avisa; hay que pulsar de nuevo. El teclado funciona igual que antes. Cuesta un clic por cambio de intento a quien puntúa con ratón y evita registrar una decisión sobre una ejecución que no se está viendo.

## Qué observar en el piloto

- Si el clic adicional se entiende sin explicación.
- Si en portátiles se trabaja con la lista o con «Ampliar».
- Si 14 px bastan para los criterios tras una hora.
