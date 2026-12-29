import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CambioSubdominioPropio, EnlacesTienda } from '@almacenity/tipos';
import { OrigenCentralService } from '../../seguridad/sesiones/origen-central.service';
import { urlDeTienda } from '../../ventas/compra/reglas-compra';
import { MayoristaService } from '../mayorista/mayorista.service';
import { MENSAJE_ENLACES_SOLO_ADMINISTRADOR } from './administrador-empresa';
import { EnlacesTiendaRepository } from './enlaces-tienda.repository';

export const MENSAJE_DIRECCION_INVALIDA =
  'Usa solo letras minúsculas, números y guiones, sin empezar ni terminar en guion. Algunos nombres, como www o app, están reservados.';
export const MENSAJE_DIRECCION_OCUPADA = 'Esa dirección no está disponible. Prueba con otra.';

@Injectable()
export class EnlacesTiendaService {
  private readonly dominio: string;

  constructor(
    private readonly repositorio: EnlacesTiendaRepository,
    private readonly origenes: OrigenCentralService,
    private readonly mayorista: MayoristaService,
    configuracion: ConfigService,
  ) {
    this.dominio = (configuracion.get<string>('DOMINIO_PUBLICO') ?? '')
      .trim()
      .toLowerCase()
      .replace(/\.$/, '');
  }

  async consultar(empresaId: number): Promise<EnlacesTienda> {
    const subdominio = await this.repositorio.subdominio(empresaId);
    const categorias = await this.repositorio.categoriasPublicadas(new Date());
    const codigoMayorista = await this.mayorista.codigoActivo(empresaId);
    const origen = this.origenes.origen;
    return {
      subdominio,
      tienda: origen ? urlDeTienda(origen.origen, this.dominio, subdominio) : null,
      codigoMayorista,
      categorias,
    };
  }

  async cambiarSubdominio(usuarioId: number, valor: string): Promise<CambioSubdominioPropio> {
    const subdominio = valor.normalize('NFC').trim().toLowerCase();
    const resultado = await this.repositorio.cambiarSubdominio(usuarioId, subdominio);
    switch (resultado) {
      case 'cambiado':
      case 'sin_cambios':
        return { subdominio, cambiado: resultado === 'cambiado' };
      case 'invalido':
        throw new BadRequestException(MENSAJE_DIRECCION_INVALIDA);
      case 'ocupado':
        throw new ConflictException(MENSAJE_DIRECCION_OCUPADA);
      default:
        throw new ForbiddenException(MENSAJE_ENLACES_SOLO_ADMINISTRADOR);
    }
  }
}
