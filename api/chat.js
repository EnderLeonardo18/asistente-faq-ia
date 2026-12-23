const GEMINI_MODEL = "gemini-3.5-flash-lite";
const MAX_USER_TURNS = 5;
const MAX_CHARS_PER_MESSAGE = 400;
const ALLOWED_ROLES = new Set(["user", "model"]);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método no permitido. Usa POST." });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return res
      .status(500)
      .json({ error: "Falta configurar GEMINI_API_KEY en el servidor." });
  }

  const { contents, systemInstruction } = req.body || {};

  if (!Array.isArray(contents) || contents.length === 0) {
    return res
      .status(400)
      .json({ error: "El historial de conversación es obligatorio." });
  }

  const sanitizedContents = [];
  let userTurnCount = 0;

  for (const item of contents) {
    const role = item?.role;
    const text = item?.parts?.[0]?.text;

    if (!ALLOWED_ROLES.has(role) || typeof text !== "string") {
      return res.status(400).json({ error: "Formato de mensaje inválido." });
    }

    const trimmed = text.trim();
    if (!trimmed) {
      return res.status(400).json({ error: "No se permiten mensajes vacíos." });
    }

    if (role === "user") {
      userTurnCount += 1;
      if (userTurnCount > MAX_USER_TURNS) {
        return res.status(400).json({
          error: `Se superó el límite de ${MAX_USER_TURNS} preguntas por conversación.`
        });
      }
      if (trimmed.length > MAX_CHARS_PER_MESSAGE) {
        return res.status(400).json({
          error: `Cada pregunta debe tener máximo ${MAX_CHARS_PER_MESSAGE} caracteres.`
        });
      }
    }

    sanitizedContents.push({ role, parts: [{ text: trimmed }] });
  }

  const lastTurn = sanitizedContents[sanitizedContents.length - 1];
  if (!lastTurn || lastTurn.role !== "user") {
    return res
      .status(400)
      .json({ error: "El último mensaje debe provenir del usuario." });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

  const requestBody = {
    contents: sanitizedContents,
    generationConfig: {
      temperature: 0.35,
      maxOutputTokens: 2080
    }
  };

  if (typeof systemInstruction === "string" && systemInstruction.trim()) {
    requestBody.system_instruction = {
      parts: [{ text: systemInstruction.trim().slice(0, 800) }]
    };
  }

  try {
    const upstreamResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify(requestBody)
    });

    const data = await upstreamResponse.json().catch(() => ({}));

    if (!upstreamResponse.ok) {
      const upstreamError =
        data?.error?.message || `Error del proveedor de IA (${upstreamResponse.status}).`;
      return res.status(upstreamResponse.status).json({ error: upstreamError });
    }

    const candidate = data?.candidates?.[0];
    const reply = candidate?.content?.parts?.[0]?.text;
    if (!reply || !reply.trim()) {
      return res
        .status(502)
        .json({ error: "El modelo no devolvió contenido de texto." });
    }

    const finishReason = candidate?.finishReason || "STOP";
    const truncated = finishReason === "MAX_TOKENS";
    const finalReply = truncated
      ? `${reply.trim()}\n\n> Aviso: la respuesta alcanzó el límite de tokens. Escribe **"continúa"** para seguir.`
      : reply.trim();

    return res.status(200).json({
      reply: finalReply,
      truncated,
      finishReason
    });
  } catch {
    return res
      .status(500)
      .json({ error: "Error interno al procesar la consulta con la IA." });
  }
}