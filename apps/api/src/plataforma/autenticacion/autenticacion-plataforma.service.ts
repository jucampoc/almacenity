import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { EstadoSesionOperador } from '@almacenity/tipos';
import { AlertasService } from '../../comun/alertas/alertas.service';
import type { AccionAuditada } from '../../comun/decoradores/plataforma.decorator';
import { RechazosSoporteService } from '../rechazos-soporte/rechazos-soporte.service';
import { disponible } from '../disponibilidad';
import {
  PERMISO_DESARROLLADOR_PLATAFORMA,
  PERMISOS_PLATAFORMA,
} from '../permisos/catalogo-permisos-plataforma';
import {
  hashDeIdentificadorSesion,
  SesionesPlataformaService,
  type SesionOperadorValida,
} from '../sesiones/sesiones-plataforma.service';
import {
  AutenticacionPlataformaRepository,
  type OperadorParaInicio,
} from './autenticacion-plataforma.repository';
import { normalizarCorreoOperador, verificarContrasenaOperador } from './contrasena-operador';
import {
  MENSAJE_CREDENCIALES_PLATAFORMA,
  MENSAJE_SESION_PLATAFORMA_INVALIDA,
} from './mensajes-plataforma';
import type { SesionPlataformaActual } from './solicitud-plataforma';

export interface SesionPlataformaIniciada {
  identificador: string;
  venceEn: Date;
}

export type EstadoSesionPlataforma = EstadoSesionOperador;

const ENTERO_MAXIMO = 2_147_483_647;

function credencialesInvalidas(): UnauthorizedException {
  return new UnauthorizedException(MENSAJE_CREDENCIALES_PLATAFORMA);
}

@Injectable()
export class AutenticacionPlataformaService {
  constructor(
    private readonly repositorio: AutenticacionPlataformaRepository,
    private readonly sesiones: SesionesPlataformaService,
    private readonly rechazos: RechazosSoporteService,
    private readonly alertas: AlertasService,
  ) {}

  async iniciarSesion(
    correo: string,
    contrasena: string,
    anterior: string | null,
  ): Promise<SesionPlataformaIniciada> {
    const repositorio = this.repositorio;
    const operador: OperadorParaInicio | null = await disponible(function () {
      return repositorio.buscarParaInicio(normalizarCorreoOperador(correo));
    });
    const valida = await verificarContrasenaOperador(
      contrasena,
      operador ? operador.contrasenaHash : null,
    );
    if (!operador || !valida || !operador.activo || !operador.correoVerificado) {
      throw credencialesInvalidas();
    }
    return this.crearSesion(operador, anterior);
  }

  async iniciarSesionGoogle(
    correo: string,
    anterior: string | null,
  ): Promise<SesionPlataformaIniciada> {
    const operador = await disponible(() =>
      this.repositorio.buscarParaInicio(normalizarCorreoOperador(correo)),
    );
    if (
      !operador ||
      !operador.activo ||
      !operador.correoVerificado ||
      !(
        await disponible(() => this.repositorio.permisos(operador.id, operador.versionCredencial))
      ).includes(PERMISO_DESARROLLADOR_PLATAFORMA)
    ) {
      throw credencialesInvalidas();
    }
    return this.crearSesion(operador, anterior);
  }

  private async crearSesion(
    operador: OperadorParaInicio,
    anterior: string | null,
  ): Promise<SesionPlataformaIniciada> {
    const sesiones = this.sesiones;
    const creada = await disponible(function () {
      return sesiones.crear(operador.id);
    });
    if (!creada) {
      throw credencialesInvalidas();
    }
    const sesion: SesionOperadorValida | null = await disponible(function () {
      return sesiones.validar(creada.identificador);
    });
    if (!sesion || sesion.versionCredencial !== operador.versionCredencial) {
      await disponible(function () {
        return sesiones.cerrar(creada.identificador);
      });
      throw credencialesInvalidas();
    }
    if (anterior !== null && anterior !== creada.identificador) {
      await disponible(function () {
        return sesiones.cerrar(anterior);
      });
    }
    return { identificador: creada.identificador, venceEn: sesion.venceEn };
  }

  async validarSesion(identificador: string | null): Promise<SesionPlataformaActual | null> {
    if (identificador === null) {
      return null;
    }
    const sesiones = this.sesiones;
    const sesion = await disponible(function () {
      return sesiones.validar(identificador);
    });
    return sesion ? { ...sesion, identificador } : null;
  }

  async estado(sesion: SesionPlataformaActual): Promise<EstadoSesionPlataforma> {
    const repositorio = this.repositorio;
    const operador = await disponible(function () {
      return repositorio.buscarResumen(sesion.operadorId);
    });
    if (!operador) {
      throw new UnauthorizedException(MENSAJE_SESION_PLATAFORMA_INVALIDA);
    }
    return {
      operador: { id: operador.id, nombre: operador.nombre, correo: operador.correo },
      mfaCompletado: sesion.mfaCompletado,
      venceEn: sesion.venceEn.toISOString(),
      permisos: sesion.mfaCompletado ? await this.permisos(sesion) : [],
    };
  }

  async cerrarSesion(sesion: SesionPlataformaActual): Promise<void> {
    const sesiones = this.sesiones;
    await disponible(function () {
      return sesiones.cerrar(sesion.identificador);
    });
  }

  permisos(sesion: SesionPlataformaActual): Promise<string[]> {
    const repositorio = this.repositorio;
    return disponible(function () {
      return repositorio.permisos(sesion.operadorId, sesion.versionCredencial);
    }).then(function (permisos) {
      return permisos.includes(PERMISO_DESARROLLADOR_PLATAFORMA)
        ? PERMISOS_PLATAFORMA.filter(function (permiso) {
            return permiso !== PERMISO_DESARROLLADOR_PLATAFORMA;
          })
        : permisos;
    });
  }

  async auditarSinPermiso(
    sesion: SesionPlataformaActual,
    accion: AccionAuditada,
    objeto: unknown,
  ): Promise<void> {
    if (accion === 'reenvio_aviso') {
      await this.auditarReenvioSinPermiso(sesion, objeto);
    } else {
      await this.rechazos.registrar(sesion, accion, objeto, 'sin_permiso');
    }
  }

  private async auditarReenvioSinPermiso(
    sesion: SesionPlataformaActual,
    aviso: unknown,
  ): Promise<void> {
    const avisoId = typeof aviso === 'string' && /^\d{1,10}$/.test(aviso) ? Number(aviso) : NaN;
    if (!(avisoId <= ENTERO_MAXIMO)) {
      return;
    }
    try {
      await this.repositorio.auditarReenvioSinPermiso(
        hashDeIdentificadorSesion(sesion.identificador),
        avisoId,
      );
    } catch {
      this.alertas.emitir('auditoria_no_registrada', {
        registro: 'rechazos_reenvio_aviso',
        accion: 'reenvio_aviso',
        codigo: 'sin_permiso',
      });
    }
  }
}
