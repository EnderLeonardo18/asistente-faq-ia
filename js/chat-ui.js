/**
 * Gestiona el renderizado seguro de mensajes en el chat: formato Markdown ligero,
 * revelado progresivo (typewriter por fragmentos), tarjetas de código con botón copiar
 * y resaltado básico sin dependencias externas ni XSS, además de contadores y estados.
 */
class ChatUi {
  constructor(domElements) {
    this.dom = domElements;
    this.bindCodeCopy();
  }

  /**
   * Delega el evento de copiar al contenedor de mensajes para soportar bloques dinámicos.
   */
  bindCodeCopy() {
    this.dom.chatMessages.addEventListener("click", async (event) => {
      const btn = event.target.closest(".code-copy-btn");
      if (!btn) return;

      const card = btn.closest(".code-card");
      const codeEl = card?.querySelector("code");
      if (!codeEl) return;

      try {
        await navigator.clipboard.writeText(codeEl.textContent || "");
        const prev = btn.textContent;
        btn.textContent = "Copiado";
        btn.classList.add("is-copied");
        setTimeout(() => {
          btn.textContent = prev;
          btn.classList.remove("is-copied");
        }, 1600);
      } catch {
        btn.textContent = "Error";
      }
    });
  }

  /**
   * Crea y anexa una burbuja al historial desplazando el scroll al final.
   */
  appendBubble(role, text) {
    const bubble = document.createElement("div");
    bubble.className = `bubble bubble--${role}`;
    this.setBubbleContent(bubble, role, text);
    this.dom.chatMessages.appendChild(bubble);
    this.dom.chatMessages.scrollTop = this.dom.chatMessages.scrollHeight;
    return bubble;
  }

  /**
   * Actualiza el contenido de una burbuja: texto plano para usuario/error o Markdown para el modelo.
   */
  setBubbleContent(bubble, role, text) {
    bubble.classList.toggle("bubble--rich", role === "model");
    if (role !== "model") {
      bubble.textContent = text;
      return;
    }
    bubble.innerHTML = ChatUi.formatModelMarkdown(text);
  }

  /**
   * Revela la respuesta del modelo de forma progresiva en texto plano para evitar
   * romper etiquetas HTML a mitad de animación, y al terminar monta el Markdown completo.
   */
  revealModelReply(bubble, fullText, { chunkSize = 18, delayMs = 14 } = {}) {
    const text = String(fullText || "");
    if (text.length < 140) {
      this.setBubbleContent(bubble, "model", text);
      this.dom.chatMessages.scrollTop = this.dom.chatMessages.scrollHeight;
      return Promise.resolve();
    }

    bubble.classList.remove("bubble--rich");
    bubble.classList.add("bubble--streaming");
    bubble.textContent = "";

    return new Promise((resolve) => {
      let index = 0;

      const step = () => {
        index = Math.min(text.length, index + chunkSize);
        bubble.textContent = text.slice(0, index);
        this.dom.chatMessages.scrollTop = this.dom.chatMessages.scrollHeight;

        if (index < text.length) {
          setTimeout(step, delayMs);
        } else {
          bubble.classList.remove("bubble--streaming");
          this.setBubbleContent(bubble, "model", text);
          this.dom.chatMessages.scrollTop = this.dom.chatMessages.scrollHeight;
          resolve();
        }
      };

      step();
    });
  }

  /**
   * Escapa caracteres HTML especiales para prevenir inyección XSS.
   */
  static escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /**
   * Aplica resaltado léxico ligero y envuelve el código en una tarjeta con botón copiar.
   */
  static highlightCode(code, lang = "") {
    const safe = ChatUi.escapeHtml(code);
    const tokens = [];
    const stash = (cls, match) => {
      const id = `@@TOK${tokens.length}@@`;
      tokens.push(`<span class="tok-${cls}">${match}</span>`);
      return id;
    };

    const tokenized = safe
      .replace(/(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)/g, (m) => stash("com", m))
      .replace(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/g, (m) =>
        stash("str", m)
      )
      .replace(
        /\b(class|public|private|protected|static|void|final|fun|val|var|object|interface|return|if|else|when|for|while|do|new|import|package|try|catch|finally|throw|const|let|async|await|export|default|true|false|null)\b/g,
        (m) => stash("kw", m)
      )
      .replace(/\b\d+(?:\.\d+)?\b/g, (m) => stash("num", m));

    const highlighted = tokenized.replace(/@@TOK(\d+)@@/g, (_, idx) => tokens[Number(idx)]);
    const cleanLang = ChatUi.escapeHtml((lang || "code").toLowerCase());

    return `
      <div class="code-card">
        <div class="code-header">
          <span class="code-lang">${cleanLang}</span>
          <button type="button" class="code-copy-btn">Copiar</button>
        </div>
        <pre class="code-pre"><code>${highlighted}</code></pre>
      </div>
    `;
  }

