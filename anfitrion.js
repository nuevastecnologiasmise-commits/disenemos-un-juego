let hostPin = sessionStorage.getItem("host_pin") || "";
let hostRefreshRunning = false;
let hostRefreshQueued = false;
let hostPollTimer = null;

const pinScreen = document.getElementById("pin-screen");
const hostPanel = document.getElementById("host-panel");
const statusEl = document.getElementById("host-status");

let currentPlayersForPrompt = [];
let selectedPromptMode = "individual";

function updatePromptOutput() {
  const promptBox = document.getElementById("prompt-output");
  if (!promptBox) return;
  promptBox.value = selectedPromptMode === "cooperative"
    ? buildOnlinePrompt(currentPlayersForPrompt)
    : buildPrompt(currentPlayersForPrompt);

  const individualBtn = document.getElementById("individual-prompt-btn");
  const cooperativeBtn = document.getElementById("cooperative-prompt-btn");
  const copyBtn = document.getElementById("copy-prompt-btn");
  const help = document.getElementById("prompt-help");

  individualBtn.className = `${selectedPromptMode === "individual" ? "btn-primary" : "btn-secondary"} prompt-mode-btn`;
  cooperativeBtn.className = `${selectedPromptMode === "cooperative" ? "btn-primary" : "btn-secondary"} prompt-mode-btn`;
  individualBtn.setAttribute("aria-pressed", String(selectedPromptMode === "individual"));
  cooperativeBtn.setAttribute("aria-pressed", String(selectedPromptMode === "cooperative"));

  if (selectedPromptMode === "cooperative") {
    copyBtn.textContent = "Copiar prompt online cooperativo";
    help.textContent = "Proyecto con varios archivos: sala compartida, puntaje de toda la clase y avance de ronda controlado por el docente. Se publica completo en GitHub + Netlify; no alcanza con subir solo un HTML.";
  } else {
    copyBtn.textContent = "Copiar prompt individual";
    help.textContent = "Un único archivo HTML. Cada alumno juega individualmente desde su dispositivo.";
  }
}

document.getElementById("individual-prompt-btn").addEventListener("click", () => {
  selectedPromptMode = "individual";
  updatePromptOutput();
});

document.getElementById("cooperative-prompt-btn").addEventListener("click", () => {
  selectedPromptMode = "cooperative";
  updatePromptOutput();
});

function unlockPanel(pin) {
  hostPin = pin;
  sessionStorage.setItem("host_pin", pin);
  pinScreen.style.display = "none";
  hostPanel.style.display = "block";
  void refreshHost();
  scheduleHostPoll();
}

document.getElementById("pin-btn").onclick = () => {
  unlockPanel(document.getElementById("pin-input").value.trim());
};

if (hostPin) {
  unlockPanel(hostPin);
}

updatePromptOutput();

