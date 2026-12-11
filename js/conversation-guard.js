/**
 * Valida mensajes y mantiene los contadores en reversa para preguntas
 * y caracteres por conversación.
 */
class ConversationGuard {
  constructor({ maxTurns = 5, maxChars = 400 } = {}) {
    this.maxTurns = maxTurns;
    this.maxChars = maxChars;
    this.turnsUsed = 0;
  }

  getRemainingTurns() {
    return Math.max(0, this.maxTurns - this.turnsUsed);
  }

  getRemainingChars(currentText = "") {
    const length = typeof currentText === "string" ? currentText.length : 0;
    return Math.max(0, this.maxChars - length);
  }

  isLimitReached() {
    return this.turnsUsed >= this.maxTurns;
  }

  validateQuestion(rawText) {
    const text = typeof rawText === "string" ? rawText.trim() : "";

    if (!text) {
      return { ok: false, message: "Escribe una pregunta antes de enviar." };
    }

    if (this.isLimitReached()) {
      return {
        ok: false,
        message: `Llegaste al límite de ${this.maxTurns} preguntas en esta conversación.`
      };
    }

    if (text.length > this.maxChars) {
      return {
        ok: false,
        message: `La pregunta supera el máximo de ${this.maxChars} caracteres.`
      };
    }

    return { ok: true, text };
  }

  consumeTurn() {
    if (!this.isLimitReached()) {
      this.turnsUsed += 1;
    }
  }

  resetTurns() {
    this.turnsUsed = 0;
  }
}