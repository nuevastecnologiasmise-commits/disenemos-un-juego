const appEl = document.getElementById("app");
const statusEl = document.getElementById("header-status");

let playerId = localStorage.getItem("juego_player_id");
if (!playerId) {
  playerId = "p_" + Math.random().toString(36).slice(2, 10);
  localStorage.setItem("juego_player_id", playerId);
}

let playerName = localStorage.getItem("juego_player_name") || "";
let currentPhase = null;
let lastData = null;
let refreshRunning = false;
let refreshQueued = false;
let pollTimer = null;
let joinInProgress = false;
let lastJoinAt = 0;

async function joinGame(name) {
  playerName = name.trim();
  if (!playerName || joinInProgress) return;

  // Evita repetir el POST si el GET todavía está mostrando una copia CDN
  // anterior al alta del jugador (o si se toca dos veces el botón).
  if (Date.now() - lastJoinAt < 8000) return;

  joinInProgress = true;
  lastJoinAt = Date.now();
  localStorage.setItem("juego_player_name", playerName);
  try {
    await apiPost({ action: "join", playerId, name: playerName });
    await refresh();
  } finally {
    joinInProgress = false;
  }
}

function getMe(players) {
  return players.find((p) => p.id === playerId);
}

function renderLogin() {
  appEl.innerHTML = `
    <div class="card">
      <h2>¡Sumate a crear el juego!</h2>
      <p class="muted">Escribí tu nombre o apodo para participar en las votaciones y crear preguntas.</p>
      <label for="name-input">Tu nombre</label>
      <input type="text" id="name-input" placeholder="Ej: Santi" maxlength="25" value="${escapeHtml(playerName)}" />
      <button class="btn-primary" id="join-btn">Entrar</button>
    </div>
  `;
  document.getElementById("join-btn").onclick = () => {
    const val = document.getElementById("name-input").value;
    joinGame(val);
  };
  document.getElementById("name-input").onkeydown = (e) => {
    if (e.key === "Enter") joinGame(e.target.value);
  };
}