function renderBars(containerId, entries, totalPlayers, labelMapper = (x) => x) {
  const el = document.getElementById(containerId);
  if (!entries || entries.length === 0) {
    el.innerHTML = `<p class="muted">Sin votos todavía.</p>`;
    return;
  }
  const max = Math.max(...entries.map((e) => e[1]), 1);
  el.innerHTML = entries
    .map(([key, count]) => {
      const pct = Math.round((count / max) * 100);
      return `
        <div class="bar-row">
          <div class="bar-label">
            <span>${escapeHtml(labelMapper(key))}</span>
            <strong>${count}</strong>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

async function setPhase(phase) {
  const res = await apiPost({ action: "host_phase", pin: hostPin, phase });
  if (res.error) {
    alert(res.error);
    sessionStorage.removeItem("host_pin");
    location.reload();
    return;
  }
  refreshHost();
}

async function deleteQuestion(playerId) {
  await apiPost({ action: "host_delete_question", pin: hostPin, playerId });
  refreshHost();
}

document.getElementById("copy-prompt-btn").onclick = async () => {
  const text = document.getElementById("prompt-output").value;
  await navigator.clipboard.writeText(text);
  const fb = document.getElementById("copy-feedback");
  fb.textContent = selectedPromptMode === "cooperative"
    ? "✓ Prompt avanzado copiado. Pegalo en la IA y pedile que entregue todos los archivos, no solo el HTML."
    : "✓ Prompt individual copiado. Ya podés pegarlo en Claude.";
  setTimeout(() => (fb.textContent = ""), 4000);
};

document.getElementById("reset-btn").onclick = async () => {
  if (!confirm("¿Seguro que querés borrar todos los jugadores, votos y preguntas para empezar de cero?")) {
    return;
  }
  await apiPost({ action: "host_reset", pin: hostPin });
  refreshHost();
};

async function refreshHost() {
  if (!hostPin) return;
  if (hostRefreshRunning) {
    hostRefreshQueued = true;
    return;
  }

  hostRefreshRunning = true;
  try {
    const data = await apiGet();
    const currentPhase = data.state.phase || "lobby";
    const results = computeResults(data.players);

    statusEl.textContent = `Fase actual: ${currentPhase.toUpperCase()}`;

    // Stepper
    const stepperEl = document.getElementById("phase-stepper");
    stepperEl.innerHTML = PHASES.map(
      (p) => `
      <button class="step-btn ${p.id === currentPhase ? "active" : ""}" data-phase="${p.id}">
        ${p.label}
      </button>
    `
    ).join("");
    stepperEl.querySelectorAll("button").forEach((btn) => {
      btn.onclick = () => setPhase(btn.dataset.phase);
    });

    // Players
    document.getElementById("player-count").textContent = data.players.length;
    document.getElementById("host-players").innerHTML =
      data.players.length > 0
        ? data.players
            .map(
              (p) =>
                `<span class="pill">${escapeHtml(p.name)} ${p.question ? "✅" : ""}</span>`
            )
            .join("")
        : `<span class="muted">Nadie conectado todavía...</span>`;

    // Winners
    document.getElementById("win-topic").textContent = results.winningTopic;
    document.getElementById("win-mechanic").textContent = results.winningMechanic.name;
    document.getElementById("win-rounds").textContent = `${results.winningRounds} preguntas`;
    document.getElementById("win-style").textContent = results.winningStyle.label;

    // Charts
    renderBars("chart-topic", results.topicRanking, data.players.length);
    renderBars("chart-mechanic", results.mechanicRanking, data.players.length, (id) => {
      return MECHANICS.find((m) => m.id === id)?.name || id;
    });

    // Questions
    const qPlayers = data.players.filter((p) => p.question && p.question.text);
    document.getElementById("q-count").textContent = qPlayers.length;
    const qListEl = document.getElementById("questions-list");
    qListEl.innerHTML =
      qPlayers.length > 0
        ? qPlayers
            .map(
              (p) => `
            <div class="q-item">
              <div>
                <strong>${escapeHtml(p.name)}:</strong> ${escapeHtml(p.question.text)}<br/>
                <span class="muted">✅ ${escapeHtml(p.question.correct)} | ❌ ${escapeHtml(
                p.question.wrong1
              )}, ${escapeHtml(p.question.wrong2)}</span>
              </div>
              <button class="btn-danger" data-del="${p.id}">Borrar</button>
            </div>
          `
            )
            .join("")
        : `<p class="muted">Todavía no enviaron preguntas.</p>`;

    qListEl.querySelectorAll("button").forEach((btn) => {
      btn.onclick = () => deleteQuestion(btn.dataset.del);
    });

    // Prompt (solo actualizar si no está seleccionado por el usuario)
    currentPlayersForPrompt = data.players;
    const promptBox = document.getElementById("prompt-output");
    if (document.activeElement !== promptBox) {
      updatePromptOutput();
    }
  } catch (err) {
    statusEl.textContent = "Error de conexión";
  } finally {
    hostRefreshRunning = false;
    if (hostRefreshQueued) {
      hostRefreshQueued = false;
      void refreshHost();
    }
  }
}

// El panel docente no necesita consultar varias veces por segundo.
function scheduleHostPoll() {
  clearTimeout(hostPollTimer);
  if (!hostPin || document.hidden) return;

  const delay = 3500 + Math.floor(Math.random() * 1000);
  hostPollTimer = setTimeout(async () => {
    await refreshHost();
    scheduleHostPoll();
  }, delay);
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearTimeout(hostPollTimer);
    hostPollTimer = null;
  } else if (hostPin) {
    void refreshHost();
    scheduleHostPoll();
  }
});

scheduleHostPoll();