  /**
   * Formatea negritas y código en línea de forma segura.
   */
  static formatInline(text) {
    return ChatUi.escapeHtml(text)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
  }

  /**
   * Convierte un subconjunto de Markdown (encabezados, listas, citas, separadores y bloques) a HTML.
   */
  static formatModelMarkdown(rawText) {
    const blocks = [];
    const normalized = String(rawText).replace(/\r\n/g, "\n");

    const withPlaceholders = normalized.replace(
      /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g,
      (_, lang, code) => {
        const token = `@@CODE_${blocks.length}@@`;
        blocks.push(ChatUi.highlightCode(code.replace(/\n$/, ""), lang));
        return token;
      }
    );

    const lines = withPlaceholders.split("\n");
    const htmlParts = [];
    let inUl = false;
    let inOl = false;

    const closeLists = () => {
      if (inUl) {
        htmlParts.push("</ul>");
        inUl = false;
      }
      if (inOl) {
        htmlParts.push("</ol>");
        inOl = false;
      }
    };

    for (const line of lines) {
      const trimmed = line.trim();

      const codeMatch = trimmed.match(/^@@CODE_(\d+)@@$/);
      if (codeMatch) {
        closeLists();
        htmlParts.push(blocks[Number(codeMatch[1])] || "");
        continue;
      }

      if (!trimmed) {
        closeLists();
        continue;
      }

      if (/^---+$/.test(trimmed)) {
        closeLists();
        htmlParts.push('<hr class="md-hr" />');
        continue;
      }

      if (trimmed.startsWith("> ")) {
        closeLists();
        htmlParts.push(
          `<blockquote class="md-quote">${ChatUi.formatInline(trimmed.slice(2))}</blockquote>`
        );
        continue;
      }

      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        closeLists();
        const level = Math.min(4, headingMatch[1].length + 1);
        htmlParts.push(
          `<h${level} class="md-heading">${ChatUi.formatInline(headingMatch[2])}</h${level}>`
        );
        continue;
      }

      const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
      if (ulMatch) {
        if (inOl) {
          htmlParts.push("</ol>");
          inOl = false;
        }
        if (!inUl) {
          htmlParts.push('<ul class="md-list">');
          inUl = true;
        }
        htmlParts.push(`<li>${ChatUi.formatInline(ulMatch[1])}</li>`);
        continue;
      }

      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (inUl) {
          htmlParts.push("</ul>");
          inUl = false;
        }
        if (!inOl) {
          htmlParts.push('<ol class="md-list md-list--ordered">');
          inOl = true;
        }
        htmlParts.push(`<li>${ChatUi.formatInline(olMatch[1])}</li>`);
        continue;
      }

      closeLists();
      htmlParts.push(`<p class="md-p">${ChatUi.formatInline(line)}</p>`);
    }

    closeLists();
    return htmlParts.join("");
  }

  /**
   * Limpia todas las burbujas del contenedor de mensajes.
   */
  clearMessages() {
    this.dom.chatMessages.innerHTML = "";
  }

  /**
   * Actualiza los badges de preguntas y caracteres restantes, resaltando el aviso final.
   */
  updateCounters({ remainingTurns, remainingChars }) {
    this.dom.turnsCounter.textContent =
      remainingTurns === 1
        ? "1 pregunta restante"
        : `${remainingTurns} preguntas restantes`;

    this.dom.turnsCounter.classList.toggle("counter-badge--warn", remainingTurns <= 1);

    this.dom.charsCounter.textContent = `${remainingChars} caracteres restantes`;
    this.dom.charsCounter.classList.toggle("counter-badge--warn", remainingChars <= 40);
  }

  /**
   * Aplica estados disabled, placeholders y texto del botón según términos, carga o límite.
   */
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