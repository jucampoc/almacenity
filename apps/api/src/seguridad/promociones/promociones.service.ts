import {
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { EstadoPromociones } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { TextosLegalesService } from '../cuentas/textos-legales';
import { MENSAJE_PROMOCIONES_CAMBIARON } from '../registro-clientes/reglas-registro-clientes';
import { PromocionesRepository, type AutorizacionVigente } from './promociones.repository';

export const MENSAJE_PROMOCIONES_SOLO_CLIENTES =
  'La autorización de promociones es solo para cuentas de clientes.';
export const MENSAJE_PROMOCIONES_NO_DISPONIBLES =
  'La autorización de promociones no está disponible todavía.';

@Injectable()
export class PromocionesService {
  constructor(
    private readonly textosLegales: TextosLegalesService,
    private readonly repositorio: PromocionesRepository,
  ) {}

  private exigirCliente(usuario: UsuarioAutenticado): void {
    if (usuario.clase !== 'cliente') {
      throw new ForbiddenException(MENSAJE_PROMOCIONES_SOLO_CLIENTES);
    }
  }

  private estado(vigente: AutorizacionVigente | null): EstadoPromociones {
    return {
      texto: this.textosLegales.promociones,
      autorizada: vigente !== null,
      version: vigente?.version ?? null,
      otorgadaEn: vigente ? vigente.otorgadaEn.toISOString() : null,
    };
  }

  async consultar(usuario: UsuarioAutenticado): Promise<EstadoPromociones> {
    this.exigirCliente(usuario);
    const repositorio = this.repositorio;
    const vigente = await repositorio.enEmpresa(function (tx) {
      return repositorio.vigente(tx, usuario.sub);
    });
    return this.estado(vigente);
  }

  async autorizar(usuario: UsuarioAutenticado, version: string): Promise<EstadoPromociones> {
    this.exigirCliente(usuario);
    const texto = this.textosLegales.promociones;
    if (!texto) {
      throw new ServiceUnavailableException(MENSAJE_PROMOCIONES_NO_DISPONIBLES);
    }
    if (version !== texto.version) {
      throw new ConflictException(MENSAJE_PROMOCIONES_CAMBIARON);
    }
    const repositorio = this.repositorio;
    const vigente = await repositorio.enEmpresa(async function (tx) {
      const actual = await repositorio.vigente(tx, usuario.sub);
      if (actual?.version === version) {
        return actual;
      }
      if (actual) {
        await repositorio.retirar(tx, actual.id);
      }
      await repositorio.autorizar(tx, usuario.empresaId, usuario.sub, version);
      return repositorio.vigente(tx, usuario.sub);
    });
    return this.estado(vigente);
  }

  async retirar(usuario: UsuarioAutenticado): Promise<EstadoPromociones> {
    this.exigirCliente(usuario);
    const repositorio = this.repositorio;
    await repositorio.enEmpresa(async function (tx) {
      const actual = await repositorio.vigente(tx, usuario.sub);
      if (actual) {
        await repositorio.retirar(tx, actual.id);
      }
    });
    return this.estado(null);
  }
}