function renderPhase(phase, data) {
  const me = getMe(data.players);
  if (!me) {
    renderLogin();
    return;
  }

  const results = computeResults(data.players);

  if (phase === "lobby") {
    appEl.innerHTML = `
      <div class="card">
        <h2>¡Ya estás adentro, ${escapeHtml(me.name)}!</h2>
        <p class="muted">Esperando a que el profe inicie la primera votación...</p>
        <div class="pill-list" id="lobby-players"></div>
      </div>
    `;
    updateDynamicLists(phase, data, me, results);
    return;
  }

  if (phase === "tema") {
    appEl.innerHTML = `
      <div class="card">
        <h2>1. ¿De qué se va a tratar el juego?</h2>
        <p class="muted">Proponé un tema (ej: Series, Fútbol, Tecnología, Música) y votá tu favorito de la lista.</p>
        <div class="row" style="margin-top: 12px;">
          <input type="text" id="topic-input" placeholder="Escribí una propuesta de tema..." maxlength="40" value="${escapeHtml(me.proposedTopic)}" />
          <button class="btn-primary" id="propose-btn">Proponer</button>
        </div>
        <div id="topic-feedback" class="status-msg"></div>
      </div>
      <div class="card">
        <h2>Votá un tema</h2>
        <div id="topic-options"></div>
      </div>
    `;

    document.getElementById("propose-btn").onclick = async () => {
      const val = document.getElementById("topic-input").value.trim();
      if (!val) return;
      await apiPost({ action: "propose_topic", playerId, topic: val });
      document.getElementById("topic-feedback").textContent = "✓ Propuesta enviada";
      refresh();
    };
    updateDynamicLists(phase, data, me, results);
    return;
  }

  if (phase === "mecanica") {
    appEl.innerHTML = `
      <div class="card">
        <h2>2. Elegí la mecánica del juego</h2>
        <p class="muted">Todos juegan en simultáneo desde su dispositivo. ¿Cómo se suman puntos?</p>
        <div id="mechanic-options" style="margin-top: 12px;"></div>
      </div>
    `;
    updateDynamicLists(phase, data, me, results);
    return;
  }

  if (phase === "reglas") {
    appEl.innerHTML = `
      <div class="card">
        <h2>3. Duración y estilo visual</h2>
        <label>¿Cuántas preguntas tiene cada partida?</label>
        <div id="rounds-options"></div>
        <label style="margin-top: 16px;">¿Qué estilo visual preferís?</label>
        <div id="style-options"></div>
      </div>
    `;
    updateDynamicLists(phase, data, me, results);
    return;
  }

  if (phase === "preguntas") {
    const q = me.question || { text: "", correct: "", wrong1: "", wrong2: "" };
    appEl.innerHTML = `
      <div class="card">
        <h2>4. Creá tu pregunta para el juego</h2>
        <p class="muted">Tema ganador: <strong>${escapeHtml(results.winningTopic)}</strong></p>
        
        <label>Tu pregunta o consigna</label>
        <input type="text" id="q-text" placeholder="Ej: ¿En qué año salió la primera PlayStation?" maxlength="180" value="${escapeHtml(q.text)}" />

        <label>Respuesta CORRECTA</label>
        <input type="text" id="q-correct" placeholder="Ej: 1994" maxlength="80" value="${escapeHtml(q.correct)}" />

        <label>Opción incorrecta 1</label>
        <input type="text" id="q-wrong1" placeholder="Ej: 1998" maxlength="80" value="${escapeHtml(q.wrong1)}" />

        <label>Opción incorrecta 2</label>
        <input type="text" id="q-wrong2" placeholder="Ej: 1991" maxlength="80" value="${escapeHtml(q.wrong2)}" />

        <button class="btn-primary" id="save-q-btn">Guardar mi pregunta</button>
        <div id="q-feedback" class="status-msg">${me.question ? "✓ Pregunta guardada (podés editarla si querés)" : ""}</div>
      </div>
    `;

    document.getElementById("save-q-btn").onclick = async () => {
      const text = document.getElementById("q-text").value.trim();
      const correct = document.getElementById("q-correct").value.trim();
      const wrong1 = document.getElementById("q-wrong1").value.trim();
      const wrong2 = document.getElementById("q-wrong2").value.trim();

      if (!text || !correct || !wrong1 || !wrong2) {
        alert("Completá la pregunta y las 3 opciones antes de guardar.");
        return;
      }

      await apiPost({
        action: "submit_question",
        playerId,
        question: { text, correct, wrong1, wrong2 }
      });
      document.getElementById("q-feedback").textContent = "✓ ¡Pregunta enviada al juego!";
      refresh();
    };
    return;
  }

  if (phase === "resultado") {
    appEl.innerHTML = `
      <div class="card">
        <h2>¡Diseño terminado!</h2>
        <p class="muted">Mirá la pantalla del profe: ya estamos generando el juego con lo que eligieron entre todos.</p>
        <div style="margin-top: 14px;">
          <p><strong>Tema:</strong> ${escapeHtml(results.winningTopic)}</p>
          <p><strong>Mecánica:</strong> ${escapeHtml(results.winningMechanic.name)}</p>
          <p><strong>Duración:</strong> ${escapeHtml(results.winningRounds)} preguntas</p>
          <p><strong>Estilo:</strong> ${escapeHtml(results.winningStyle.label)}</p>
          <p><strong>Preguntas creadas:</strong> ${results.questions.length}</p>
        </div>
      </div>
    `;
  }
}

