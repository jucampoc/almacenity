import { EMPRESA_INICIAL_ID } from '../contexto/contexto-peticion';
import type { AlmacenamientoArchivos } from './almacenamiento-archivos';
import { MENSAJE_CLAVE_INVALIDA } from './almacenamiento-local';
import type { ArchivosPendientesRepository } from './archivos-pendientes.repository';
import { analizarClave } from './claves-archivos';

function empresaDeClave(clave: string): number | null {
  const analizada = analizarClave(clave);
  return analizada ? (analizada.empresaId ?? EMPRESA_INICIAL_ID) : null;
}

export class AlmacenamientoRegistrado implements AlmacenamientoArchivos {
  constructor(
    private readonly adaptador: AlmacenamientoArchivos,
    private readonly pendientes: ArchivosPendientesRepository,
  ) {}

  async guardar(clave: string, contenido: Buffer, tipoContenido: string): Promise<string> {
    const empresaId = empresaDeClave(clave);
    if (empresaId === null) {
      throw new Error(MENSAJE_CLAVE_INVALIDA);
    }
    await this.pendientes.registrarSubida(empresaId, clave);
    return this.adaptador.guardar(clave, contenido, tipoContenido);
  }

  async eliminar(clave: string): Promise<void> {
    const empresaId = empresaDeClave(clave);
    if (empresaId === null) {
      return;
    }
    await this.adaptador.eliminar(clave);
    await this.pendientes.quitar(empresaId, clave);
  }

  claveDesdeUrl(url: string): string | null {
    return this.adaptador.claveDesdeUrl(url);
  }
}
