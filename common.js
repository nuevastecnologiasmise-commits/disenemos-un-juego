const API_URL = "/.netlify/functions/api";

const PHASES = [
  { id: "lobby", label: "0. Sala de espera" },
  { id: "tema", label: "1. Tema" },
  { id: "mecanica", label: "2. Mecánica" },
  { id: "reglas", label: "3. Reglas y Estilo" },
  { id: "preguntas", label: "4. Preguntas" },
  { id: "resultado", label: "5. Prompt Final" }
];

const MECHANICS = [
  {
    id: "contrarreloj",
    name: "Trivia Contrarreloj",
    desc: "15 segundos por pregunta. Cuanto más rápido respondés bien, más puntos ganás.",
    promptRule:
      "Cada pregunta tiene un temporizador visible de 15 segundos. Responder bien suma 100 puntos base + 10 puntos por cada segundo sobrante. Si se acaba el tiempo o falla, suma 0."
  },
  {
    id: "supervivencia",
    name: "Supervivencia (3 Vidas)",
    desc: "Arrancás con 3 corazones. Cada error te saca una vida. ¿Llegás al final?",
    promptRule:
      "El jugador empieza con 3 vidas (corazones visibles arriba). Cada respuesta correcta suma 150 puntos. Cada respuesta incorrecta resta 1 vida. Si pierde las 3 vidas, termina la partida y muestra su puntaje logrado."
  },
  {
    id: "apuestas",
    name: "Doble o Nada (Apuestas)",
    desc: "Antes de ver cada pregunta elegís cuánto arriesgar de tus puntos.",
    promptRule:
      "El jugador empieza con 200 puntos. Antes de mostrar la pregunta (solo viendo el número de ronda), elige apostar 50, 100 o 200 puntos. Si acierta gana lo apostado; si falla lo pierde (mínimo 0 puntos)."
  },
  {
    id: "racha",
    name: "Racha Multiplicadora",
    desc: "Acertar seguido activa combos x2, x3 y x4. Un error reinicia el combo.",
    promptRule:
      "Cada acierto suma 100 puntos multiplicados por la racha actual (1er acierto x1, 2do seguido x2, 3ro x3, máximo x4). Un error reinicia el multiplicador a x1."
  }
];

const ROUNDS_OPTIONS = [
  { id: "5", label: "5 preguntas (Rápido - 2 min)" },
  { id: "8", label: "8 preguntas (Equilibrado - 3 min)" },
  { id: "10", label: "10 preguntas (Completo - 4 min)" }
];

const STYLE_OPTIONS = [
  {
    id: "neon",
    label: "Neón Gamer (Oscuro con brillo cyan y violeta)",
    promptDesc: "Fondo oscuro (#0b0f19), tarjetas con bordes brillantes en cyan (#00f5d4) y violeta (#9b5de5), estilo gamer moderno."
  },
  {
    id: "arcade",
    label: "Retro Arcade (Colores vibrantes y estilo pixel/clásico)",
    promptDesc: "Estética arcade retro vibrante con colores amarillo, rojo y azul eléctrico, bordes marcados y sensación de fichines clásicos."
  },
  {
    id: "minimal",
    label: "Minimalista Pop (Claro, limpio y colorido)",
    promptDesc: "Fondo claro (#f8fafc), tarjetas blancas con sombras suaves, tipografía grande y colores pastel/vibrantes bien legibles."
  }
];

async function apiGet() {
  // URL estable para que todos los alumnos compartan la misma entrada de caché CDN.
  // cache:"no-store" evita que cada navegador conserve datos viejos.
  const res = await fetch(API_URL, { cache: "no-store" });
  if (!res.ok) throw new Error("Error al conectar con el servidor");
  return res.json();
}

