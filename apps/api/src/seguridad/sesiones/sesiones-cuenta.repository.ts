import { Injectable } from '@nestjs/common';
import {
  calcularPermisosDeRol,
  requiereMfa,
  type ClaseUsuario,
  type TextoLegal,
} from '@almacenity/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import {
  completarAceptaciones,
  textosPendientes,
  type ExigenciaAceptaciones,
} from '../cuentas/aceptaciones-acceso.repository';
import type { Transaccion } from '../seguridad.repository';
import { MAXIMO_SESIONES_POR_CUENTA } from './reglas-sesiones';

export interface DatosNuevaSesionCuenta {
  empresaId: number;
  usuarioId: number;
  identificadorHash: string;
  descripcion: string | null;
  verificacion?: ContrasenaVerificada;
  mfa?: boolean;
  versionEsperada?: number;
  aceptaciones: ExigenciaAceptaciones;
}

export interface ContrasenaVerificada {
  hashVerificado: string;
  hashNuevo: string | null;
  conNombreUsuario?: boolean;
}

export type ResultadoCreacionSesion =
  | { resultado: 'creada'; id: number; venceEn: Date }
  | { resultado: 'cuenta_no_vigente' }
  | { resultado: 'maximo' };

export interface SesionCuentaValidada {
  id: number;
  usuarioId: number;
  venceEn: Date;
  mfaVerificado: boolean;
  aceptacionesVigentes: boolean;
}

export interface SesionCuentaListada {
  id: number;
  descripcion: string | null;
  creadaEn: Date;
  ultimaActividadEn: Date;
  venceEn: Date;
}

@Injectable()
export class SesionesCuentaRepository {
  constructor(private readonly prisma: PrismaService) {}

