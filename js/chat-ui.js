/**
 * Gestiona el renderizado seguro de mensajes, contadores en reversa
 * y estados de la interfaz del asistente.
 */
class ChatUi {
  constructor(domElements) {
    this.dom = domElements;
  }

  appendBubble(role, text) {
    const bubble = document.createElement("div");
    bubble.className = `bubble bubble--${role}`;
    bubble.textContent = text;
    this.dom.chatMessages.appendChild(bubble);
    this.dom.chatMessages.scrollTop = this.dom.chatMessages.scrollHeight;
    return bubble;
  }

  clearMessages() {
    this.dom.chatMessages.innerHTML = "";
  }

  updateCounters({ remainingTurns, remainingChars }) {
    this.dom.turnsCounter.textContent =
      remainingTurns === 1
        ? "1 pregunta restante"
        : `${remainingTurns} preguntas restantes`;

    this.dom.turnsCounter.classList.toggle("counter-badge--warn", remainingTurns <= 1);

    this.dom.charsCounter.textContent = `${remainingChars} caracteres restantes`;
    this.dom.charsCounter.classList.toggle("counter-badge--warn", remainingChars <= 40);
  }

  applyAccessState({ termsAccepted, isBusy, limitReached, hasMessages }) {
    const canInteract = termsAccepted && !isBusy && !limitReached;

    this.dom.questionInput.disabled = !canInteract;
    this.dom.sendBtn.disabled = !canInteract;
    this.dom.newChatBtn.disabled = !termsAccepted || isBusy;
    this.dom.exportChatBtn.disabled = isBusy || !hasMessages;

    if (!termsAccepted) {
      this.dom.questionInput.placeholder =
        "Acepta las condiciones arriba para habilitar el envío...";
    } else if (limitReached) {
      this.dom.questionInput.placeholder =
        "Límite de preguntas alcanzado. Usa 'Nueva charla' para iniciar otro hilo.";
    } else {
      this.dom.questionInput.placeholder = "Escribe tu pregunta aquí...";
    }

    this.dom.sendBtn.textContent = isBusy ? "Enviando..." : "Enviar";
  }

  clearInput() {
    this.dom.questionInput.value = "";
  }

  getInputValue() {
    return this.dom.questionInput.value;
  }

  focusInput() {
    if (!this.dom.questionInput.disabled) {
      this.dom.questionInput.focus();
    }
  }
}