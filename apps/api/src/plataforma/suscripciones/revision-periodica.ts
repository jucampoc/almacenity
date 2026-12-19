export const ESPERA_PRIMERA_REVISION_MS = 60 * 1000;
export const INTERVALO_REVISION_MS = 60 * 60 * 1000;

export abstract class RevisionPeriodica {
  private primera: NodeJS.Timeout | null = null;
  private periodica: NodeJS.Timeout | null = null;
  private enCurso: Promise<number> | null = null;

  protected abstract ejecutar(): Promise<number>;

  protected programar(): void {
    const revisar = this.revisar.bind(this);
    function ejecutar() {
      void revisar();
    }
    this.primera = setTimeout(ejecutar, ESPERA_PRIMERA_REVISION_MS);
    this.primera.unref();
    this.periodica = setInterval(ejecutar, INTERVALO_REVISION_MS);
    this.periodica.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.primera) {
      clearTimeout(this.primera);
      this.primera = null;
    }
    if (this.periodica) {
      clearInterval(this.periodica);
      this.periodica = null;
    }
    await this.enCurso;
  }

  async revisar(): Promise<number> {
    if (this.enCurso) {
      return this.enCurso;
    }
    this.enCurso = this.ejecutar();
    try {
      return await this.enCurso;
    } finally {
      this.enCurso = null;
    }
  }
}
