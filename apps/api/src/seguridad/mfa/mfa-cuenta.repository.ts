import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { direccionesDeAviso } from '../correos-recuperacion/correos-recuperacion.repository';
import {
  completarAceptaciones,
  type ExigenciaAceptaciones,
} from '../cuentas/aceptaciones-acceso.repository';
import type { Transaccion } from '../seguridad.repository';
import type { ContrasenaVerificada } from '../sesiones/sesiones-cuenta.repository';
import { MAXIMO_FALLOS_CODIGOS, type CodigoGuardado } from './codigos-guardados';

export type MetodoIngreso = 'central';
export type TipoDesafio = 'registro' | 'autenticacion';

export interface IngresoVigente {
  id: number;
  empresaId: number;
  usuarioId: number;
  metodo: MetodoIngreso;
  versionCredencial: number;
  venceEn: Date;
  tieneFactor: boolean;
}

export type ResultadoCrearIngreso =
  { resultado: 'creado'; venceEn: Date; tieneFactor: boolean } | { resultado: 'cuenta_no_vigente' };

export interface PasskeyGuardada {
  id: number;
  credencialId: string;
  clavePublica: Uint8Array;
  contador: number;
  transportes: string[];
  creadaEn: Date;
  ultimoUsoEn: Date | null;
}

export interface PasskeyNueva {
  credencialId: string;
  clavePublica: Uint8Array;
  contador: number;
  transportes: string[];
}

export interface TotpGuardado {
  secretoCifrado: string;
  ultimoPaso: number | null;
}

export interface EstadoFactores {
  passkeys: PasskeyGuardada[];
  totp: boolean;
  codigosDisponibles: number;
  codigosDeshabilitados: boolean;
}

export interface CodigosVigentes {
  codigos: CodigoGuardado[];
  deshabilitados: boolean;
}

export interface Cuenta {
  empresaId: number;
  usuarioId: number;
}

export interface DatosCuentaMfa {
  nombre: string;
  correo: string | null;
  telefono: string | null;
  codigoEmpresa: string | null;
  empresaOperativa: boolean;
  admiteSoloLectura: boolean;
  impedidaPorSuspension: boolean;
}

export type ConIngreso = Cuenta & {
  ingresoId?: number;
  aceptaciones?: ExigenciaAceptaciones;
};

export type ResultadoCambio = { version: number } | null;
export type ResultadoEliminacion = { version: number } | 'ultimo' | null;

export interface CambioDeCodigos {
  version: number;
  correos: string[];
}

export class CodigoNoCanjeado extends Error {}
export class CodigoYaUsado extends CodigoNoCanjeado {}

interface FilaPasskey {
  id: number;
  credencial_id: string;
  clave_publica: Uint8Array;
  contador: bigint | number;
  transportes: string[];
  creado_en: Date;
  ultimo_uso_en: Date | null;
}

const CUENTA_HABILITADA = Prisma.sql`(activo OR (activada_en IS NULL AND contrasena_hash IS NOT NULL
  AND correo_verificado_en IS NOT NULL))`;
const CUENTA_U_HABILITADA = Prisma.sql`(u.activo OR (u.activada_en IS NULL AND u.contrasena_hash IS NOT NULL
  AND u.correo_verificado_en IS NOT NULL))`;

async function bloquearCuenta(tx: Transaccion, cuenta: Cuenta): Promise<number | null> {
  const filas = await tx.$queryRaw<{ version: number }[]>`
    SELECT version_credencial AS "version"
    FROM usuarios
    WHERE empresa_id = ${cuenta.empresaId} AND id = ${cuenta.usuarioId} AND ${CUENTA_HABILITADA}
    FOR UPDATE`;
  return filas[0]?.version ?? null;
}

