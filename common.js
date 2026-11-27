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
  const res = await fetch(`${API_URL}?t=${Date.now()}`);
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