import { Injectable } from '@nestjs/common';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { LimitesEnlacesService } from '../enlaces/limites-enlaces.service';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import { TareasCuentasService } from './tareas-cuentas';

@Injectable()
export class AvisoRegistroService {
  constructor(
    private readonly envio: EnvioEnlacesService,
    private readonly limites: LimitesEnlacesService,
    private readonly tareas: TareasCuentasService,
  ) {}

  lanzar(empresaId: number, correoDeclarado: string): void {
    const { envio, limites } = this;
    if (!envio.disponible()) {
      return;
    }
    const correo = normalizarCorreoCuenta(correoDeclarado);
    this.tareas.lanzar('aviso de correo en un registro', async function () {
      await envio.exigirSinPausa();
      await limites.registrarCapacidad({ proposito: 'registro_cliente', empresaId, correo });
      await envio.avisar('correo_en_registro', correo);
    });
  }
}
