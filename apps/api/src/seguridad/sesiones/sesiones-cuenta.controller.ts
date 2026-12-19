import { Controller, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CierreConEmpresaSuspendida } from '../../comun/decoradores/cierre-con-empresa-suspendida.decorator';
import { SesionCuentaActual } from '../../comun/decoradores/sesion-cuenta-actual.decorator';
import { SesionCuenta } from '../../comun/decoradores/sesion-cuenta.decorator';
import { SoloSesion } from '../../comun/decoradores/solo-sesion.decorator';
import type { SesionDeCuenta } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { cookieDeCierreCuenta } from './reglas-sesiones';
import { SesionesCuentaService, type SesionPropia } from './sesiones-cuenta.service';

@SesionCuenta()
@SoloSesion()
@Controller('seguridad/sesiones')
export class SesionesCuentaController {
  constructor(private readonly servicio: SesionesCuentaService) {}

  @Get()
  listar(@SesionCuentaActual() sesion: SesionDeCuenta): Promise<SesionPropia[]> {
    return this.servicio.listar(sesion);
  }

  @Post('cerrar-otras')
  @HttpCode(200)
  cerrarOtras(@SesionCuentaActual() sesion: SesionDeCuenta): Promise<{ cerradas: number }> {
    return this.servicio.cerrarOtras(sesion);
  }

  @CierreConEmpresaSuspendida()
  @Post('cerrar-actual')
  @HttpCode(204)
  async cerrarActual(
    @SesionCuentaActual() sesion: SesionDeCuenta,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<void> {
    await this.servicio.cerrar(sesion, sesion.id);
    respuesta.setHeader('Set-Cookie', cookieDeCierreCuenta(sesion.codigoEmpresa, sesion.seguro));
  }

  @Post(':id/cerrar')
  @HttpCode(204)
  async cerrar(
    @Param('id', VALIDAR_ID) id: number,
    @SesionCuentaActual() sesion: SesionDeCuenta,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<void> {
    const { actual } = await this.servicio.cerrar(sesion, id);
    if (actual) {
      respuesta.setHeader('Set-Cookie', cookieDeCierreCuenta(sesion.codigoEmpresa, sesion.seguro));
    }
  }
}
