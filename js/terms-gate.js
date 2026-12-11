/**
 * Controla la aceptación de términos y aviso de no enviar datos sensibles
 * dentro de la sesión actual del navegador.
 */
class TermsGate {
  constructor(storageKey = "assistant_terms_accepted") {
    this.storageKey = storageKey;
    this.accepted = sessionStorage.getItem(this.storageKey) === "true";
  }

  isAccepted() {
    return this.accepted;
  }

  setAccepted(value) {
    this.accepted = Boolean(value);
    if (this.accepted) {
      sessionStorage.setItem(this.storageKey, "true");
    } else {
      sessionStorage.removeItem(this.storageKey);
    }
  }
}