async function tieneFactor(tx: Transaccion, cuenta: Cuenta): Promise<boolean> {
  const filas = await tx.$queryRaw<{ tiene: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM mfa_totp_cuenta
      WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}
        AND confirmado_en IS NOT NULL
    ) OR EXISTS (
      SELECT 1 FROM mfa_passkeys_cuenta
      WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}
    ) AS "tiene"`;
  return filas[0]?.tiene === true;
}

async function completarIngreso(
  tx: Transaccion,
  cuenta: ConIngreso,
  version: number,
): Promise<boolean> {
  if (cuenta.ingresoId === undefined) {
    return true;
  }
  const filas = await tx.$executeRaw`
    UPDATE mfa_ingresos_cuenta SET completado_en = now()
    WHERE id = ${cuenta.ingresoId} AND empresa_id = ${cuenta.empresaId}
      AND usuario_id = ${cuenta.usuarioId} AND completado_en IS NULL
      AND now() < vence_en AND version_credencial = ${version}`;
  if (filas !== 1) {
    return false;
  }
  if (cuenta.aceptaciones) {
    await completarAceptaciones(tx, cuenta, cuenta.aceptaciones);
  }
  await tx.$executeRaw`
    UPDATE usuarios SET activo = true, activada_en = now(), actualizado_en = now()
    WHERE empresa_id = ${cuenta.empresaId} AND id = ${cuenta.usuarioId} AND activada_en IS NULL
      AND contrasena_hash IS NOT NULL AND correo_verificado_en IS NOT NULL`;
  return true;
}

async function subirVersion(tx: Transaccion, cuenta: Cuenta): Promise<number> {
  const filas = await tx.$queryRaw<{ version: number }[]>`
    UPDATE usuarios SET version_credencial = version_credencial + 1
    WHERE empresa_id = ${cuenta.empresaId} AND id = ${cuenta.usuarioId}
    RETURNING version_credencial AS "version"`;
  return filas[0].version;
}

async function insertarCodigos(tx: Transaccion, cuenta: Cuenta, hashes: string[]): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO mfa_codigos_recuperacion_cuenta (empresa_id, usuario_id, codigo_hash)
    SELECT ${cuenta.empresaId}, ${cuenta.usuarioId}, codigo
    FROM unnest(${hashes}::text[]) AS codigo`;
}

async function reemplazarCodigos(tx: Transaccion, cuenta: Cuenta, hashes: string[]): Promise<void> {
  await tx.$executeRaw`
    DELETE FROM mfa_codigos_recuperacion_cuenta
    WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}`;
  await insertarCodigos(tx, cuenta, hashes);
}

async function codigosDeshabilitados(tx: Transaccion, cuenta: Cuenta): Promise<boolean> {
  const filas = await tx.$queryRaw<{ fallos: number }[]>`
    SELECT codigos_recuperacion_fallos AS "fallos" FROM usuarios
    WHERE empresa_id = ${cuenta.empresaId} AND id = ${cuenta.usuarioId}`;
  return (filas[0]?.fallos ?? MAXIMO_FALLOS_CODIGOS) >= MAXIMO_FALLOS_CODIGOS;
}

async function reiniciarFallosCodigos(tx: Transaccion, cuenta: Cuenta): Promise<void> {
  await tx.$executeRaw`
    UPDATE usuarios SET codigos_recuperacion_fallos = 0
    WHERE empresa_id = ${cuenta.empresaId} AND id = ${cuenta.usuarioId}
      AND codigos_recuperacion_fallos > 0`;
}

async function consumirDesafio(
  tx: Transaccion,
  cuenta: Cuenta,
  tipo: TipoDesafio,
  hashDesafio: string,
  version: number,
): Promise<boolean> {
  const filas = await tx.$executeRaw`
    UPDATE mfa_desafios_cuenta SET usado_en = now()
    WHERE desafio_hash = ${hashDesafio} AND empresa_id = ${cuenta.empresaId}
      AND usuario_id = ${cuenta.usuarioId} AND tipo = ${tipo}::tipo_desafio_mfa_cuenta
      AND usado_en IS NULL AND now() < vence_en AND version_credencial = ${version}`;
  return filas === 1;
}

@Injectable()
export class MfaCuentaRepository {
  constructor(private readonly prisma: PrismaService) {}

  enTransaccion<T>(empresaId: number, operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresaDeSesion(empresaId, operacion);
  }

