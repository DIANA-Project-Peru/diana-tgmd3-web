# 21 · Sistema de diseño DIANA

Vive en `src/design/`. Para usarlo en otro aplicativo basta con copiar esa carpeta y `public/marca/`: son CSS y archivos estáticos, sin dependencias.

| Archivo | Contenido |
|---|---|
| `tokens.css` | Colores, tipografía, espacios, radios, sombras. **Único lugar donde se declaran colores de marca y estado** |
| `base.css` | Fuentes, títulos, enlaces, foco |
| `components.css` | Botones, campos, tablas, estados, diálogos, menú |
| `layout.css` | Encabezado, páginas, acceso |
| `workspace.css` | Espacio con video. Propio de este producto |

## Color

| Uso | Token | Valor |
|---|---|---|
| Marca, navegación, acción principal | `--diana-primary` | `#6B36B3` |
| Al pasar el puntero | `--diana-primary-hover` | `#5B2D99` |
| Énfasis en texto | `--diana-primary-dark` | `#54268F` |
| Selección activa | `--diana-lavender`, `--diana-lavender-border` | `#F1EBF9`, `#D9CAED` |
| Evidencias e información | `--diana-accent` | `#1853A6` |
| Detalle gráfico | `--diana-cyan` | `#35D4D7` |
| Fondo, superficie | `--diana-canvas`, `--diana-surface` | `#F5F7FB`, `#FFFFFF` |
| Texto, secundario | `--diana-ink`, `--diana-muted` | `#202B40`, `#53627A` |

| Estado | Token | Dónde |
|---|---|---|
| Éxito y sincronizado | `--diana-success` | Guardado, enviada, video verificado |
| Advertencia | `--diana-warning` | Sin conexión, por elegir, lateralidad sin resolver |
| Error | `--diana-danger` | Error al guardar, archivo distinto |
| Información | `--diana-info` | Archivos encontrados, lateralidad conocida |
| Pendiente | `--diana-pending` | Sin empezar |
| Decisión registrada | `--diana-decision` | 1 y 0, sin distinción |
| No observable | `--diana-unobserved` | Pizarra con trama |

**Regla para puntuar:** ningún color indica si una ejecución fue buena o mala. El verde y el rojo describen el sistema, nunca al participante.

## Tipografía

Poppins para la marca y los títulos (600 y 700); Inter para todo lo demás. Están en el proyecto con su licencia OFL; no se contacta a Google Fonts. Escala: título 28, sección 20, texto y criterios 14, secundario 13, etiquetas 12. Desde 2200 px de ancho sube a 30, 22, 16, 14,5 y 13. Tres rótulos auxiliares del reproductor y de la lista usan 11 px.

## Marca

- **Logotipo completo**: acceso y avisos de cuenta. Ancho mínimo 180 px.
- **Isotipo con «DIANA» y el nombre del producto**: encabezado.
- **Isotipo solo**: icono de pestaña y estados vacíos.
- Sin deformar, recolorear ni poner sobre morado: el isotipo es morado y desaparecería.
- Añadir una imagen exige anotar su huella en `scripts/check-privacy.mjs`. La restricción general sobre imágenes sigue activa.

## Forma

Radios 8, 12 y 16; píldora para estados y filtros. Sombra apenas visible (`0 8px 30px #28314706`); la elevada se reserva al menú y al acceso. Espacios en múltiplos de 4.

## Componentes

| Componente | Uso |
|---|---|
| `Brand`, `UserMenu`, `HelpDialog` | Encabezado |
| `Icon` | 25 iconos de un solo trazo. Siempre decorativos: el nombre lo da el botón |
| `Badge`, `StatusBadge` | Punto y texto; nunca solo color |
| `DataTable` | Tabla en tarjeta con desplazamiento propio |
| `SearchField`, `EmptyState`, `FolderBar` | Listados |
| `SkillNavigator` | Lista de habilidades, compacta o ampliada |
| `SegmentPlayer`, `GuidePanel`, `LateralityBadge` | Trabajo con video |

Clases sin componente propio porque no ahorraban código: `primary`, `chips`, `sections`, `filters`, `panel`, `notice`, `facts`.

## Navegación

1. Encabezado: destinos del rol. Nada que no exista.
2. `sections`: partes de una campaña, con subrayado.
3. `chips`: filtros de una lista, con su recuento.
4. Banda morada: el participante en curso y sus acciones.

## Adaptación

| Ancho | Comportamiento |
|---|---|
| ≥ 1500 | Tres columnas, lista ampliada |
| 1181–1499 | Tres columnas, lista compacta |
| 961–1180 | Lista arriba; video y criterios en paralelo |
| ≤ 960 | Una columna; el video queda fijo arriba |

La preferencia de lista se recuerda en el navegador.

## Accesibilidad

- Sin infracciones de WCAG 2.1 A y AA en el análisis automático (axe) de las pantallas del [documento 23](23_VALIDACION_UX.md). No sustituye una revisión con lectores de pantalla.
- Foco visible de 3 px, blanco sobre la banda morada.
- Todo botón de icono tiene nombre y ayuda emergente con su atajo.
- Se respeta la reducción de movimiento.

## Recomendaciones para otros aplicativos DIANA

1. Partir de `tokens.css` y no declarar colores fuera de él.
2. Usar el isotipo institucional en todos; hoy Explorer R1 usa una «D».
3. Mantener la banda morada solo para el elemento en curso: pierde sentido si aparece en todas las páginas.
4. Alojar las fuentes; el anotador original aún las pide a Google.
