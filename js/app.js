/**
 * Coordina el flujo de la aplicación uniendo reglas, cliente de IA,
 * exportación e interfaz.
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

  init() {
    this.dom.termsCheckbox.checked = this.termsGate.isAccepted();
    this.bindEvents();
    this.startFreshConversation(
      "Hola. Soy tu asistente de preguntas frecuentes. Acepta las condiciones y haz tu consulta."
    );
    this.syncUi();
  }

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

  startFreshConversation(welcomeMessage) {
    this.apiContents = [];
    this.exportLog = [];
    this.guard.resetTurns();
    this.ui.clearMessages();
    this.ui.clearInput();

    this.ui.appendBubble("model", welcomeMessage);
    this.exportLog.push({ role: "model", text: welcomeMessage });
  }

  handleNewChat() {
    if (!this.termsGate.isAccepted() || this.isBusy) return;
    this.startFreshConversation(
      "Nueva conversación iniciada. Tienes 5 preguntas disponibles."
    );
    this.syncUi();
    this.ui.focusInput();
  }

  handleExportChat() {
    const exported = this.exporter.downloadConversation(this.exportLog);
    if (!exported) {
      this.ui.appendBubble("error", "No hay mensajes para exportar todavía.");
    }
  }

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
      // const replyText = await this.aiClient.sendConversation(nextContents);
      // pendingBubble.textContent = replyText;

      const replyText = await this.aiClient.sendConversation(nextContents);
      this.ui.setBubbleContent(pendingBubble, "model", replyText);
      this.dom.chatMessages.scrollTop = this.dom.chatMessages.scrollHeight;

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
      this.ui.appendBubble("error", `No se pudo obtener respuesta: ${error.message}`);
    } finally {
      this.isBusy = false;
      this.syncUi();
      this.ui.focusInput();
    }
  }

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