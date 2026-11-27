# Diseñemos un Juego — versión optimizada

## Qué se corrigió

- La lectura compartida de la sala se cachea brevemente en la CDN de Netlify (`Netlify-CDN-Cache-Control`).
- La URL del GET ahora es estable: se quitó el parámetro `?t=...` que anulaba la reutilización de caché.
- El navegador sigue usando `no-store`; los datos no quedan guardados localmente.
- Las lecturas de Blobs usan consistencia fuerte para que los votos y cambios recientes no queden atrasados por la caché eventual de Blobs.
- El panel de alumnos y el panel docente consultan cada ~3,5–4,5 segundos, en lugar de cada 2,5 segundos.
- Se pausa el sondeo cuando la pestaña queda en segundo plano.
- Se evita que se acumulen consultas simultáneas cuando una petición tarda.

## Estructura para GitHub / Netlify

```text
/
├── index.html
├── anfitrion.html
├── respaldo.html
├── common.js
├── jugador.js
├── anfitrion.js
├── style.css
├── netlify.toml
├── package.json
└── functions/
    └── api.mjs
```

## Publicación

1. Reemplazá los archivos del repositorio por los de esta carpeta, conservando la estructura anterior.
2. Confirmá que `functions/api.mjs` esté dentro de la carpeta `functions`.
3. Hacé commit y push a GitHub; Netlify debería iniciar el deploy automáticamente.
4. Probá primero entrando con algunos alumnos y luego con el grupo completo.

## Nota sobre capacidad

Esto reduce de forma importante el número de ejecuciones y lecturas repetidas, pero no convierte Blobs en una base de datos transaccional. Netlify documenta que las escrituras concurrentes sobre la misma clave siguen una política de “la última escritura gana”. En esta aplicación cada alumno conserva su propia clave, por lo que las operaciones habituales de alumnos diferentes no pisan el mismo registro.

Para grupos muy grandes o muchas salas simultáneas, conviene migrar el estado a una base de datos con soporte de concurrencia y consultas (por ejemplo, Netlify Database o un proveedor externo).


## Nuevo: prompt online cooperativo avanzado

En el panel docente, dentro de **Generar el juego de la clase**, ahora hay dos opciones:

- **Juego individual**: conserva el prompt original y genera un único `index.html` sin backend.
- **Online cooperativo avanzado**: genera un proyecto multiarchivo para GitHub + Netlify. El grupo comparte una partida, un puntaje y un objetivo; cada alumno responde desde su dispositivo y el docente controla cuándo se cierra cada ronda y cuándo comienza la siguiente.

El prompt avanzado exige una función de Netlify, salas aisladas por código, persistencia con Netlify Blobs, respuestas por participante/ronda, validación del lado servidor, protección del panel docente y consultas periódicas moderadas. También exige mantener las respuestas correctas fuera de los archivos públicos y no exponerlas antes del cierre de la ronda.

**Publicación del juego que genere la IA:** a diferencia del modo individual, el resultado avanzado no es un HTML suelto. Hay que conservar la estructura de carpetas, incluir `functions/`, subir todos los archivos al repositorio y comprobar que Netlify despliegue las funciones.

Nota: el prompt es una especificación para que la IA genere el proyecto; no crea por sí solo el juego online ni realiza el despliegue. Antes de usarlo con todo el curso, probar con una sala pequeña y verificar las acciones de crear sala, unirse, responder, revelar y avanzar manualmente.