async function apiPost(payload) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return res.json();
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function tallyVotes(items) {
  const counts = {};
  for (const item of items) {
    if (!item) continue;
    counts[item] = (counts[item] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

function computeResults(players) {
  // Temas propuestos únicos (case-insensitive)
  const topicMap = new Map();
  for (const p of players) {
    if (p.proposedTopic) {
      const key = p.proposedTopic.toLowerCase();
      if (!topicMap.has(key)) topicMap.set(key, p.proposedTopic);
    }
  }
  const availableTopics = Array.from(topicMap.values());

  // Normalizar votos de tema al nombre canónico
  const normalizedTopicVotes = players
    .map((p) => {
      if (!p.topicVote) return "";
      return topicMap.get(p.topicVote.toLowerCase()) || p.topicVote;
    })
    .filter(Boolean);

  const topicRanking = tallyVotes(normalizedTopicVotes);
  const winningTopic = topicRanking[0]?.[0] || availableTopics[0] || "Cultura General y Curiosidades";

  const mechanicRanking = tallyVotes(players.map((p) => p.mechanicVote));
  const winningMechanicId = mechanicRanking[0]?.[0] || MECHANICS[0].id;
  const winningMechanic = MECHANICS.find((m) => m.id === winningMechanicId) || MECHANICS[0];

  const roundsRanking = tallyVotes(players.map((p) => p.roundsVote));
  const winningRounds = roundsRanking[0]?.[0] || "8";

  const styleRanking = tallyVotes(players.map((p) => p.styleVote));
  const winningStyleId = styleRanking[0]?.[0] || STYLE_OPTIONS[0].id;
  const winningStyle = STYLE_OPTIONS.find((s) => s.id === winningStyleId) || STYLE_OPTIONS[0];

  const questions = players
    .filter((p) => p.question && p.question.text && p.question.correct)
    .map((p) => ({
      author: p.name,
      ...p.question
    }));

  return {
    availableTopics,
    topicRanking,
    winningTopic,
    mechanicRanking,
    winningMechanic,
    roundsRanking,
    winningRounds,
    styleRanking,
    winningStyle,
    questions
  };
}


// Generación avanzada: proyecto Netlify multijugador cooperativo.
// Se mantiene buildPrompt() sin cambios para conservar la generación individual.
function buildOnlinePrompt(players) {
  const res = computeResults(players);
  const targetCount = parseInt(res.winningRounds, 10) || 8;

  const questionsText =
    res.questions.length > 0
      ? res.questions
          .map(
            (q, i) =>
              `${i + 1}. [Autor/a: ${q.author}] Pregunta: "${q.text}" | Correcta: "${q.correct}" | Incorrectas: "${q.wrong1}", "${q.wrong2}"`
          )
          .join("\n")
      : "(No se cargaron preguntas manuales: inventá todas las preguntas sobre el tema ganador).";

  const extraInstruction =
    res.questions.length < targetCount
      ? `Hay ${res.questions.length} preguntas creadas por el grupo y la partida tendrá ${targetCount} rondas. Inventá ${targetCount - res.questions.length} preguntas adicionales, del mismo estilo y dificultad, sobre "${res.winningTopic}".`
      : `Hay más preguntas que rondas. Elegí ${targetCount} para cada partida, procurando incluir distintas autorías y evitando repetir preguntas dentro de una misma partida.`;

  return `Actuá como un equipo senior de desarrollo full-stack especializado en aplicaciones educativas, juegos HTML5 y despliegues en Netlify.

OBJETIVO
Construí una versión ONLINE, MULTIJUGADOR Y COOPERATIVA del juego diseñado por la clase. Todos los alumnos participan en UNA MISMA PARTIDA desde sus propios celulares o computadoras. La clase juega como un único equipo y comparte el progreso y el puntaje. El docente controla manualmente el avance: ninguna ronda puede avanzar por sí sola.

IMPORTANTE: NO generes un único index.html. Entregá un PROYECTO COMPLETO MULTIARCHIVO listo para subir a un repositorio de GitHub conectado con Netlify. No dejes funciones simuladas, botones sin acción, pseudocódigo, TODOs ni dependencias de servicios que requieran claves privadas que no fueron proporcionadas.

=== DISEÑO VOTADO POR LA CLASE ===
- Tema: ${res.winningTopic}
- Mecánica elegida: ${res.winningMechanic.name}
- Regla original votada: ${res.winningMechanic.promptRule}
- Duración: ${targetCount} rondas.
- Estilo visual: ${res.winningStyle.label}. ${res.winningStyle.promptDesc}

=== PREGUNTAS CREADAS POR LOS ALUMNOS ===
${questionsText}

${extraInstruction}

=== MODALIDAD COOPERATIVA OBLIGATORIA ===
1. No hay competencia ni ranking individual. Todos los alumnos pertenecen al mismo equipo: "La clase".
2. Todos ven la misma pregunta y las mismas opciones en el mismo número de ronda.
3. Cada participante puede enviar una sola respuesta por ronda. La interfaz debe indicar claramente quién ya respondió y quién todavía está pensando, sin revelar las respuestas de los demás antes del cierre.
4. Cada alumno puede responder desde su dispositivo; el estado se sincroniza para todos.
5. El juego mantiene un único puntaje compartido, contador de aciertos del equipo y, si corresponde a la mecánica, vidas o multiplicadores compartidos.
6. Adaptá la mecánica votada a una experiencia cooperativa, conservando su idea central y explicando la regla al grupo. No conviertas la actividad en partidas individuales separadas. Si la regla original se contradice con el avance manual del docente, priorizá siempre el control docente y adaptá la puntuación sin avance automático.
7. Tras el cierre de cada ronda, mostrar el resultado conjunto: cantidad de participantes que respondieron, cantidad de aciertos, porcentaje de aciertos, respuesta correcta, explicación breve y actualización del puntaje/objetivo del equipo.
8. La pantalla final debe mostrar el resultado de toda la clase, no resultados individuales: puntaje compartido, aciertos totales, rondas completadas y una insignia cooperativa.

=== CONTROL DOCENTE OBLIGATORIO ===
1. El docente crea la sala y recibe un código corto de acceso (por ejemplo, 6 caracteres) y un enlace para compartir. Mostrar también un botón para copiar el enlace y, si es viable sin librerías externas, un QR.
2. Los alumnos ingresan el código de sala y un nombre o apodo. No deben necesitar crear cuentas ni completar datos innecesarios.
3. El panel docente muestra participantes conectados/registrados, número de respuestas recibidas en la ronda actual, avance del puntaje común y estado de la sala.
4. El docente dispone de controles explícitos: "Iniciar partida", "Cerrar respuestas y revelar resultado", "Siguiente ronda" y "Finalizar partida". Confirmar acciones destructivas como reiniciar o cerrar una sala.
5. Al iniciar una ronda, todos los dispositivos muestran la pregunta actual. Las respuestas se mantienen ocultas hasta que el docente pulse "Cerrar respuestas y revelar resultado".
6. El docente decide cuándo cerrar las respuestas. Luego el juego revela el resultado y queda esperando. Solo cuando el docente pulse "Siguiente ronda" se publica la siguiente pregunta.
7. Si hay alumnos que no respondieron, el docente puede cerrar igualmente la ronda. Los que lleguen tarde ven el estado actual y no pueden contestar una ronda ya cerrada.
8. La ronda final también espera la acción docente para mostrar el cierre definitivo. Nunca iniciar otra partida ni pasar de ronda automáticamente.
9. El panel docente debe tener acceso protegido por un token secreto aleatorio generado en el servidor al crear la sala. No uses PIN fijo, credenciales escritas en el código cliente ni secretos expuestos en HTML/JavaScript público.

=== ARQUITECTURA DE ARCHIVOS OBLIGATORIA ===
Entregá todos estos archivos completos, cada uno en su propio bloque identificado por ruta:
- /index.html: acceso de alumnos a la sala y pantalla de juego.
- /anfitrion.html: panel privado del docente para crear y controlar la sala.
- /common.js: utilidades compartidas, cliente API y funciones de interfaz comunes.
- /jugador.js: ingreso del alumno, presentación de pregunta, envío de respuesta y espera/revelación.
- /anfitrion.js: creación de sala, controles de ronda, estado de participantes y resultados cooperativos.
- /style.css: estilos mobile-first coherentes con el estilo votado.
- /functions/api.mjs: Netlify Function que implementa el backend y valida las acciones.
- /functions/game-data.mjs: configuración y banco de preguntas del juego, incluidos los datos de respuestas correctas, usado solamente desde la función de servidor. No exponer las respuestas correctas en archivos JavaScript públicos ni en la respuesta API antes de revelar.
- /netlify.toml: publicar la carpeta raíz y configurar la carpeta functions.
- /package.json: proyecto ES modules e incluir la dependencia compatible @netlify/blobs.
- /README.md: pasos claros para instalar/publicar y probar la sala.

=== BACKEND, SALAS Y PERSISTENCIA ===
1. Usá Netlify Functions y Netlify Blobs, aprovechando la infraestructura nativa de Netlify. No uses localStorage como base de datos compartida: solo puede guardar el identificador local del alumno o datos no sensibles para recuperar su sesión.
2. Cada sala debe tener un código único y su propio espacio de almacenamiento. Varias clases/salas deben poder funcionar al mismo tiempo sin mezclar participantes, respuestas ni puntajes.
3. Generá códigos y tokens con el módulo crypto del entorno servidor. Validá el formato del código, la existencia de la sala, el token docente y cada acción recibida.
4. Guardá el estado de sala (fase, número de ronda, estado abierta/cerrada, puntaje común) en una clave identificada por sala. Guardá cada participante en una clave propia y cada respuesta en una clave independiente por sala+ronda+participante para evitar que los envíos simultáneos de alumnos sobrescriban un único registro compartido.
5. No implementes operaciones de lectura-modificación-escritura concurrentes sobre una misma clave compartida por alumnos. Las respuestas simultáneas deben ser idempotentes y una segunda respuesta del mismo alumno en la misma ronda debe rechazarse sin sumar puntos dos veces.
6. Solo el docente autenticado puede crear/cerrar rondas, revelar resultados, avanzar o finalizar. Los alumnos solo pueden unirse, consultar el estado permitido y enviar su propia respuesta.
7. El backend valida la respuesta y calcula los resultados. Antes del cierre, la API para alumnos no debe incluir la opción correcta, explicación privada, ni respuestas de otros participantes. Después del cierre puede devolver la explicación y el resumen agregado.
8. No confíes en puntajes enviados por el navegador. El servidor debe calcular y persistir el puntaje compartido exactamente una vez al cerrar la ronda.
9. Incluí manejo de errores claro, límites razonables de longitud para nombres y textos, validación de payload, respuestas HTTP adecuadas y mensajes en español. No devuelvas trazas internas ni secretos al navegador.
10. El proyecto no debe depender de que la computadora del docente permanezca encendida: el backend vive en Netlify.

=== SINCRONIZACIÓN Y RENDIMIENTO ===
1. Como se publica en Netlify Functions, implementá sincronización por consultas periódicas eficientes (polling), sin fingir que existen WebSockets ni afirmar que la actualización es instantánea.
2. Usá intervalos moderados con pequeño desfase aleatorio (aprox. 4 a 6 segundos), pausá consultas cuando la pestaña esté oculta y retomá al volver.
3. Evitá peticiones superpuestas, loops de reintento agresivos, recargas completas de página y parámetros aleatorios en la URL que anulen la caché.
4. Para los endpoints con estado de partida que debe reflejarse con rapidez, configurá cabeceras que eviten respuestas obsoletas. No caches respuestas privadas o con respuestas correctas.
5. Devolvé solo los datos que cada rol necesita. Evitá leer todos los registros si la consulta puede resolverse con claves de sala/ronda más específicas. Si se usa list() de Blobs, limitá el prefijo al código de la sala y manejá errores parciales.
6. Agregá estados visibles: conectando, conectado, esperando al docente, respuesta enviada, ronda cerrada y sin conexión. Si una consulta falla, reintentar con espera creciente y permitir recuperar la sesión.

=== EXPERIENCIA DE USO Y ACCESIBILIDAD ===
1. Todo el contenido visible debe estar en español rioplatense claro, apropiado para primaria.
2. Mobile-first desde 360 px, también usable en computadora; botones táctiles grandes, contraste alto y tipografía legible.
3. La pantalla de alumno debe ser sencilla: ingresar código/nombre, ver pregunta y opciones, responder una vez, esperar el resultado y celebrar el avance común.
4. La sala de espera muestra los nombres de los integrantes sin exponer datos personales innecesarios.
5. La pregunta no debe aparecer antes de que el docente inicie la ronda. Después de responder, deshabilitar opciones y mostrar "¡Respuesta enviada! Esperá al resto de la clase".
6. La interfaz debe mantener el estilo seleccionado sin sacrificar legibilidad ni accesibilidad.
7. La recarga de página o reconexión no debe duplicar alumnos ni permitir responder dos veces. Recuperar la identidad con un identificador aleatorio guardado localmente y validado por el servidor.

=== REGLAS DE PUNTUACIÓN COOPERATIVA ===
- Implementá un único marcador compartido por la clase.
- Cada respuesta correcta suma una contribución al puntaje común; los errores no deben restar automáticamente salvo que la mecánica votada incluya una penalización grupal claramente adaptada.
- Aplicá un bonus cooperativo por alcanzar mayoría de respuestas correctas en una ronda.
- Si la mecánica elegida tiene vidas, apuestas o rachas individuales, convertí esos elementos a un recurso o condición común del equipo y explicá la adaptación en la pantalla de reglas. La regla debe ser simple y consistente, y nunca habilitar avance automático.

=== ENTREGA Y CONTROL DE CALIDAD ===
1. Entregá el contenido de TODOS los archivos enumerados. No omitas archivos por considerarlos obvios.
2. Separá cada archivo con un encabezado inequívoco, por ejemplo: "### /index.html" seguido por un bloque de código con el contenido completo.
3. No mezcles varios archivos en un mismo bloque. No uses placeholders como "resto del código", "igual que antes" o "completar aquí".
4. Verificá que los nombres de las rutas coincidan con los imports y referencias entre archivos.
5. Verificá que la API pueda crear una sala, admitir alumnos, iniciar una ronda, recibir respuestas simultáneas, cerrar/revelar, avanzar manualmente y finalizar.
6. Incluí una guía breve para desplegar el proyecto completo en GitHub + Netlify: conservar la estructura de carpetas, subir todos los archivos, comprobar que Netlify detecte functions y probar primero con 3 participantes.
7. No afirmes que hiciste el deploy. La entrega es el código listo para que el docente lo publique.

Devolvé únicamente los archivos del proyecto y el README, completos y listos para copiar a sus rutas. Recordá: modo cooperativo, una única partida compartida y avance de cada ronda controlado exclusivamente por el docente.`;
}

function buildPrompt(players) {
  const res = computeResults(players);
  const targetCount = parseInt(res.winningRounds, 10) || 8;

  const questionsText =
    res.questions.length > 0
      ? res.questions
          .map(
            (q, i) =>
              `${i + 1}. [Autor: ${q.author}] Pregunta: "${q.text}" | Correcta: "${q.correct}" | Incorrectas: "${q.wrong1}", "${q.wrong2}"`
          )
          .join("\n")
      : "(No se cargaron preguntas manuales: inventá todas las preguntas sobre el tema ganador).";

  const extraInstruction =
    res.questions.length < targetCount
      ? `Como hay ${res.questions.length} preguntas creadas por el grupo y la partida es de ${targetCount} rondas, inventá ${
          targetCount - res.questions.length
        } preguntas adicionales del mismo estilo y dificultad sobre el tema "${res.winningTopic}" para completar las ${targetCount} rondas.`
      : `Si hay más de ${targetCount} preguntas en la lista, seleccioná ${targetCount} al azar en cada partida (priorizando incluir distintas autorías).`;

  return `Actuá como un desarrollador web experto en juegos HTML5 interactivos.
Creá un juego web completo en UN ÚNICO archivo llamado index.html (con todo el HTML, CSS y JavaScript autocontenido adentro, sin dependencias ni librerías externas, listo para subir a Netlify Drop).

=== REQUISITOS TÉCNICOS OBLIGATORIOS (PARTE FIJA) ===
1. Idioma: Todo el texto visible debe estar en español.
2. Diseño Mobile-First: Debe verse y jugarse perfecto tanto en pantallas de celular (360px de ancho) como en computadora. Botones grandes, táctiles y claros.
3. Sin backend ni red: El juego es individual y simultáneo (cada alumno juega en su dispositivo al mismo tiempo). No uses fetch, localStorage obligatorio ni bases de datos.
4. Mezcla aleatoria: En cada pregunta, mezclá aleatoriamente el orden de los botones de respuesta para que la correcta nunca quede siempre en la misma posición.
5. Feedback inmediato: Al responder, mostrá visualmente si acertó (verde) o falló (rojo + mostrar cuál era la correcta), quién escribió esa pregunta ("Pregunta de: [Autor]") y un botón o avance automático breve a la siguiente ronda.
6. Pantalla de inicio: Título llamativo del juego, breve explicación de las reglas en 2 líneas, campo para escribir el Nombre del Jugador y botón "JUGAR".
7. Pantalla final (clave para comparar en clase): Al terminar las rondas, mostrá una tarjeta grande tipo trofeo con:
   - Nombre del jugador.
   - Puntaje final bien grande.
   - Cantidad de aciertos sobre el total (ej: 6/8).
   - Una insignia o rango divertido según el puntaje (ej: "Leyenda absoluta", "Crack total", "Buen intento", "A seguir practicando").
   - Botón "Volver a jugar".

=== DISEÑO VOTADO POR LA CLASE (PARTE VARIABLE) ===
- Tema del juego: ${res.winningTopic}
- Mecánica principal: ${res.winningMechanic.name}
- Regla exacta de puntaje y mecánica: ${res.winningMechanic.promptRule}
- Duración de la partida: ${targetCount} preguntas por partida.
- Estilo visual: ${res.winningStyle.label} (${res.winningStyle.promptDesc})

=== BANCO DE PREGUNTAS CREADAS POR LOS ALUMNOS ===
${questionsText}

${extraInstruction}

Entregá únicamente el código completo listo para guardar como index.html.`;
}