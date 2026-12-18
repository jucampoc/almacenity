import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { SolicitudCambiarContrasena } from '@almacenity/tipos';
import { MENSAJE_SESION_INVALIDA } from '../../comun/mensajes';
import { normalizarContrasenaOperador } from '../../plataforma/autenticacion/contrasena-operador';
import {
  hashearContrasenaCuenta,
  verificarContrasenaCuenta,
} from '../contrasenas/contrasena-cuenta';
import { avisarDirecciones } from '../correos-recuperacion/avisar-direcciones';
import { direccionesDeAviso } from '../correos-recuperacion/correos-recuperacion.repository';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { CuentasRepository } from './cuentas.repository';
import {
  MENSAJE_CONTRASENA_ACTUAL_INCORRECTA,
  MENSAJE_CONTRASENA_CAMBIO_SIMULTANEO,
  MENSAJE_CONTRASENA_SIN_CAMBIO,
} from './mensajes-cuentas';
import { TareasCuentasService } from './tareas-cuentas';

@Injectable()
export class CambioContrasenaService {
  constructor(
    private readonly repositorio: CuentasRepository,
    private readonly envio: EnvioEnlacesService,
    private readonly tareas: TareasCuentasService,
  ) {}

  async cambiar(
    usuarioId: number,
    empresaId: number,
    { contrasenaActual, contrasenaNueva }: SolicitudCambiarContrasena,
  ): Promise<void> {
    const repositorio = this.repositorio;
    const verificado = await repositorio.hashDeCuentaActiva(empresaId, usuarioId);
    if (verificado === null) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    if (!(await verificarContrasenaCuenta(contrasenaActual, verificado)).valida) {
      throw new BadRequestException(MENSAJE_CONTRASENA_ACTUAL_INCORRECTA);
    }
    if (
      normalizarContrasenaOperador(contrasenaActual) ===
      normalizarContrasenaOperador(contrasenaNueva)
    ) {
      throw new BadRequestException(MENSAJE_CONTRASENA_SIN_CAMBIO);
    }
    const nuevo = await hashearContrasenaCuenta(contrasenaNueva);
    const cambiada = await repositorio.enEmpresa(empresaId, async function (tx) {
      if (!(await repositorio.bloquearConHash(tx, empresaId, usuarioId, verificado))) {
        return null;
      }
      await repositorio.fijarContrasena(tx, empresaId, usuarioId, nuevo);
      const teniaGoogle = await repositorio.quitarVinculoGoogle(tx, empresaId, usuarioId);
      return { teniaGoogle, avisados: await direccionesDeAviso(tx, { empresaId, usuarioId }) };
    });
    if (!cambiada) {
      throw new ConflictException(MENSAJE_CONTRASENA_CAMBIO_SIMULTANEO);
    }
    avisarDirecciones(
      this.tareas,
      this.envio,
      cambiada.teniaGoogle ? 'contrasena_cambiada_sin_google' : 'contrasena_cambiada',
      cambiada.avisados,
    );
  }
}
