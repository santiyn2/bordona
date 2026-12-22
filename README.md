# Bordona

Estudio de guitarra clásica para el navegador. La guitarra muestra ambas manos y la tablatura sigue la ejecución. Las piezas, los cambios y las preferencias se guardan en IndexedDB en este dispositivo. No se envían archivos, texto ni audio a un servicio externo.

## Ejecutar

Usa Node.js 20.19 o superior dentro de la rama 20, o Node.js 22.12 o superior. Se incluye el archivo de bloqueo de npm.

```sh
npm ci
npm run dev
```

En Linux puedes ejecutar `./start-bordona.sh` desde el proyecto. Instala las dependencias si hacen falta y abre `http://localhost:5173` en el navegador predeterminado. Ejecutarlo otra vez abre la instancia existente.

Abre la dirección local que imprime Vite. El primer gesto de reproducción activa Web Audio. En desarrollo, Vite ofrece actualización en vivo y el service worker está desactivado.

## Instalar y trabajar sin conexión

```sh
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4183
```

1. Abre [Bordona en local](http://127.0.0.1:4183/) una vez con el servidor disponible. Espera a que la guía de estudio indique que la aplicación está disponible sin conexión.
2. Pulsa **Instalar** cuando el navegador lo ofrezca. También puedes usar el menú de instalación del navegador. En iPhone o iPad, usa **Compartir → Añadir a pantalla de inicio**.
3. Abre la aplicación instalada. El service worker guarda la interfaz, las fuentes, la plantilla y las muestras de nylon. Para alojarla en otro equipo, sirve el contenido estático de `dist/` por HTTPS.

Los puertos 5173 y 4183 corresponden a orígenes distintos y cada uno tiene su propia biblioteca. Usa **Exportar** e **Importar → Cargar JSON** para copiar una obra entre orígenes o dispositivos. Guarda copias de tus piezas antes de borrar los datos del sitio.

## Practicar

- **Espacio** reproduce y pausa. **Inicio** detiene y vuelve al inicio de la pieza o del bucle. La flecha circular reinicia la reproducción.
- **←** y **→** recorren los eventos y dejan las manos en la última postura tocada. Pulsa **Paso a paso** para escuchar el evento actual. Pulsa un traste en la tablatura para escucharlo o salta con la barra de progreso. Arrastra la tablatura en pausa para explorarla.
- **Velocidad** cubre del 25 al 150 %. Puedes variarla durante la reproducción sin reiniciar las notas. Abre el control de BPM para cambiar el tempo global o el efectivo. Un cambio local de tempo conserva el porcentaje de estudio. El calderón multiplica por 1,75 el tiempo interpretado sin renumerar los pulsos. Si pausas a mitad de una nota, al reanudar se recupera su sonido desde el punto en que quedó.
- **Loop A-B** incluye los dos compases elegidos. Las flechas también respetan el intervalo. Usa **Limpiar** para liberar los extremos. La flecha junto al metrónomo activa la cuenta de un compás.
- **Vista guitarrista** muestra la sexta arriba, **Vista tablatura** pone la primera arriba y **Vista frontal (video)** sitúa la cejuela a la derecha. En **Solo puntos (2D)** el indicador tenue anticipa la posición siguiente. El borde discontinuo de una digitación activa identifica una sugerencia.
- **E** abre o cierra el editor. Selecciona un número para editar esa nota. Puedes modificar la pulsación, intensidad, duración, articulación y cejilla, insertar o quitar silencios y escribir el tempo de un compás. **Ctrl/Cmd + Z** deshace cambios y **Ctrl/Cmd + Mayús + Z** los rehace. **Ctrl + Y** también rehace. Usa **0–4** para la mano izquierda y **p, i, m, a, ñ** para la derecha. En **Sección del compás**, escribe un nombre y pulsa **Enter**. Los botones sobre la tablatura saltan al compás marcado. **Esc** sale de edición o del modo concentración.
- **Biblioteca** permite cambiar de obra, eliminar piezas importadas y restaurar la demo. Al importar un JSON con el mismo identificador se reemplaza la pieza existente. El identificador de la demo está reservado.

## Crear y revisar tablaturas

**Importar → Pegar ASCII** admite sistemas apilados de seis líneas en el orden e, B, G, D, A, E. Selecciona el compás y los BPM antes de importar. Las líneas en blanco, los encabezados y las letras entre sistemas se ignoran. Se leen acordes verticales, trastes 0–19, barras de compás, ligados, slides, armónicos y notas apagadas.

El espaciado de una tablatura de texto no determina de forma única el ritmo. El programa estima el paso frecuente y, cuando hay barras, busca una combinación de duraciones que encaje en el compás. Sin barras utiliza la métrica elegida y señala las inferencias. **Por revisar** lleva al siguiente evento ambiguo. Confirma el ritmo o pulsa una duración en el editor. **Reestimar ritmo ASCII** vuelve a calcular los tiempos a partir del texto original y conserva la expresión y digitación de los eventos identificables. Puedes deshacer la operación.

**Importar → Cargar JSON** acepta texto, bloques de código y archivos JSON. Si faltan identificadores u otros datos recuperables, pulsa **Autocompletar y corregir**, revisa el resumen y confirma con **Importar pieza**. Usa la [plantilla de dos compases](public/plantilla.json) o exporta la demo para obtener un ejemplo más extenso. La definición de los campos está en [src/types/song.ts](src/types/song.ts).

Para pedirle a Claude una pieza, adjunta la plantilla y utiliza una instrucción como esta.

> Genera una pieza original para guitarra clásica en el formato JSON adjunto. Usa `"source": "json"`, un identificador único para cada evento y un objeto por compás en `measures`. Ordena `tuning` de la sexta grave a la primera aguda. En `notes`, `string` 1 es la aguda y 6 la grave. Cuenta `beat` desde cero en negras y expresa `duration` en negras. En 6/8 hay tres negras por compás. Agrupa las notas simultáneas en un evento. Deja `notes` vacío para un silencio. Usa trastes de 0 a 19 y `velocity` de 0.1 a 1. Si dudas de una digitación, omítela para que la aplicación la sugiera. Devuelve solo el JSON.

## Cómo funciona

| Directorio | Función |
| --- | --- |
| `src/types/` | Contrato tipado de la pieza y esquemas Zod. |
| `src/music/` | Validación, MIDI, armónicos, importación ASCII, digitación, edición, reloj musical, articulación, distribución de la pista y síntesis de onda. Módulos independientes de React. |
| `src/audio/` | Transporte de Tone.js, seis voces, muestras, filtros, resonancia, metrónomo y respaldo de síntesis. |
| `src/components/` y `src/hooks/` | Guitarra SVG, tablatura por ventanas, editor y controles. Las animaciones leen los ticks del transporte con requestAnimationFrame. |
| `src/storage/` | Biblioteca y preferencias mediante idb. |
| `public/` | Iconos de instalación, plantilla JSON, muestras y créditos. |
| `tests/` | Pruebas de Vitest para validación, frecuencias, digitación, ASCII, expresión, tiempos, bucles y edición. |

En **Sonido de la guitarra**, elige **Concierto** para un timbre equilibrado, **Dulce** para un ataque suave y una sala más envolvente o **Profunda** para dar peso y duración a los bajos. Puedes alternarlos mientras escuchas la pieza. La ecualización y la sala cambian gradualmente sobre las cuerdas que ya suenan. Las nuevas pulsaciones usan el ataque y la envolvente del perfil elegido. Bordona recuerda el timbre en `localStorage` y lo aplica a ambas fuentes de sonido.

**Muestras** utiliza 19 MP3 locales compartidos entre las seis voces de Web Audio sincronizadas con Tone.Transport. **Local Nylon** utiliza Karplus–Strong con pérdidas distintas para bordones y agudas. Se activa durante la carga, en ausencia de red o si falla la decodificación. El selector de audio permite forzarlo. Los armónicos usan una onda suave a la altura natural. Cada cuerda tiene una sola cadena de audio y una rampa de apagado de 9 ms. Consulta los [créditos de las muestras](public/nylon/CREDITOS.txt).

La demo original *Aire de Granada* tiene 12 compases en mi menor. Los compases 3 y 4 presentan las dos cejillas, el 7 combina la copla y el calderón, el 8 incluye armónicos naturales y el 9 llega al traste 19. Para comprobar la sincronización, repite los compases 6–7 al 75 %. Deben sonar a 81 y 54 BPM, con una vuelta de unos 6,39 segundos.

### Visor de cámara y modelos opcionales

El panel Guitarra usa un canvas WebGL 2 dividido en dos cámaras. Arranca en Vista frontal (video). El botón Manos 3D cambia a Solo puntos (2D), que también se activa cuando WebGL falla. Las manos procedurales se generan en el dispositivo.

Para sustituirlas coloca `public/models/left-hand.glb` y `public/models/right-hand.glb`, define `VITE_HAND_MODELS=true` en `.env.local` y vuelve a compilar. Cada archivo debe ser autónomo, con escala raíz 1 en milímetros, palma en la posición de reposo de `handPose3D.ts`, +Z hacia cámara, +Y hacia los bordones. El eje local +Y de cada hueso apunta a la siguiente falange. Se esperan tres huesos enlazados por dedo llamados `finger_<dedo>_1`, `finger_<dedo>_2` y `finger_<dedo>_3`, desde el nudillo a la punta. Para la izquierda usa `1`, `2`, `3`, `4` y `thumb`. Para la derecha usa `p`, `i`, `m`, `a` y `ñ`. Si falta un modelo o su esqueleto se conserva la mano procedural correspondiente.
