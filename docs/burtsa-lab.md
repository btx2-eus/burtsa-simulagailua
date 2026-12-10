# BURTSA LAB: rediseño visual y de experiencia

Rama: `burtsa-lab`. Versión publicada anterior: `main` en el commit `6301e7b` (también es lo que sirve hoy
GitHub Pages). Nada de esta rama está en producción hasta que se fusione y se despliegue.

Capturas: [docs/burtsa-lab/](burtsa-lab/).

## Qué cambia

### Fase 1. Sistema visual, portada y navegación
- **Identidad BURTSA LAB**: logotipo tipográfico con símbolo de gráfico (SVG propio, sin monedas ni símbolos de
  casino), subtítulo «Erabaki ekonomikoen laborategia» y eslogan «Diru birtuala. Ikaskuntza erreala.».
  El logo de La Salle Donostia sigue en la cabecera, pequeño y a la derecha.
- **Variables CSS** con la paleta de la especificación (azul noche, azul secundario, dorado, fondos, texto,
  bordes, verde, rojo y ámbar), escala de espaciado 4–48 px y radios de 8–12 px.
- **Inter** (licencia OFL, `src/fonts/`), recortada a caracteres latinos (60 KB) e incrustada en el HTML, con
  letras del sistema como alternativa. Cifras tabulares en indicadores, tablas y porcentajes. El periódico de los
  noventa mantiene titulares con serifa.
- **Navegación del alumnado**: Hasiera · Simulazioa · Hiztegia · Laguntza. El **Irakasleen gunea** va aparte,
  con su propia barra (panel, guía, «Nola egin dugu») y un aviso de que los datos solo están en ese equipo.
  Pie con navegación secundaria.
- **Portada**: bloque azul noche con gráfico sutil, «Zer egingo zenuke zure diruarekin?», botón «Hasi simulazioa»
  y, si hay partida guardada, «Jarraitu aurreko simulazioarekin».
- **Tarjetas de escenario** con ilustración SVG propia por época (sin fotografías: no hay licencias que revisar ni
  imágenes que adelanten hechos), fechas, título, descripción, número de turnos y moneda.
- **Configuración en dos pasos**: primero se elige la época y después aparece un formulario corto (alias y nivel).
  Modo, turno guiado, cuenta atrás, dividendos, etc. van en «Aukera aurreratuak».
- **Protección de partidas guardadas**: empezar una partida nueva cuando ya hay una guardada, o borrarla, pide
  confirmación en línea (sin ventanas modales). «Partida berria» en el informe ya no borra la partida terminada.

### Fase 2. Pantalla de simulación
- **Cabecera financiera fija**: escenario, fecha, turno, barra de progreso, valor de la cartera, dinero
  disponible, rentabilidad acumulada y poder adquisitivo, todo calculado del estado real. En pantallas bajas o
  estrechas deja de ser fija para no tapar contenido.
- **Indicador de los seis momentos** (Aukeratu garaia → Aztertu zure estrategia). En la pantalla de turno se
  marcan juntos «Aztertu albisteak» y «Hartu erabakiak», porque ocurren en la misma pantalla.
- **Reparto 55/45** (noticias/decisiones) con CSS Grid; en pantallas estrechas, una columna.
- **Noticias**: «Gaurko albisteak», noticia principal grande, secundarias compactas y una franja de información
  económica (interés del depósito, variación del índice y, en nivel fácil, inflación). **Se ha quitado la etiqueta
  de categoría** de cada noticia: «Zarata» y «Zurrumurrua» revelaban de antemano qué noticia era ruido. Las
  categorías siguen en las notas del profesorado.
- **Variantes por época**: 1990 con aspecto de prensa impresa (papel cálido, serifa, doble filete); 2010 y 2020
  con aspecto de prensa digital (blanco, sans serif).
- **Tarjetas de activo**: nombre, descripción del sector o la cesta, precio (base 100), variación desde el turno
  anterior, valor y peso de la posición y un minigráfico que solo usa datos hasta el turno actual.
- **Selector «Erosi | Mantendu | Saldu»**, atajos de % 10, 25, 50 y 100 y una línea que dice sobre qué se calcula
  el porcentaje («Eskudiru erabilgarriaren ehunekoa» / «Aktibo honen salmenta-ehunekoa»), con importe y comisión
  estimados. Los límites y cálculos son los del motor (`previewOrders`).
