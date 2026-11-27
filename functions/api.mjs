import { getStore } from "@netlify/blobs";

const HOST_PIN = "1234";

export default async (req) => {
  const store = getStore("clase-diseno-juego");

  const jsonResponse = (data, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      }
    });

  try {
    if (req.method === "GET") {
      const state = (await store.get("state", { type: "json" })) || {
        phase: "lobby"
      };

      const { blobs } = await store.list({ prefix: "player_" });
      const players = (
        await Promise.all(
          blobs.map((b) => store.get(b.key, { type: "json" }))
        )
      ).filter(Boolean);

      players.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
      return jsonResponse({ state, players });
    }

    if (req.method === "POST") {
      const body = await req.json();
      const { action } = body;

      if (action === "join") {
        const { playerId, name } = body;
        if (!playerId || !name) return jsonResponse({ error: "Faltan datos" }, 400);

        const existing = (await store.get(`player_${playerId}`, { type: "json" })) || {};
        const player = {
          id: playerId,
          name: name.trim().slice(0, 25),
          proposedTopic: existing.proposedTopic || "",
          topicVote: existing.topicVote || "",
          mechanicVote: existing.mechanicVote || "",
          roundsVote: existing.roundsVote || "",
          styleVote: existing.styleVote || "",
          question: existing.question || null,
          joinedAt: existing.joinedAt || Date.now()
        };
        await store.setJSON(`player_${playerId}`, player);
        return jsonResponse({ ok: true, player });
      }

      if (action === "propose_topic") {
        const { playerId, topic } = body;
        const player = await store.get(`player_${playerId}`, { type: "json" });
        if (!player) return jsonResponse({ error: "Jugador no encontrado" }, 404);

        const cleanTopic = (topic || "").trim().slice(0, 40);
        player.proposedTopic = cleanTopic;
        if (cleanTopic && !player.topicVote) {
          player.topicVote = cleanTopic;
        }
        await store.setJSON(`player_${playerId}`, player);
        return jsonResponse({ ok: true });
      }

      if (action === "vote_topic") {
        const { playerId, topic } = body;
        const player = await store.get(`player_${playerId}`, { type: "json" });
        if (!player) return jsonResponse({ error: "Jugador no encontrado" }, 404);

        player.topicVote = (topic || "").trim();
        await store.setJSON(`player_${playerId}`, player);
        return jsonResponse({ ok: true });
      }

      if (action === "vote_mechanic") {
        const { playerId, mechanic } = body;
        const player = await store.get(`player_${playerId}`, { type: "json" });
        if (!player) return jsonResponse({ error: "Jugador no encontrado" }, 404);

        player.mechanicVote = mechanic;
        await store.setJSON(`player_${playerId}`, player);
        return jsonResponse({ ok: true });
      }

      if (action === "vote_rules") {
        const { playerId, rounds, style } = body;
        const player = await store.get(`player_${playerId}`, { type: "json" });
        if (!player) return jsonResponse({ error: "Jugador no encontrado" }, 404);

        if (rounds) player.roundsVote = rounds;
        if (style) player.styleVote = style;
        await store.setJSON(`player_${playerId}`, player);
        return jsonResponse({ ok: true });
      }

      if (action === "submit_question") {
        const { playerId, question } = body;
        const player = await store.get(`player_${playerId}`, { type: "json" });
        if (!player) return jsonResponse({ error: "Jugador no encontrado" }, 404);

        player.question = {
          text: (question.text || "").trim().slice(0, 180),
          correct: (question.correct || "").trim().slice(0, 80),
          wrong1: (question.wrong1 || "").trim().slice(0, 80),
          wrong2: (question.wrong2 || "").trim().slice(0, 80)
        };
        await store.setJSON(`player_${playerId}`, player);
        return jsonResponse({ ok: true });
      }

      // Acciones del Anfitrión
      if (action.startsWith("host_")) {
        if (body.pin !== HOST_PIN) {
          return jsonResponse({ error: "PIN incorrecto" }, 403);
        }

        if (action === "host_phase") {
          await store.setJSON("state", { phase: body.phase });
          return jsonResponse({ ok: true });
        }

        if (action === "host_delete_question") {
          const player = await store.get(`player_${body.playerId}`, { type: "json" });
          if (player) {
            player.question = null;
            await store.setJSON(`player_${body.playerId}`, player);
          }
          return jsonResponse({ ok: true });
        }

        if (action === "host_reset") {
          const { blobs } = await store.list({ prefix: "player_" });
          await Promise.all(blobs.map((b) => store.delete(b.key)));
          await store.setJSON("state", { phase: "lobby" });
          return jsonResponse({ ok: true });
        }
      }

      return jsonResponse({ error: "Acción no válida" }, 400);
    }

    return jsonResponse({ error: "Método no permitido" }, 405);
  } catch (err) {
    return jsonResponse({ error: err.message }, 500);
  }
};