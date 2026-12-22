import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ALMACENAMIENTO_ARCHIVOS, type AlmacenamientoArchivos } from './almacenamiento-archivos';
import { ArchivosPendientesRepository } from './archivos-pendientes.repository';

export const INTERVALO_LIMPIEZA_ARCHIVOS_MS = 5 * 60_000;
export const LOTE_LIMPIEZA_ARCHIVOS = 100;
export const MENSAJE_LIMPIEZA_FALLIDA =
  'No se pudieron borrar todos los archivos pendientes; se reintentará más tarde.';

@Injectable()
export class LimpiezaArchivosService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly registro = new Logger('LimpiezaArchivos');
  private periodico: NodeJS.Timeout | null = null;
  private enCurso: Promise<void> | null = null;

  constructor(
    private readonly pendientes: ArchivosPendientesRepository,
    @Inject(ALMACENAMIENTO_ARCHIVOS) private readonly almacenamiento: AlmacenamientoArchivos,
  ) {}

  onApplicationBootstrap(): void {
    const procesar = this.procesar.bind(this);
    this.periodico = setInterval(function () {
      void procesar();
    }, INTERVALO_LIMPIEZA_ARCHIVOS_MS);
    this.periodico.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.periodico) {
      clearInterval(this.periodico);
      this.periodico = null;
    }
    await this.enCurso;
  }

  async procesar(): Promise<void> {
    if (!this.enCurso) {
      this.enCurso = this.procesarEmpresas();
    }
    try {
      await this.enCurso;
    } finally {
      this.enCurso = null;
    }
  }

  private async procesarEmpresas(): Promise<void> {
    let fallidos = false;
    try {
      for (const empresaId of await this.pendientes.empresasConPendientes()) {
        const claves = await this.pendientes.tomar(empresaId, LOTE_LIMPIEZA_ARCHIVOS);
        for (const clave of claves) {
          try {
            await this.almacenamiento.eliminar(clave);
          } catch {
            fallidos = true;
          }
        }
      }
    } catch {
      fallidos = true;
    }
    if (fallidos) {
      this.registro.warn(MENSAJE_LIMPIEZA_FALLIDA);
    }
  }
}
