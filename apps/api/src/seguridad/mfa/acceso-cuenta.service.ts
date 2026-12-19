import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AccesoCompletado, CargaTokenConMfa } from '@almacenity/tipos';
import {
  excepcionEmpresaSuspendida,
  puedeEntrarConEmpresaSuspendida,
} from '../../comun/suspension/empresa-suspendida';
import { leerCookie } from '../../plataforma/autenticacion/cookie-sesion';
import { SeguridadRepository, type Transaccion } from '../seguridad.repository';
import { cookieDeSesionCuenta, nombreCookieSesionCuenta } from '../sesiones/reglas-sesiones';
import { SesionesCuentaService } from '../sesiones/sesiones-cuenta.service';
import { MENSAJE_INGRESO_MFA_INVALIDO } from './mensajes-mfa';

export type ContextoAcceso =
  | {
      metodo: 'central';
      empresaId: number;
      usuarioId: number;
      codigoEmpresa: string;
      seguro: boolean;
      cookies: string | undefined;
      agente: unknown;
    }
  | { metodo: 'heredado'; empresaId: number; usuarioId: number };

export interface AccesoEmitido {
  acceso: AccesoCompletado;
  cookie: string | null;
}

function ingresoInvalido(): UnauthorizedException {
  return new UnauthorizedException(MENSAJE_INGRESO_MFA_INVALIDO);
}

@Injectable()
export class AccesoCuentaService {
  constructor(
    private readonly sesiones: SesionesCuentaService,
    private readonly seguridad: SeguridadRepository,
    private readonly jwt: JwtService,
  ) {}

  async emitir(
    contexto: ContextoAcceso,
    version: number,
    cerrarAnterior: boolean,
    tx?: Transaccion,
  ): Promise<AccesoEmitido> {
    if (contexto.metodo === 'central') {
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
    const usuario = await this.seguridad.buscarUsuarioVigente(
      contexto.usuarioId,
      contexto.empresaId,
      tx,
    );
    if (!usuario || usuario.versionCredencial !== version || usuario.accesoHeredadoCerrado) {
      throw ingresoInvalido();
    }
    if (usuario.empresaSuspendida && !puedeEntrarConEmpresaSuspendida(usuario.clase)) {
      throw excepcionEmpresaSuspendida();
    }
    const carga: CargaTokenConMfa = {
      sub: usuario.id,
      nombre: usuario.nombre,
      empresaId: usuario.empresaId,
      mfa: true,
      vc: version,
    };
    return {
      acceso: {
        metodo: 'heredado',
        tokenAcceso: await this.jwt.signAsync(carga),
        usuario: { id: usuario.id, nombre: usuario.nombre, clase: usuario.clase },
      },
      cookie: null,
    };
  }
}
