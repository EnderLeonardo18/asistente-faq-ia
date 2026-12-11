/**
 * Cliente asíncrono para enviar el historial de la conversación al endpoint
 * del servidor (/api/chat) con control de tiempo de espera.
 */
class AiClient {
  constructor({
    endpoint = "/api/chat",
    systemInstruction = "",
    timeoutMs = 20000
  } = {}) {
    this.endpoint = endpoint;
    this.systemInstruction = systemInstruction;
    this.timeoutMs = timeoutMs;
  }

  async sendConversation(contents) {
    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents,
          systemInstruction: this.systemInstruction
        })
      });

      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        const errorMsg = payload?.error || `Error de red (HTTP ${response.status}).`;
        throw new Error(errorMsg);
      }

      const reply = typeof payload?.reply === "string" ? payload.reply.trim() : "";
      if (!reply) {
        throw new Error("El servicio no devolvió una respuesta válida.");
      }

      return reply;
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error("La consulta tardó demasiado y se canceló por tiempo de espera.");
      }
      throw error;
    } finally {
      clearTimeout(timerId);
    }
  }
}