- **Gráfico de anillo «Zure inbertsio-zorroa»** con leyenda en texto (importe y %). Si hay órdenes pendientes,
  muestra la previsión y lo dice: «Aurreikuspena: eragiketak berretsi ondoren».
- **Justificación**: «Zergatik hartu dituzu erabaki horiek?», con campo amplio. **El borrador (órdenes, razón y
  predicciones) se guarda solo** y sobrevive a consultar el glosario o recargar la página.
- **Resumen previo** y botón único «Erabakiak berretsi»; un segundo clic no procesa el turno dos veces.

### Fase 3. Aprendizaje y resultados
- **Hiztegia**: buscador en vivo (término, definición y ejemplo), categorías (Burtsa, Ekonomia, Arriskua,
  Inbertsioa, Finantzak), tarjetas con definición, ejemplo cotidiano y, en diez términos, «Gehiago jakiteko».
  Nuevos términos: Inflazioa y Likidezia (31 en total).
- **Glosario contextual**: en nivel fácil, las palabras subrayadas de las noticias abren una ficha con definición
  y ejemplo. En cualquier nivel, el botón «Hiztegia» de la cabecera financiera abre un **panel lateral** con
  buscador, sin salir de la partida ni perder las órdenes.
- **Resolución «Zer gertatu da benetan?»**: resultados del turno (valor anterior, nuevo, ganancia/pérdida,
  rentabilidad del periodo y del poder adquisitivo) separados de los acumulados. Gráfico comparativo (tu cartera,
  índice comprado y mantenido, depósito e inflación, misma base y mismas fechas, con tabla de datos), «Zer gertatu
  zen?» con los hechos y una advertencia sobre la multicausalidad, y una **pregunta para pensar** elegida según el
  turno (p. ej. «Diru gehiago duzu. Baina aberatsagoa al zara?»).
- **Informe «Zure estrategiaren azterketa»** en tres partes: 1) resultado económico (capital inicial y final,
  rentabilidad nominal y real, gráficos y comparaciones); 2) historial de decisiones; 3) aprendizaje (principio
  «Errentagarritasuna emaitza bat da. Erabakien kalitatea da ikaskuntza.», reflexiones, autoevaluación,
  reconocimientos y rúbrica).
- **Autoevaluación** en las cuatro dimensiones (Informazioaren azterketa, Arriskuaren kudeaketa, Erabakien
  arrazoiketa, Emaitzen interpretazioa). El alumno elige su nivel; al lado ve **solo indicadores objetivos** de
  su partida. No hay puntuación automática. Se guarda en la partida (`state.selfEval`), se exporta en el JSON y
  el profesorado la ve en el panel.
- **Reconocimientos** (ninguno depende de la rentabilidad; las condiciones se muestran en pantalla):

  | Reconocimiento | Condición |
  | --- | --- |
  | Analista kritikoa | Razón de 8 palabras o más en todos los turnos. |
  | Arriskuaren kudeatzailea | Media de inversión en bolsa ≥ 30 % y caída máxima menor que la del índice comprado y mantenido. |
  | Estratega zuhurra | Al menos una operación, ninguna venta tras una caída ≥ umbral del escenario (15 %) y ninguna compra tras una subida ≥ umbral (20 %). |
  | Inbertitzaile dibertsifikatzailea | Nunca más del 50 % de la cartera en un solo activo y al menos tres activos distintos comprados. |
  | Akatsetatik ikasten duena | Todas las reflexiones completas y al menos una con «la cambiaría» y una explicación de 8 palabras o más. |

- **Laguntza**: los seis momentos, controles y reglas, preguntas frecuentes y enlaces.

### Lo que no cambia
- `src/engine.js` no se ha tocado. Datos, fuentes, escenarios, noticias, niveles, modos (libre, sincronizado,
  proyector), códigos de desbloqueo, escena inicial, turno guiado, reflexiones, rúbrica, exportación JSON/CSV,
  panel del profesorado, guía y ejemplos siguen igual.
- Sigue siendo un único `dist/index.html`, sin dependencias externas, sin peticiones de red, sin cookies ni
  analítica; funciona sin conexión.

## Partidas guardadas
Misma clave (`burtsa-sim/partida`) y mismo formato. Se añaden dos campos opcionales: `pending` (borrador del turno)
y `state.selfEval` (autoevaluación). Las partidas guardadas con la versión anterior se cargan sin migración, y
la huella de datos (`dv`) no cambia porque los datos no han cambiado. Si se vuelve a la versión anterior, ignora
esos dos campos.

