/**
 * Exporta el historial de la conversación como archivo Markdown (.md)
 * directamente desde el navegador.
 */
class ChatExporter {
  constructor(filePrefix = "conversacion-faq") {
    this.filePrefix = filePrefix;
  }

  buildMarkdown(messages) {
    const timestamp = new Date().toISOString();
    const lines = [
      "# Conversación — Asistente FAQ",
      `Fecha de exportación: ${timestamp}`,
      ""
    ];

    messages.forEach((item) => {
      const label = item.role === "user" ? "Usuario" : "Asistente";
      lines.push(`**${label}:** ${item.text}`);
      lines.push("");
    });

    return lines.join("\n");
  }

  downloadConversation(messages) {
    if (!Array.isArray(messages) || messages.length === 0) {
      return false;
    }

    const markdown = this.buildMarkdown(messages);
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);

    const anchor = document.createElement("a");
    const dateStamp = new Date().toISOString().slice(0, 10);
    anchor.href = url;
    anchor.download = `${this.filePrefix}-${dateStamp}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }
}