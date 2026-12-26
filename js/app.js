/**
 * Coordina el flujo principal del Asistente FAQ: conecta validación de turnos/caracteres,
 * aceptación de términos, cliente de IA (/api/chat), exportación Markdown e interfaz.
 */
class AssistantApp {
  constructor({ termsGate, guard, aiClient, exporter, ui, dom }) {
    this.termsGate = termsGate;
    this.guard = guard;
    this.aiClient = aiClient;
    this.exporter = exporter;
    this.ui = ui;
    this.dom = dom;

    this.apiContents = [];
    this.exportLog = [];
    this.isBusy = false;
  }

  /**
   * Inicializa la sesión, restaura términos, enlaza eventos y pinta el saludo.
   */
  init() {
    this.dom.termsCheckbox.checked = this.termsGate.isAccepted();
    this.bindEvents();
    this.startFreshConversation(
      "Hola. Soy tu asistente de preguntas frecuentes. Acepta las condiciones y haz tu consulta."
    );
    this.syncUi();
  }

  /**
   * Registra los listeners del formulario, contadores, botones y atajo Enter para enviar.
   */
  bindEvents() {
    this.dom.termsCheckbox.addEventListener("change", (event) => {
      this.termsGate.setAccepted(event.target.checked);
      this.syncUi();
      if (this.termsGate.isAccepted()) {
        this.ui.focusInput();
      }
    });

    this.dom.questionInput.addEventListener("input", () => {
      this.syncUi();
    });

    this.dom.questionInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        this.dom.chatForm.requestSubmit();
      }
    });

    this.dom.chatForm.addEventListener("submit", (event) => this.handleSubmit(event));
    this.dom.newChatBtn.addEventListener("click", () => this.handleNewChat());
    this.dom.exportChatBtn.addEventListener("click", () => this.handleExportChat());
  }

  /**
   * Reinicia el historial en memoria, contadores y burbujas para una conversación limpia.
   */
  startFreshConversation(welcomeMessage) {
    this.apiContents = [];
    this.exportLog = [];
    this.guard.resetTurns();
    this.ui.clearMessages();
    this.ui.clearInput();

    this.ui.appendBubble("model", welcomeMessage);
    this.exportLog.push({ role: "model", text: welcomeMessage });
  }

  /**
   * Inicia una nueva charla si los términos están aceptados y no hay envío en curso.
   */
  handleNewChat() {
    if (!this.termsGate.isAccepted() || this.isBusy) return;
    this.startFreshConversation(
      "Nueva conversación iniciada. Tienes 5 preguntas disponibles."
    );
    this.syncUi();
    this.ui.focusInput();
  }

  /**
   * Descarga el historial actual como archivo Markdown (.md).
   */
  handleExportChat() {
    const exported = this.exporter.downloadConversation(this.exportLog);
    if (!exported) {
      this.ui.appendBubble("error", "No hay mensajes para exportar todavía.");
    }
  }

  /**
   * Valida la pregunta, consulta /api/chat, revela la respuesta de forma progresiva
   * y actualiza el historial de exportación y turnos restantes.
   */
  async handleSubmit(event) {
    event.preventDefault();

    if (this.isBusy || !this.termsGate.isAccepted()) return;

    const validation = this.guard.validateQuestion(this.ui.getInputValue());
    if (!validation.ok) {
      this.ui.appendBubble("error", validation.message);
      this.syncUi();
      return;
    }

    const questionText = validation.text;
    this.isBusy = true;
    this.ui.appendBubble("user", questionText);
    this.ui.clearInput();
    this.syncUi();

    const nextContents = [
      ...this.apiContents,
      { role: "user", parts: [{ text: questionText }] }
    ];

    const pendingBubble = this.ui.appendBubble("model", "Pensando...");

    try {
      const replyText = await this.aiClient.sendConversation(nextContents);
      // Revela el texto de forma progresiva antes de aplicar el formateo enriquecido final
      await this.ui.revealModelReply(pendingBubble, replyText);

      this.apiContents.push(
        { role: "user", parts: [{ text: questionText }] },
        { role: "model", parts: [{ text: replyText }] }
      );
      this.exportLog.push(
        { role: "user", text: questionText },
        { role: "model", text: replyText }
      );

      this.guard.consumeTurn();
    } catch (error) {
      pendingBubble.remove();
      const friendlyMessage =
        error?.message || "No se pudo completar la consulta. Inténtalo de nuevo.";
      this.ui.appendBubble("error", friendlyMessage);
    } finally {
      this.isBusy = false;
      this.syncUi();
      this.ui.focusInput();
    }
  }

  /**
   * Sincroniza contadores en reversa y estados habilitados/deshabilitados de la UI.
   */
  syncUi() {
    this.ui.updateCounters({
      remainingTurns: this.guard.getRemainingTurns(),
      remainingChars: this.guard.getRemainingChars(this.ui.getInputValue())
    });

    this.ui.applyAccessState({
      termsAccepted: this.termsGate.isAccepted(),
      isBusy: this.isBusy,
      limitReached: this.guard.isLimitReached(),
      hasMessages: this.exportLog.length > 0
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const dom = {
    termsCheckbox: document.getElementById("accept-terms-checkbox"),
    turnsCounter: document.getElementById("turns-counter"),
    charsCounter: document.getElementById("chars-counter"),
    chatMessages: document.getElementById("chat-messages"),
    chatForm: document.getElementById("chat-form"),
    questionInput: document.getElementById("question-input"),
    sendBtn: document.getElementById("send-btn"),
    newChatBtn: document.getElementById("new-chat-btn"),
    exportChatBtn: document.getElementById("export-chat-btn")
  };

  // Instrucción orientativa (el corte real lo impone maxOutputTokens en api/chat.js)
  const SYSTEM_INSTRUCTION =
    "Eres un asistente de preguntas frecuentes (FAQ). Responde en español de forma breve, clara y estructurada. Mantén cada respuesta concisa para que no supere unos 2080 tokens (si falta contexto, pide una aclaración corta antes de responder).";

  const app = new AssistantApp({
    termsGate: new TermsGate(),
    guard: new ConversationGuard({ maxTurns: 5, maxChars: 400 }),
    aiClient: new AiClient({
      endpoint: "/api/chat",
      systemInstruction: SYSTEM_INSTRUCTION,
      timeoutMs: 30000
    }),
    exporter: new ChatExporter("conversacion-faq"),
    ui: new ChatUi(dom),
    dom
  });

  app.init();
});