  crearIngreso(
    datos: {
      empresaId: number;
      usuarioId: number;
      metodo: MetodoIngreso;
      identificadorHash: string;
      verificacion?: ContrasenaVerificada;
    },
    enCurso?: Transaccion,
  ): Promise<ResultadoCrearIngreso> {
    async function crear(tx: Transaccion): Promise<ResultadoCrearIngreso> {
      const cuentas = await tx.$queryRaw<
        { version: number; contrasenaHash: string; verificado: boolean }[]
      >`
        SELECT version_credencial AS "version", contrasena_hash AS "contrasenaHash",
          correo_verificado_en IS NOT NULL AS "verificado"
        FROM usuarios
        WHERE empresa_id = ${datos.empresaId} AND id = ${datos.usuarioId} AND ${CUENTA_HABILITADA}
        FOR UPDATE`;
      const cuenta = cuentas[0];
      if (!cuenta) {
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
      if (verificacion?.hashNuevo) {
        const actualizadas = await tx.$queryRaw<{ version: number }[]>`
          UPDATE usuarios SET contrasena_hash = ${verificacion.hashNuevo}
          WHERE empresa_id = ${datos.empresaId} AND id = ${datos.usuarioId}
          RETURNING version_credencial AS "version"`;
        cuenta.version = actualizadas[0].version;
      }
      const filas = await tx.$queryRaw<{ venceEn: Date }[]>`
        INSERT INTO mfa_ingresos_cuenta
          (empresa_id, usuario_id, identificador_hash, metodo, version_credencial, vence_en)
        VALUES (${datos.empresaId}, ${datos.usuarioId}, ${datos.identificadorHash},
          ${datos.metodo}::metodo_ingreso_mfa_cuenta, ${cuenta.version},
          CURRENT_TIMESTAMP + interval '10 minutes')
        RETURNING vence_en AS "venceEn"`;
      return {
        resultado: 'creado',
        venceEn: filas[0].venceEn,
        tieneFactor: await tieneFactor(tx, datos),
      };
    }
    return enCurso ? crear(enCurso) : this.prisma.enEmpresaDeSesion(datos.empresaId, crear);
  }

  buscarIngreso(empresaId: number, identificadorHash: string): Promise<IngresoVigente | null> {
    return this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      const filas = await tx.$queryRaw<Omit<IngresoVigente, 'tieneFactor'>[]>`
        SELECT i.id, i.empresa_id AS "empresaId", i.usuario_id AS "usuarioId",
          i.metodo::text AS "metodo", i.version_credencial AS "versionCredencial",
          i.vence_en AS "venceEn"
        FROM mfa_ingresos_cuenta i
        JOIN usuarios u ON u.empresa_id = i.empresa_id AND u.id = i.usuario_id
        WHERE i.identificador_hash = ${identificadorHash} AND i.empresa_id = ${empresaId}
          AND i.completado_en IS NULL AND now() < i.vence_en
          AND ${CUENTA_U_HABILITADA} AND u.version_credencial = i.version_credencial`;
      const ingreso = filas[0];
      if (!ingreso) {
        return null;
      }
      return { ...ingreso, tieneFactor: await tieneFactor(tx, ingreso) };
    });
  }

  async datosCuenta(cuenta: Cuenta): Promise<DatosCuentaMfa | null> {
    const filas = await this.prisma.enEmpresaDeSesion(cuenta.empresaId, function (tx) {
      return tx.$queryRaw<DatosCuentaMfa[]>`
        SELECT u.nombre, u.correo, u.telefono, e.codigo_empresa AS "codigoEmpresa",
          (e.activa AND e.estado_operativo = 'activa') AS "empresaOperativa",
          (e.activa AND e.estado_operativo = 'suspendida' AND u.clase = 'dueno'
            AND u.activada_en IS NOT NULL) AS "admiteSoloLectura",
          (e.activa AND e.estado_operativo = 'suspendida'
            AND u.clase <> 'dueno') AS "impedidaPorSuspension"
        FROM usuarios u
        JOIN empresas e ON e.id = u.empresa_id
        WHERE u.empresa_id = ${cuenta.empresaId} AND u.id = ${cuenta.usuarioId} AND ${CUENTA_U_HABILITADA}`;
    });
    return filas[0] ?? null;
  }

  estado(cuenta: Cuenta): Promise<EstadoFactores> {
    return this.prisma.enEmpresaDeSesion(cuenta.empresaId, async function (tx) {
      const passkeys = await tx.$queryRaw<FilaPasskey[]>`
        SELECT id, credencial_id, clave_publica, contador, transportes, creado_en, ultimo_uso_en
        FROM mfa_passkeys_cuenta
        WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}
        ORDER BY id`;
      const resumen = await tx.$queryRaw<{ totp: boolean; codigos: number }[]>`
        SELECT EXISTS (
          SELECT 1 FROM mfa_totp_cuenta
          WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}
            AND confirmado_en IS NOT NULL
        ) AS "totp",
        (SELECT count(*)::int FROM mfa_codigos_recuperacion_cuenta
          WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}
            AND usado_en IS NULL) AS "codigos"`;
      const deshabilitados = await codigosDeshabilitados(tx, cuenta);
      return {
        passkeys: passkeys.map(function (fila) {
          return {
            id: fila.id,
            credencialId: fila.credencial_id,
            clavePublica: new Uint8Array(fila.clave_publica),
            contador: Number(fila.contador),
            transportes: fila.transportes,
            creadaEn: fila.creado_en,
            ultimoUsoEn: fila.ultimo_uso_en,
          };
        }),
        totp: resumen[0]?.totp === true,
        codigosDisponibles: deshabilitados ? 0 : (resumen[0]?.codigos ?? 0),
        codigosDeshabilitados: deshabilitados,
      };
    });
  }

  totp(cuenta: Cuenta, confirmado: boolean): Promise<TotpGuardado | null> {
    return this.prisma.enEmpresaDeSesion(cuenta.empresaId, async function (tx) {
      const filas = await tx.$queryRaw<{ secretoCifrado: string; ultimoPaso: bigint | null }[]>`
        SELECT secreto_cifrado AS "secretoCifrado", ultimo_paso AS "ultimoPaso"
        FROM mfa_totp_cuenta
        WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}
          AND (confirmado_en IS NOT NULL) = ${confirmado}`;
      const fila = filas[0];
      return fila
        ? {
            secretoCifrado: fila.secretoCifrado,
            ultimoPaso: fila.ultimoPaso === null ? null : Number(fila.ultimoPaso),
          }
        : null;
    });
  }

  registrarTotpPendiente(cuenta: ConIngreso, secretoCifrado: string): Promise<boolean> {
    return this.prisma.enEmpresaDeSesion(cuenta.empresaId, async function (tx) {
      const version = await bloquearCuenta(tx, cuenta);
      if (version === null) {
        return false;
      }
      if (cuenta.ingresoId !== undefined && (await tieneFactor(tx, cuenta))) {
        return false;
      }
      await tx.$executeRaw`
        DELETE FROM mfa_totp_cuenta
        WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}
          AND confirmado_en IS NULL`;
      await tx.$executeRaw`
        INSERT INTO mfa_totp_cuenta (empresa_id, usuario_id, secreto_cifrado)
        VALUES (${cuenta.empresaId}, ${cuenta.usuarioId}, ${secretoCifrado})`;
      return true;
    });
  }

  confirmarTotp(
    cuenta: ConIngreso,
    paso: number,
    hashesCodigos: string[] | null,
  ): Promise<ResultadoCambio> {
    return this.prisma.enEmpresaDeSesion(cuenta.empresaId, async function (tx) {
      const version = await bloquearCuenta(tx, cuenta);
      if (version === null) {
        return null;
      }
      if (cuenta.ingresoId !== undefined && (await tieneFactor(tx, cuenta))) {
        return null;
      }
      if (!(await completarIngreso(tx, cuenta, version))) {
        return null;
      }
      await tx.$executeRaw`
        DELETE FROM mfa_totp_cuenta
        WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}
          AND confirmado_en IS NOT NULL`;
      const confirmados = await tx.$executeRaw`
        UPDATE mfa_totp_cuenta SET confirmado_en = now(), ultimo_paso = ${paso}
        WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}
          AND confirmado_en IS NULL`;
      if (confirmados !== 1) {
        throw new Error('El TOTP pendiente desapareció durante la confirmación.');
      }
      if (hashesCodigos) {
        await reemplazarCodigos(tx, cuenta, hashesCodigos);
      }
      return { version: await subirVersion(tx, cuenta) };
    });
  }

  verificarTotp(cuenta: ConIngreso, paso: number): Promise<ResultadoCambio> {
    return this.prisma.enEmpresaDeSesion(cuenta.empresaId, async function (tx) {
      const version = await bloquearCuenta(tx, cuenta);
      if (version === null) {
        return null;
      }
      const filas = await tx.$executeRaw`
        UPDATE mfa_totp_cuenta SET ultimo_paso = ${paso}
        WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}
          AND confirmado_en IS NOT NULL AND COALESCE(ultimo_paso, -1) < ${paso}`;
      if (filas !== 1 || !(await completarIngreso(tx, cuenta, version))) {
        return null;
      }
      return { version };
    });
  }

  codigosVigentes(cuenta: Cuenta): Promise<CodigosVigentes> {
    return this.prisma.enEmpresaDeSesion(cuenta.empresaId, async function (tx) {
      const codigos = await tx.$queryRaw<CodigoGuardado[]>`
        SELECT id, codigo_hash AS "hash" FROM mfa_codigos_recuperacion_cuenta
        WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}
          AND usado_en IS NULL
        ORDER BY id`;
      return { codigos, deshabilitados: await codigosDeshabilitados(tx, cuenta) };
    });
  }

  async registrarFalloCodigo(cuenta: Cuenta): Promise<void> {
    await this.prisma.enEmpresaDeSesion(cuenta.empresaId, function (tx) {
      return tx.$executeRaw`
        UPDATE usuarios SET codigos_recuperacion_fallos = codigos_recuperacion_fallos + 1
        WHERE empresa_id = ${cuenta.empresaId} AND id = ${cuenta.usuarioId}
          AND codigos_recuperacion_fallos < ${MAXIMO_FALLOS_CODIGOS}`;
    });
  }

  async canjearCodigo(
    tx: Transaccion,
    cuenta: ConIngreso,
    codigoId: number,
    hashReemplazo: string,
  ): Promise<CambioDeCodigos> {
    const version = await bloquearCuenta(tx, cuenta);
    if (
      version === null ||
      (await codigosDeshabilitados(tx, cuenta)) ||
      !(await completarIngreso(tx, cuenta, version))
    ) {
      throw new CodigoNoCanjeado();
    }
    const filas = await tx.$executeRaw`
      UPDATE mfa_codigos_recuperacion_cuenta SET usado_en = now()
      WHERE id = ${codigoId} AND empresa_id = ${cuenta.empresaId}
        AND usuario_id = ${cuenta.usuarioId} AND usado_en IS NULL`;
    if (filas !== 1) {
      throw new CodigoYaUsado();
    }
    await insertarCodigos(tx, cuenta, [hashReemplazo]);
    await reiniciarFallosCodigos(tx, cuenta);
    return { version, correos: await direccionesDeAviso(tx, cuenta) };
  }

  async retirarFactores(tx: Transaccion, { empresaId, usuarioId }: Cuenta): Promise<void> {
    await tx.$executeRaw`
      DELETE FROM mfa_totp_cuenta WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}`;
    await tx.$executeRaw`
      DELETE FROM mfa_passkeys_cuenta WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}`;
    await tx.$executeRaw`
      DELETE FROM mfa_codigos_recuperacion_cuenta
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}`;
  }

  crearDesafio(cuenta: Cuenta, tipo: TipoDesafio, hashDesafio: string): Promise<boolean> {
    return this.prisma.enEmpresaDeSesion(cuenta.empresaId, async function (tx) {
      const filas = await tx.$executeRaw`
        INSERT INTO mfa_desafios_cuenta
          (empresa_id, usuario_id, tipo, desafio_hash, version_credencial, vence_en)
        SELECT u.empresa_id, u.id, ${tipo}::tipo_desafio_mfa_cuenta, ${hashDesafio},
          u.version_credencial, CURRENT_TIMESTAMP + interval '5 minutes'
        FROM usuarios u
        WHERE u.empresa_id = ${cuenta.empresaId} AND u.id = ${cuenta.usuarioId} AND ${CUENTA_U_HABILITADA}`;
      return filas === 1;
    });
  }

  registrarPasskey(
    cuenta: ConIngreso,
    hashDesafio: string,
    passkey: PasskeyNueva,
    hashesCodigos: string[] | null,
  ): Promise<ResultadoCambio> {
    return this.prisma.enEmpresaDeSesion(cuenta.empresaId, async function (tx) {
      const version = await bloquearCuenta(tx, cuenta);
      if (version === null) {
        return null;
      }
      if (!(await consumirDesafio(tx, cuenta, 'registro', hashDesafio, version))) {
        return null;
      }
      if (cuenta.ingresoId !== undefined && (await tieneFactor(tx, cuenta))) {
        return null;
      }
      if (!(await completarIngreso(tx, cuenta, version))) {
        return null;
      }
      const repetidas = await tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM mfa_passkeys_cuenta
        WHERE empresa_id = ${cuenta.empresaId} AND credencial_id = ${passkey.credencialId}`;
      if (repetidas.length > 0) {
        return null;
      }
      await tx.$executeRaw`
        INSERT INTO mfa_passkeys_cuenta
          (empresa_id, usuario_id, credencial_id, clave_publica, contador, transportes)
        VALUES (${cuenta.empresaId}, ${cuenta.usuarioId}, ${passkey.credencialId},
          ${Buffer.from(passkey.clavePublica)}::bytea, ${passkey.contador}::bigint,
          ${passkey.transportes}::text[])`;
      if (hashesCodigos) {
        await reemplazarCodigos(tx, cuenta, hashesCodigos);
      }
      return { version: await subirVersion(tx, cuenta) };
    });
  }

  verificarPasskey(
    cuenta: ConIngreso,
    hashDesafio: string,
    passkeyId: number,
    contador: number,
  ): Promise<ResultadoCambio> {
    return this.prisma.enEmpresaDeSesion(cuenta.empresaId, async function (tx) {
      const version = await bloquearCuenta(tx, cuenta);
      if (version === null) {
        return null;
      }
      if (!(await consumirDesafio(tx, cuenta, 'autenticacion', hashDesafio, version))) {
        return null;
      }
      const filas = await tx.$executeRaw`
        UPDATE mfa_passkeys_cuenta
        SET contador = GREATEST(contador, ${contador}::bigint), ultimo_uso_en = now()
        WHERE id = ${passkeyId} AND empresa_id = ${cuenta.empresaId}
          AND usuario_id = ${cuenta.usuarioId}`;
      if (filas !== 1 || !(await completarIngreso(tx, cuenta, version))) {
        return null;
      }
      return { version };
    });
  }

  async eliminarPasskey(
    tx: Transaccion,
    cuenta: Cuenta,
    passkeyId: number,
  ): Promise<ResultadoEliminacion> {
    if ((await bloquearCuenta(tx, cuenta)) === null) {
      return null;
    }
    const borradas = await tx.$executeRaw`
      DELETE FROM mfa_passkeys_cuenta
      WHERE id = ${passkeyId} AND empresa_id = ${cuenta.empresaId}
        AND usuario_id = ${cuenta.usuarioId}`;
    return borradas === 1 ? this.conFactorRestante(tx, cuenta) : null;
  }

  async eliminarTotp(tx: Transaccion, cuenta: Cuenta): Promise<ResultadoEliminacion> {
    if ((await bloquearCuenta(tx, cuenta)) === null) {
      return null;
    }
    const borradas = await tx.$executeRaw`
      DELETE FROM mfa_totp_cuenta
      WHERE empresa_id = ${cuenta.empresaId} AND usuario_id = ${cuenta.usuarioId}`;
    return borradas > 0 ? this.conFactorRestante(tx, cuenta) : null;
  }

  private async conFactorRestante(tx: Transaccion, cuenta: Cuenta): Promise<ResultadoEliminacion> {
    return (await tieneFactor(tx, cuenta)) ? { version: await subirVersion(tx, cuenta) } : 'ultimo';
  }

  async regenerarCodigos(
    tx: Transaccion,
    cuenta: Cuenta,
    hashesCodigos: string[],
  ): Promise<CambioDeCodigos | null> {
    if ((await bloquearCuenta(tx, cuenta)) === null || !(await tieneFactor(tx, cuenta))) {
      return null;
    }
    await reemplazarCodigos(tx, cuenta, hashesCodigos);
    await reiniciarFallosCodigos(tx, cuenta);
    return {
      version: await subirVersion(tx, cuenta),
      correos: await direccionesDeAviso(tx, cuenta),
    };
  }
}
