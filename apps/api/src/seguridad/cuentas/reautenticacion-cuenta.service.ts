import { BadRequestException, Injectable } from '@nestjs/common';
import type { EstadoMfaCuenta, Reautenticacion } from '@almacenity/tipos';
import { verificarContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import { LimitesCuentasService } from '../limites-cuentas/limites-cuentas.service';
import {
  GestionMfaService,
  type FactorComprobado,
  type SesionMfaActual,
} from '../mfa/gestion-mfa.service';
import { intentoMfa } from '../mfa/reglas-mfa';
import { CuentasRepository } from './cuentas.repository';

export const MENSAJE_REAUTENTICACION_CUENTA =
  'No pudimos confirmar que eres tú. Revisa tu contraseña y, si tu cuenta usa verificación en dos pasos, tu factor.';

export interface CredencialesReautenticacion {
  contrasena: string;
  reautenticacion?: Reautenticacion;
}

@Injectable()
export class ReautenticacionCuentaService {
  constructor(
    private readonly repositorio: CuentasRepository,
    private readonly limites: LimitesCuentasService,
    private readonly gestionMfa: GestionMfaService,
  ) {}

  factores(actual: SesionMfaActual): Promise<EstadoMfaCuenta | null> {
    return this.gestionMfa.factoresVigentes(actual);
  }

  async verificar(
    actual: SesionMfaActual,
    credenciales: CredencialesReautenticacion,
  ): Promise<{ conFactor: boolean; factor?: FactorComprobado }> {
    const { empresaId, sub: usuarioId } = actual.usuario;
    const intento = intentoMfa('reautenticacion', actual.peticion.ip, empresaId, usuarioId);
    await this.limites.exigir(intento);
    const hash = await this.repositorio.hashDeCuenta(empresaId, usuarioId);
    const verificacion = await verificarContrasenaCuenta(credenciales.contrasena, hash);
    const conFactor = (await this.gestionMfa.factoresVigentes(actual)) !== null;
    if (!hash || !verificacion.valida || (conFactor && !credenciales.reautenticacion)) {
      await this.limites.registrarFallo(intento);
      throw new BadRequestException(MENSAJE_REAUTENTICACION_CUENTA);
    }
    const factor =
      conFactor && credenciales.reautenticacion
        ? await this.gestionMfa.verificarReautenticacion(actual, credenciales.reautenticacion)
        : undefined;
    await this.limites.registrarExito(intento);
    return { conFactor, factor };
  }
}