## Archivos modificados
| Archivo | Cambio |
| --- | --- |
| `src/style.css` | Reescrito: variables, componentes, variantes de época, zona del profesorado, adaptable, impresión. |
| `src/app.js` | Cabecera, navegación y rutas (`#hiztegia`, `#laguntza`; `#glosarioa` sigue funcionando), portada, turno, resolución, informe, glosario, panel lateral, ayuda, autoevaluación, reconocimientos, borrador. |
| `src/data/eu.json` | ~180 textos nuevos o revisados. |
| `src/data/glossary.json` | Categoría, ejemplo y «más información»; Inflazioa y Likidezia. |
| `src/data/scenarios.json` | `card` (título y descripción de tarjeta) en los tres escenarios disponibles. |
| `src/index.template.html` | Título de la página. |
| `src/fonts/` | Inter recortada (woff2) y su licencia OFL. |
| `tools/build.mjs` | Incrusta la fuente. |
| `tests/golden.mjs`, `tests/golden.json`, `tests/engine.test.mjs` | Prueba de regresión del motor. |
| `docs/burtsa-lab.md`, `docs/burtsa-lab/` | Esta documentación y capturas. |

## Pruebas realizadas
- `node tools/build.mjs`: validación de datos y de textos correcta (532 KB; antes 375 KB, de ellos ~80 KB por la
  fuente).
- `node --test tests/engine.test.mjs`: 20/20. La nueva prueba de regresión ejecuta 18 estrategias fijas (3
  escenarios × 3 planes × dividendos reinvertidos o cobrados) y compara valores de cartera turno a turno,
  dividendos, rentabilidad real y número de operaciones con `tests/golden.json`, generado antes del rediseño.
- Navegador, 1366×768: partida 2010 completa (turno guiado, atajos de %, resumen, anillo con previsión,
  borrador tras ir al glosario y tras recargar, panel lateral con Esc y vuelta del foco, doble clic en
  «Erabakiak berretsi» procesado una sola vez, resolución, informe, autoevaluación guardada). Sin NaN, Infinity
  ni undefined y sin errores en consola.
- Navegador, 360×740: partida 1990 completa; sin desplazamiento horizontal en turno, resolución, informe,
  glosario, ayuda, panel y guía del profesorado. Confirmación al sobrescribir la partida guardada.
- 1280×800: panel del profesorado con partidas de ejemplo; glosario con búsqueda y categorías.
- Contraste (WCAG AA) calculado para todas las combinaciones de texto y fondo de la paleta: todas ≥ 4,5:1
  (las etiquetas de ganancia y pérdida usan tonos más oscuros para conseguirlo).

## Limitaciones pendientes
- **Revisión del euskera**: los ~180 textos de interfaz y los 31 ejemplos y 10 ampliaciones del glosario necesitan revisión del
  departamento.
- **Probar en el aula** con Chromebooks y portátiles reales; aquí se ha probado en un navegador Chromium
  emulando tamaños. No se ha probado con lector de pantalla.
- Las ilustraciones son abstractas; si se quieren fotografías de archivo, hay que buscar imágenes con licencia.
- Los commits no están separados por fase: las fases 1–3 tocan las mismas funciones de `src/app.js`. Hay un
  commit con la prueba de regresión y otro con todo el rediseño.
- La tarjeta de 2020 («Mundua gelditu zen: pandemia…») sigue el ejemplo de la especificación y menciona la
  pandemia antes de empezar; el resto de pantallas no adelanta hechos.
- El precio de los activos se muestra con base 100 (las cestas no tienen precio en euros), no en número de
  acciones.

## Despliegue y vuelta atrás
Desplegar (cuando se haya revisado):
```bash
git checkout main
git merge --no-ff burtsa-lab
node tools/build.mjs && node --test tests/engine.test.mjs
git push origin main
git subtree push --prefix dist origin gh-pages
```
Volver a la versión anterior si algo falla en el aula:
```bash
git checkout main
git revert -m 1 <commit-de-fusión>
node tools/build.mjs
git push origin main
git subtree push --prefix dist origin gh-pages
```
La versión anterior también puede generarse en cualquier momento desde el commit `6301e7b`
(`git checkout 6301e7b && node tools/build.mjs`).
