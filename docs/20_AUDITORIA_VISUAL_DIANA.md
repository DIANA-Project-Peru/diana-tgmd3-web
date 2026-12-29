# 20 · Auditoría visual comparativa

28 de diciembre de 2026. Se abrieron las capturas y los recursos gráficos de cada proyecto, además de su código. Ningún proyecto de referencia fue modificado.

## Qué se tomó de cada referencia

| Referencia | Recuperado | Descartado |
|---|---|---|
| **DIANA Explorer R1** (principal) | Encabezado blanco con pestaña subrayada, banda morada de sesión, lista de acciones, botones de intento, tarjetas, filtros en píldora, tablas en tarjeta, barras de progreso | Marca «D» en un cuadro (se usa el isotipo institucional), gráficos de similitud y normas |
| **DIANA Annotation Tool** | Logotipo, isotipo, Poppins e Inter, tarjeta de acceso, menú de usuario, línea de tiempo con pulgar vertical, iconos del reproductor | Autorregistro, marcado de inicio y fin, pose automática, Google Fonts |
| **Movement Explorer Web** | Confirma la misma paleta y la misma lista de acciones | — |
| **TGMD-3 Web 0.2.0** | Toda la lógica, los datos, los permisos y los atajos | Azul marino, tipografía del sistema, controles en una fila de texto |

## Problemas de la 0.2.0

| Problema | Consecuencia | Solución |
|---|---|---|
| Barra azul oscura, botones cuadrados, fuente del sistema | No se reconocía como DIANA | Tokens, fuentes y componentes comunes |
| Sin logotipo; icono genérico | Acceso anónimo | Logotipo en el acceso; isotipo en encabezado, estados vacíos e icono de pestaña |
| Doce controles de texto en dos filas | Había que leer para encontrar «Reproducir» | Transporte con iconos; vista y sonido en una fila secundaria |
| Habilidades bajo el video, en cuadrícula | El ojo saltaba en zigzag | Lista lateral en orden del protocolo |
| Guía debajo de los criterios | Leerla sacaba el video de la pantalla | La guía ocupa el lugar de la lista; el video y los criterios siguen a la vista |
| **Un clic en el intento 2 puntuaba mientras se veía el 1** | Decisión sobre una ejecución que no estaba en pantalla | El primer clic muestra el intento; el segundo puntúa |
| «Cumple» en azul y «no cumple» en marrón; «completa» en verde | El color podía sugerir calidad | 1 y 0 usan el mismo morado; «completa» es una marca morada |
| La campaña no mostraba su avance en la lista | Había que entrar en cada una | Participantes, evaluadores, enviadas y última actividad |
| Usuarios sin búsqueda ni filtros | Incómodo con muchas cuentas | Búsqueda, rol y acceso |

## Hallazgos sobre los recursos

- `icon-diana.svg` pesa 190 KB, incluye dos imágenes incrustadas, un fondo blanco y metadatos de la herramienta que lo creó. Se exportó a PNG recortado y transparente (48 KB y 7 KB), sin alterar el dibujo.
- `logo.png` tenía cerca de la mitad del lienzo vacía. Se recortó sin cambiar proporciones.
- Los iconos PNG mezclan estilos y colores (bandera y papelera rojas, línea de tiempo multicolor). Se redibujaron como vectores con un solo trazo.
- El logotipo dice «Annotation Tool». Se mantiene porque es el institucional; si el proyecto adopta uno para este producto, basta con reemplazar el archivo y su huella.
