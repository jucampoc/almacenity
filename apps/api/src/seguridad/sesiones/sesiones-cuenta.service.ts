import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AceptacionesAcceso } from '@almacenity/tipos';
import type { SesionDeCuenta } from '../../comun/tipos/solicitud-autenticada';
import { AceptacionesAccesoService } from '../cuentas/aceptaciones-acceso.service';
import type { Transaccion } from '../seguridad.repository';
import {
  CODIGO_MAXIMO_SESIONES,
  MENSAJE_MAXIMO_SESIONES,
  MENSAJE_SESION_NO_ENCONTRADA,
} from './mensajes-sesiones';
import {
  describirAgente,
  esIdentificadorSesionCuenta,
  generarIdentificadorSesionCuenta,
  hashDeSesionCuenta,
} from './reglas-sesiones';
import {
  SesionesCuentaRepository,
  type ContrasenaVerificada,
  type SesionCuentaValidada,
} from './sesiones-cuenta.repository';

export interface DatosCrearSesionCuenta {
  empresaId: number;
  usuarioId: number;
  agente?: unknown;
  verificacion?: ContrasenaVerificada;
  mfa?: boolean;
  versionEsperada?: number;
  aceptaciones?: AceptacionesAcceso;
}

export interface SesionCuentaCreada {
  id: number;
  identificador: string;
  venceEn: Date;
}

export interface SesionPropia {
  id: number;
  descripcion: string | null;
  creadaEn: Date;
  ultimaActividadEn: Date;
  venceEn: Date;
  actual: boolean;
}

export class MaximoSesionesAlcanzado extends ConflictException {
  constructor() {
    super({
      statusCode: 409,
      message: MENSAJE_MAXIMO_SESIONES,
      error: 'Conflict',
      codigo: CODIGO_MAXIMO_SESIONES,
    });
  }
}

@Injectable()
export class SesionesCuentaService {
  constructor(
    private readonly repositorio: SesionesCuentaRepository,
    private readonly aceptaciones: AceptacionesAccesoService,
  ) {}

  async crear(datos: DatosCrearSesionCuenta, tx?: Transaccion): Promise<SesionCuentaCreada | null> {
    const identificador = generarIdentificadorSesionCuenta();
    const nueva = {
      empresaId: datos.empresaId,
      usuarioId: datos.usuarioId,
      identificadorHash: hashDeSesionCuenta(identificador),
      descripcion: describirAgente(datos.agente),
      verificacion: datos.verificacion,
      mfa: datos.mfa,
      versionEsperada: datos.versionEsperada,
      aceptaciones: { textos: this.aceptaciones.exigirTextos(), recibidas: datos.aceptaciones },
    };
    const resultado = await this.repositorio.crear(nueva, tx);
    if (resultado.resultado === 'maximo') {
      throw new MaximoSesionesAlcanzado();
    }
    if (resultado.resultado === 'cuenta_no_vigente') {
      return null;
    }
    return { id: resultado.id, identificador, venceEn: resultado.venceEn };
  }

  empresaDelCodigo(codigo: string): Promise<number | null> {
    return this.repositorio.buscarEmpresaPorCodigo(codigo);
  }

  async validar(empresaId: number, identificador: unknown): Promise<SesionCuentaValidada | null> {
    if (!esIdentificadorSesionCuenta(identificador)) {
      return null;
    }
    return this.repositorio.validar(
      empresaId,
      hashDeSesionCuenta(identificador),
      this.aceptaciones.exigirTextos(),
    );
  }

  sigueAbierta(sesion: SesionDeCuenta): Promise<{ mfaVerificado: boolean } | null> {
    return this.repositorio.sigueAbierta(
      sesion.empresaId,
      sesion.id,
      sesion.usuarioId,
      this.aceptaciones.exigirTextos(),
    );
  }

  async listar(sesion: SesionDeCuenta): Promise<SesionPropia[]> {
    const sesiones = await this.repositorio.listarAbiertas(sesion.empresaId, sesion.usuarioId);
    return sesiones.map(function (abierta) {
      return { ...abierta, actual: abierta.id === sesion.id };
    });
  }

  async cerrar(sesion: SesionDeCuenta, sesionId: number): Promise<{ actual: boolean }> {
    const cerrada = await this.repositorio.cerrar(sesion.empresaId, sesion.usuarioId, sesionId);
    if (!cerrada) {
      throw new NotFoundException(MENSAJE_SESION_NO_ENCONTRADA);
    }
    return { actual: sesionId === sesion.id };
  }

  cerrarPorIdentificador(
    empresaId: number,
    identificador: unknown,
    tx?: Transaccion,
  ): Promise<boolean> {
    if (!esIdentificadorSesionCuenta(identificador)) {
      return Promise.resolve(false);
    }
    return this.repositorio.cerrarPorIdentificador(
      empresaId,
      hashDeSesionCuenta(identificador),
      tx,
    );
  }

  async cerrarOtras(sesion: SesionDeCuenta): Promise<{ cerradas: number }> {
    const cerradas = await this.repositorio.cerrarOtras(
      sesion.empresaId,
      sesion.usuarioId,
      sesion.id,
    );
    return { cerradas };
  }

  revocarCuenta(empresaId: number, usuarioId: number, tx?: Transaccion): Promise<boolean> {
    return this.repositorio.revocarCuenta(empresaId, usuarioId, tx);
  }
}