  async buscarEmpresaPorCodigo(codigo: string): Promise<number | null> {
    const empresa = await this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.empresa.findUnique({
        where: { codigoEmpresa: codigo },
        select: { id: true, activa: true },
      });
    });
    return empresa?.activa ? empresa.id : null;
  }

  private en<T>(
    empresaId: number,
    operacion: (tx: Transaccion) => Promise<T>,
    tx?: Transaccion,
  ): Promise<T> {
    return tx ? operacion(tx) : this.prisma.enEmpresaDeSesion(empresaId, operacion);
  }

  crear(datos: DatosNuevaSesionCuenta, enCurso?: Transaccion): Promise<ResultadoCreacionSesion> {
    return this.en<ResultadoCreacionSesion>(
      datos.empresaId,
      async function (tx) {
        const cuentas = await tx.$queryRaw<
          {
            version: number;
            contrasenaHash: string;
            verificado: boolean;
            clase: ClaseUsuario;
            permisos: string[];
          }[]
        >`
        SELECT u.version_credencial AS "version", u.contrasena_hash AS "contrasenaHash",
          u.correo_verificado_en IS NOT NULL AS "verificado", u.clase::text AS "clase",
          ARRAY(SELECT rp.permiso FROM rol_permisos rp
            WHERE rp.empresa_id = u.empresa_id AND rp.rol_id = u.rol_id) AS "permisos"
        FROM usuarios u
        WHERE u.empresa_id = ${datos.empresaId} AND u.id = ${datos.usuarioId} AND u.activo
        FOR UPDATE`;
        const cuenta = cuentas[0];
        if (!cuenta) {
          return { resultado: 'cuenta_no_vigente' };
        }
        if (datos.versionEsperada !== undefined && cuenta.version !== datos.versionEsperada) {
          return { resultado: 'cuenta_no_vigente' };
        }
        const verificacion = datos.verificacion;
        if (
          verificacion &&
          ((!verificacion.conNombreUsuario && !cuenta.verificado) ||
            cuenta.contrasenaHash !== verificacion.hashVerificado)
        ) {
          return { resultado: 'cuenta_no_vigente' };
        }
        if (
          datos.mfa !== true &&
          requiereMfa(cuenta.clase, calcularPermisosDeRol(cuenta.clase, cuenta.permisos))
        ) {
          return { resultado: 'cuenta_no_vigente' };
        }
        await completarAceptaciones(tx, datos, datos.aceptaciones);
        if (verificacion?.hashNuevo) {
          const actualizadas = await tx.$queryRaw<{ version: number }[]>`
          UPDATE usuarios SET contrasena_hash = ${verificacion.hashNuevo}
          WHERE empresa_id = ${datos.empresaId} AND id = ${datos.usuarioId}
          RETURNING version_credencial AS "version"`;
          cuenta.version = actualizadas[0].version;
        }
        const conteo = await tx.$queryRaw<{ abiertas: number }[]>`
        SELECT count(*)::int AS "abiertas"
        FROM sesiones_cuenta s
        WHERE s.empresa_id = ${datos.empresaId}
          AND s.usuario_id = ${datos.usuarioId}
          AND s.cerrada_en IS NULL
          AND s.version_credencial = ${cuenta.version}
          AND now() < s.vence_en
          AND now() < s.ultima_actividad_en + interval '60 minutes'`;
        if ((conteo[0]?.abiertas ?? 0) >= MAXIMO_SESIONES_POR_CUENTA) {
          return { resultado: 'maximo' };
        }
        const filas = await tx.$queryRaw<{ id: number; venceEn: Date }[]>`
        INSERT INTO sesiones_cuenta
          (empresa_id, usuario_id, identificador_hash, version_credencial, descripcion, vence_en,
            mfa_verificado_en)
        VALUES (${datos.empresaId}, ${datos.usuarioId}, ${datos.identificadorHash}, ${cuenta.version},
          ${datos.descripcion}, CURRENT_TIMESTAMP + interval '12 hours',
          CASE WHEN ${datos.mfa === true}::boolean THEN CURRENT_TIMESTAMP END)
        RETURNING id, vence_en AS "venceEn"`;
        return { resultado: 'creada', id: filas[0].id, venceEn: filas[0].venceEn };
      },
      enCurso,
    );
  }

  async validar(
    empresaId: number,
    identificadorHash: string,
    textos: TextoLegal[],
  ): Promise<SesionCuentaValidada | null> {
    return this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      const filas = await tx.$queryRaw<Omit<SesionCuentaValidada, 'aceptacionesVigentes'>[]>`
        UPDATE sesiones_cuenta s
        SET ultima_actividad_en = GREATEST(s.ultima_actividad_en, now())
        FROM usuarios u
        WHERE s.identificador_hash = ${identificadorHash}
          AND s.empresa_id = ${empresaId}
          AND s.cerrada_en IS NULL
          AND now() < s.vence_en
          AND now() < s.ultima_actividad_en + interval '60 minutes'
          AND u.empresa_id = s.empresa_id
          AND u.id = s.usuario_id
          AND u.activo
          AND u.version_credencial = s.version_credencial
        RETURNING s.id, s.usuario_id AS "usuarioId", s.vence_en AS "venceEn",
          s.mfa_verificado_en IS NOT NULL AS "mfaVerificado"`;
      const sesion = filas[0];
      if (!sesion) {
        return null;
      }
      const pendientes = await textosPendientes(
        tx,
        { empresaId, usuarioId: sesion.usuarioId },
        textos,
      );
      if (pendientes.length > 0) {
        await tx.$executeRaw`
          UPDATE sesiones_cuenta
          SET cerrada_en = now(), motivo_cierre = 'revocacion'
          WHERE id = ${sesion.id} AND empresa_id = ${empresaId} AND cerrada_en IS NULL`;
      }
      return { ...sesion, aceptacionesVigentes: pendientes.length === 0 };
    });
  }

  async sigueAbierta(
    empresaId: number,
    sesionId: number,
    usuarioId: number,
    textos: TextoLegal[],
  ): Promise<{ mfaVerificado: boolean } | null> {
    return this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      const filas = await tx.$queryRaw<{ mfaVerificado: boolean }[]>`
        SELECT s.mfa_verificado_en IS NOT NULL AS "mfaVerificado"
        FROM sesiones_cuenta s
        JOIN usuarios u ON u.empresa_id = s.empresa_id AND u.id = s.usuario_id
        WHERE s.id = ${sesionId}
          AND s.empresa_id = ${empresaId}
          AND s.usuario_id = ${usuarioId}
          AND s.cerrada_en IS NULL
          AND now() < s.vence_en
          AND now() < s.ultima_actividad_en + interval '60 minutes'
          AND u.activo
          AND u.version_credencial = s.version_credencial`;
      const sesion = filas[0];
      if (!sesion) {
        return null;
      }
      const pendientes = await textosPendientes(tx, { empresaId, usuarioId }, textos);
      return pendientes.length === 0 ? sesion : null;
    });
  }

  listarAbiertas(empresaId: number, usuarioId: number): Promise<SesionCuentaListada[]> {
    return this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$queryRaw<SesionCuentaListada[]>`
        SELECT s.id, s.descripcion, s.creada_en AS "creadaEn",
          s.ultima_actividad_en AS "ultimaActividadEn", s.vence_en AS "venceEn"
        FROM sesiones_cuenta s
        JOIN usuarios u ON u.empresa_id = s.empresa_id AND u.id = s.usuario_id
        WHERE s.empresa_id = ${empresaId}
          AND s.usuario_id = ${usuarioId}
          AND s.cerrada_en IS NULL
          AND now() < s.vence_en
          AND now() < s.ultima_actividad_en + interval '60 minutes'
          AND u.activo
          AND u.version_credencial = s.version_credencial
        ORDER BY s.ultima_actividad_en DESC, s.id DESC`;
    });
  }

  async cerrar(empresaId: number, usuarioId: number, sesionId: number): Promise<boolean> {
    const filas = await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$queryRaw<{ id: number }[]>`
        UPDATE sesiones_cuenta
        SET cerrada_en = now(), motivo_cierre = 'cierre'
        WHERE id = ${sesionId} AND empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
          AND cerrada_en IS NULL
        RETURNING id`;
    });
    return filas.length === 1;
  }

  async cerrarPorIdentificador(
    empresaId: number,
    identificadorHash: string,
    enCurso?: Transaccion,
  ): Promise<boolean> {
    function cerrar(tx: Transaccion) {
      return tx.$executeRaw`
        UPDATE sesiones_cuenta
        SET cerrada_en = now(), motivo_cierre = 'cierre'
        WHERE identificador_hash = ${identificadorHash} AND empresa_id = ${empresaId}
          AND cerrada_en IS NULL`;
    }
    const filas = await this.en(empresaId, cerrar, enCurso);
    return filas === 1;
  }

  cerrarOtras(empresaId: number, usuarioId: number, sesionActualId: number): Promise<number> {
    return this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$executeRaw`
        UPDATE sesiones_cuenta
        SET cerrada_en = now(), motivo_cierre = 'cierre'
        WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId} AND id <> ${sesionActualId}
          AND cerrada_en IS NULL`;
    });
  }

  async revocarCuenta(empresaId: number, usuarioId: number, tx?: Transaccion): Promise<boolean> {
    async function revocar(cliente: Transaccion): Promise<boolean> {
      const filas = await cliente.$executeRaw`
        UPDATE usuarios SET version_credencial = version_credencial + 1
        WHERE empresa_id = ${empresaId} AND id = ${usuarioId}`;
      return filas === 1;
    }
    return tx ? revocar(tx) : this.prisma.enEmpresaDeSesion(empresaId, revocar);
  }
}
