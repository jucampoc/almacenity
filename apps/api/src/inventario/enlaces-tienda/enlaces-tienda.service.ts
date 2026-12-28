import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnlacesTienda } from '@almacenity/tipos';
import { OrigenCentralService } from '../../seguridad/sesiones/origen-central.service';
import { urlDeTienda } from '../../ventas/compra/reglas-compra';
import { EnlacesTiendaRepository } from './enlaces-tienda.repository';

@Injectable()
export class EnlacesTiendaService {
  private readonly dominio: string;

  constructor(
    private readonly repositorio: EnlacesTiendaRepository,
    private readonly origenes: OrigenCentralService,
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
    const origen = this.origenes.origen;
    return {
      subdominio,
      tienda: origen ? urlDeTienda(origen.origen, this.dominio, subdominio) : null,
      categorias,
    };
  }
}
