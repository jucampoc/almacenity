import {
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { EstadoPromociones, TextoPromociones } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { TextosLegalesService } from '../cuentas/textos-legales';
import type { Transaccion } from '../seguridad.repository';
import { PromocionesRepository, type AutorizacionVigente } from './promociones.repository';

export const MENSAJE_PROMOCIONES_SOLO_CLIENTES =
  'La autorización de promociones es solo para cuentas de clientes.';
export const MENSAJE_PROMOCIONES_NO_DISPONIBLES =
  'La autorización de promociones no está disponible todavía.';
export const MENSAJE_PROMOCIONES_CAMBIARON =
  'El texto de la autorización de promociones cambió. Vuelve a cargar la página y revísalo.';
export const MENSAJE_PROMOCIONES_SIN_PERFIL =
  'Para recibir promociones necesitas un perfil de cliente activo en esta tienda.';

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

  exigirVersion(version: string): TextoPromociones {
    const texto = this.textosLegales.promociones;
    if (!texto) {
      throw new ServiceUnavailableException(MENSAJE_PROMOCIONES_NO_DISPONIBLES);
    }
    if (version !== texto.version) {
      throw new ConflictException(MENSAJE_PROMOCIONES_CAMBIARON);
    }
    return texto;
  }

  texto(): TextoPromociones | null {
    return this.textosLegales.promociones;
  }

  destinatario(empresaId: number, clienteId: number): Promise<string | null> {
    return this.repositorio.destinatario(empresaId, clienteId);
  }

  async autorizarPerfil(
    tx: Transaccion,
    usuario: UsuarioAutenticado,
    clienteId: number,
    version: string,
  ): Promise<AutorizacionVigente | null> {
    const repositorio = this.repositorio;
    const actual = await repositorio.vigente(tx, usuario.empresaId, clienteId);
    if (actual?.version === version) {
      return actual;
    }
    if (actual) {
      await repositorio.retirar(tx, actual.id);
    }
    await repositorio.autorizar(tx, usuario.empresaId, usuario.sub, clienteId, version);
    return repositorio.vigente(tx, usuario.empresaId, clienteId);
  }

  private async vigenteDe(
    tx: Transaccion,
    usuario: UsuarioAutenticado,
  ): Promise<AutorizacionVigente | null> {
    const perfil = await this.repositorio.perfil(tx, usuario.empresaId, usuario.sub);
    return perfil ? this.repositorio.vigente(tx, usuario.empresaId, perfil.id) : null;
  }

  async consultar(usuario: UsuarioAutenticado): Promise<EstadoPromociones> {
    this.exigirCliente(usuario);
    const vigenteDe = this.vigenteDe.bind(this);
    return this.estado(
      await this.repositorio.enEmpresa(function (tx) {
        return vigenteDe(tx, usuario);
      }),
    );
  }

  async autorizar(usuario: UsuarioAutenticado, version: string): Promise<EstadoPromociones> {
    this.exigirCliente(usuario);
    this.exigirVersion(version);
    const repositorio = this.repositorio;
    const autorizarPerfil = this.autorizarPerfil.bind(this);
    const vigente = await repositorio.enEmpresa(async function (tx) {
      const perfil = await repositorio.perfil(tx, usuario.empresaId, usuario.sub);
      if (!perfil || !perfil.activo) {
        throw new ConflictException(MENSAJE_PROMOCIONES_SIN_PERFIL);
      }
      return autorizarPerfil(tx, usuario, perfil.id, version);
    });
    return this.estado(vigente);
  }

  async retirar(usuario: UsuarioAutenticado): Promise<EstadoPromociones> {
    this.exigirCliente(usuario);
    const repositorio = this.repositorio;
    const vigenteDe = this.vigenteDe.bind(this);
    await repositorio.enEmpresa(async function (tx) {
      const actual = await vigenteDe(tx, usuario);
      if (actual) {
        await repositorio.retirar(tx, actual.id);
      }
    });
    return this.estado(null);
  }
}