function updateDynamicLists(phase, data, me, results) {
  if (phase === "lobby") {
    const el = document.getElementById("lobby-players");
    if (el) {
      el.innerHTML = data.players
        .map((p) => `<span class="pill">${escapeHtml(p.name)}</span>`)
        .join("");
    }
  }

  if (phase === "tema") {
    const el = document.getElementById("topic-options");
    if (!el) return;
    if (results.availableTopics.length === 0) {
      el.innerHTML = `<p class="muted">Todavía nadie propuso un tema. ¡Sé el primero arriba!</p>`;
      return;
    }
    el.innerHTML = results.availableTopics
      .map((topic) => {
        const selected = me.topicVote && me.topicVote.toLowerCase() === topic.toLowerCase();
        const count = results.topicRanking.find((r) => r[0].toLowerCase() === topic.toLowerCase())?.[1] || 0;
        return `
          <button class="option-btn ${selected ? "selected" : ""}" data-topic="${escapeHtml(topic)}">
            <span class="option-title">${escapeHtml(topic)} (${count} ${count === 1 ? "voto" : "votos"})</span>
          </button>
        `;
      })
      .join("");

    el.querySelectorAll("button").forEach((btn) => {
      btn.onclick = async () => {
        await apiPost({ action: "vote_topic", playerId, topic: btn.dataset.topic });
        refresh();
      };
    });
  }

  if (phase === "mecanica") {
    const el = document.getElementById("mechanic-options");
    if (!el) return;
    el.innerHTML = MECHANICS.map((m) => {
      const selected = me.mechanicVote === m.id;
      return `
        <button class="option-btn ${selected ? "selected" : ""}" data-id="${m.id}">
          <span class="option-title">${escapeHtml(m.name)}</span>
          <span class="option-desc">${escapeHtml(m.desc)}</span>
        </button>
      `;
    }).join("");

    el.querySelectorAll("button").forEach((btn) => {
      btn.onclick = async () => {
        await apiPost({ action: "vote_mechanic", playerId, mechanic: btn.dataset.id });
        refresh();
      };
    });
  }

  if (phase === "reglas") {
    const rEl = document.getElementById("rounds-options");
    const sEl = document.getElementById("style-options");
    if (rEl) {
      rEl.innerHTML = ROUNDS_OPTIONS.map(
        (r) => `
        <button class="option-btn ${me.roundsVote === r.id ? "selected" : ""}" data-rounds="${r.id}">
          <span class="option-title">${escapeHtml(r.label)}</span>
        </button>`
      ).join("");
      rEl.querySelectorAll("button").forEach((btn) => {
        btn.onclick = async () => {
          await apiPost({ action: "vote_rules", playerId, rounds: btn.dataset.rounds });
          refresh();
        };
      });
    }
    if (sEl) {
      sEl.innerHTML = STYLE_OPTIONS.map(
        (s) => `
        <button class="option-btn ${me.styleVote === s.id ? "selected" : ""}" data-style="${s.id}">
          <span class="option-title">${escapeHtml(s.label)}</span>
        </button>`
      ).join("");
      sEl.querySelectorAll("button").forEach((btn) => {
        btn.onclick = async () => {
          await apiPost({ action: "vote_rules", playerId, style: btn.dataset.style });
          refresh();
        };
      });
    }
  }
}

async function refresh() {
  // Si una consulta tarda, no iniciar otra encima: se encola una sola actualización.
  if (refreshRunning) {
    refreshQueued = true;
    return;
  }

  refreshRunning = true;
  try {
    const data = await apiGet();
    lastData = data;
    const phase = data.state.phase || "lobby";
    const phaseObj = PHASES.find((p) => p.id === phase);
    statusEl.textContent = `${phaseObj ? phaseObj.label : phase} • ${data.players.length} conectados`;

    if (!playerName) {
      if (currentPhase !== "login") {
        currentPhase = "login";
        renderLogin();
      }
      return;
    }

    const me = getMe(data.players);
    if (!me) {
      await joinGame(playerName);
      return;
    }

    if (currentPhase !== phase) {
      currentPhase = phase;
      renderPhase(phase, data);
    } else {
      updateDynamicLists(phase, data, me, computeResults(data.players));
    }
  } catch (err) {
    statusEl.textContent = "Reconectando...";
  } finally {
    refreshRunning = false;
    if (refreshQueued) {
      refreshQueued = false;
      void refresh();
    }
  }
}

// Consulta cada ~5 segundos (con variación aleatoria) y deja de consultar
// cuando la pestaña está en segundo plano.
function schedulePoll() {
  clearTimeout(pollTimer);
  if (document.hidden) return;

  const delay = 3500 + Math.floor(Math.random() * 1000);
  pollTimer = setTimeout(async () => {
    await refresh();
    schedulePoll();
  }, delay);
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearTimeout(pollTimer);
    pollTimer = null;
  } else {
    void refresh();
    schedulePoll();
  }
});

void refresh();
schedulePoll();