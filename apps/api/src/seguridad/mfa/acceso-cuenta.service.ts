import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { AccesoCompletado } from '@almacenity/tipos';
import { leerCookie } from '../../plataforma/autenticacion/cookie-sesion';
import type { Transaccion } from '../seguridad.repository';
import { cookieDeSesionCuenta, nombreCookieSesionCuenta } from '../sesiones/reglas-sesiones';
import { SesionesCuentaService } from '../sesiones/sesiones-cuenta.service';
import { MENSAJE_INGRESO_MFA_INVALIDO } from './mensajes-mfa';

export interface ContextoAcceso {
  metodo: 'central';
  empresaId: number;
  usuarioId: number;
  codigoEmpresa: string;
  seguro: boolean;
  cookies: string | undefined;
  agente: unknown;
}

export interface AccesoEmitido {
  acceso: AccesoCompletado;
  cookie: string;
}

function ingresoInvalido(): UnauthorizedException {
  return new UnauthorizedException(MENSAJE_INGRESO_MFA_INVALIDO);
}

@Injectable()
export class AccesoCuentaService {
  constructor(private readonly sesiones: SesionesCuentaService) {}

  async emitir(
    contexto: ContextoAcceso,
    version: number,
    cerrarAnterior: boolean,
    tx?: Transaccion,
  ): Promise<AccesoEmitido> {
    if (cerrarAnterior) {
      await this.sesiones.cerrarPorIdentificador(
        contexto.empresaId,
        leerCookie(
          contexto.cookies,
          nombreCookieSesionCuenta(contexto.codigoEmpresa, contexto.seguro),
        ),
        tx,
      );
    }
    const creada = await this.sesiones.crear(
      {
        empresaId: contexto.empresaId,
        usuarioId: contexto.usuarioId,
        agente: contexto.agente,
        mfa: true,
        versionEsperada: version,
      },
      tx,
    );
    if (!creada) {
      throw ingresoInvalido();
    }
    return {
      acceso: {
        metodo: 'central',
        codigoEmpresa: contexto.codigoEmpresa,
        venceEn: creada.venceEn.toISOString(),
      },
      cookie: cookieDeSesionCuenta(
        contexto.codigoEmpresa,
        contexto.seguro,
        creada.identificador,
        creada.venceEn,
      ),
    };
  }
}
