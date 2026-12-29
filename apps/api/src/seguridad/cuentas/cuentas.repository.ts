import { Injectable } from '@nestjs/common';
import type { ClaseUsuario, FinalidadAceptacion } from '@almacenity/tipos';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import { PrismaService } from '../../prisma/prisma.service';
import { noSirveComoAcceso } from './direcciones-empresa';
import { liberarTelefonoDePendientes, telefonoDeCuentaActivada } from './telefono-pendiente';
import type { Transaccion } from '../seguridad.repository';

export const PERMISO_ADMINISTRATIVO_TIENDA = 'empleados.gestionar';

export interface RolInvitable {
  id: number;
  clase: ClaseUsuario;
  administrativo: boolean;
}

export interface CuentaGestionada {
  id: number;
  clase: ClaseUsuario;
  rolId: number | null;
  activo: boolean;
  activadaEn: Date | null;
  correo: string | null;
  verificado: boolean;
  administrativo: boolean;
}

export interface DatosCuentaPendiente {
  nombre: string;
  correo: string;
  telefono: string | null;
  clase: ClaseUsuario;
  rolId: number;
}

export interface DatosCrearCuentaConCredenciales {
  empresaId: number;
  nombre: string;
  nombreUsuario: string;
  contrasenaHash: string;
  correo: string | null;
  telefono: string | null;
  rolId: number;
  clase: ClaseUsuario;
}

export interface EmpresaDeEnlace {
  id: number;
  codigoEmpresa: string;
}

export interface RequisitosCuenta {
  id: number;
  clase: ClaseUsuario;
  permisos: string[];
  activo: boolean;
  activadaEn: Date | null;
  correo: string | null;
  verificado: boolean;
  tieneContrasena: boolean;
}

export interface InvitacionVigente {
  usuarioId: number;
  nombre: string;
  correo: string;
  identificadorEmpresa: string;
  clase: ClaseUsuario;
  permisos: string[];
}

export interface AceptacionNueva {
  finalidad: FinalidadAceptacion;
  version: string;
}

export const PROPOSITOS_INVITACION_CUENTA: readonly PropositoEnlaceCuenta[] = [
  'invitacion_primer_administrador',
  'invitacion_empleado',
];

@Injectable()
export class CuentasRepository {
  constructor(private readonly prisma: PrismaService) {}

  async buscarEmpresaOperativa(codigo: string): Promise<EmpresaDeEnlace | null> {
    const empresa = await this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.empresa.findUnique({
        where: { codigoEmpresa: codigo },
        select: { id: true, activa: true, estadoOperativo: true, codigoEmpresa: true },
      });
    });
    if (!empresa || !empresa.activa || empresa.estadoOperativo !== 'activa') {
      return null;
    }
    return { id: empresa.id, codigoEmpresa: empresa.codigoEmpresa as string };
  }

  async buscarEmpresaOperativaPorIdentificador(
    identificador: string,
  ): Promise<EmpresaDeEnlace | null> {
    const empresa = await this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.empresa.findUnique({
        where: { identificador },
        select: { id: true, activa: true, estadoOperativo: true, codigoEmpresa: true },
      });
    });
    if (
      !empresa ||
      !empresa.activa ||
      empresa.estadoOperativo !== 'activa' ||
      !empresa.codigoEmpresa
    ) {
      return null;
    }
    return { id: empresa.id, codigoEmpresa: empresa.codigoEmpresa };
  }

  async codigoDeEmpresa(tx: Transaccion, empresaId: number): Promise<string | null> {
    const empresa = await tx.empresa.findUnique({
      where: { id: empresaId },
      select: { codigoEmpresa: true },
    });
    return empresa?.codigoEmpresa ?? null;
  }

  enEmpresa<T>(empresaId: number, operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresaDeSesion(empresaId, operacion);
  }

  async requisitos(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
  ): Promise<RequisitosCuenta | null> {
    const cuentas = await tx.$queryRaw<
      (Omit<RequisitosCuenta, 'permisos'> & { rolId: number | null })[]
    >`
      SELECT id, clase::text AS clase, activo, activada_en AS "activadaEn", correo,
        correo_verificado_en IS NOT NULL AS verificado, contrasena_hash IS NOT NULL AS "tieneContrasena",
        rol_id AS "rolId"
      FROM usuarios
      WHERE empresa_id = ${empresaId} AND id = ${usuarioId}
      FOR UPDATE`;
    const cuenta = cuentas[0];
    if (!cuenta) {
      return null;
    }
    const permisos = await tx.$queryRaw<{ permiso: string }[]>`
      SELECT rp.permiso FROM rol_permisos rp
      JOIN roles r ON r.id = rp.rol_id AND r.empresa_id = rp.empresa_id
      WHERE r.empresa_id = ${empresaId} AND r.id = ${cuenta.rolId}`;
    return {
      id: cuenta.id,
      clase: cuenta.clase,
      activo: cuenta.activo,
      activadaEn: cuenta.activadaEn,
      correo: cuenta.correo,
      verificado: cuenta.verificado,
      tieneContrasena: cuenta.tieneContrasena,
      permisos: permisos.map(function (fila) {
        return fila.permiso;
      }),
    };
  }

  async invitacionVigente(empresaId: number, tokenHash: string): Promise<InvitacionVigente | null> {
    return this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      const filas = await tx.$queryRaw<(Omit<InvitacionVigente, 'permisos'> & { rolId: number })[]>`
        SELECT u.id AS "usuarioId", u.nombre, l.correo, u.clase::text AS clase, u.rol_id AS "rolId",
          e.identificador AS "identificadorEmpresa"
        FROM enlaces_cuenta l
        JOIN usuarios u ON u.empresa_id = l.empresa_id AND u.id = l.usuario_id
        JOIN empresas e ON e.id = l.empresa_id
        WHERE l.empresa_id = ${empresaId} AND l.token_hash = ${tokenHash}
          AND l.proposito::text = ANY (${PROPOSITOS_INVITACION_CUENTA as string[]}::text[])
          AND l.usado_en IS NULL AND l.invalidado_en IS NULL AND now() < l.vence_en
          AND lower(btrim(u.correo)) = l.correo
          AND u.activada_en IS NULL`;
      const fila = filas[0];
      if (!fila) {
        return null;
      }
      const permisos = await tx.$queryRaw<{ permiso: string }[]>`
        SELECT permiso FROM rol_permisos WHERE empresa_id = ${empresaId} AND rol_id = ${fila.rolId}`;
      return {
        usuarioId: fila.usuarioId,
        nombre: fila.nombre,
        correo: fila.correo,
        identificadorEmpresa: fila.identificadorEmpresa,
        clase: fila.clase,
        permisos: permisos.map(function (permiso) {
          return permiso.permiso;
        }),
      };
    });
  }

  async fijarDatosActivacion(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    nombre: string,
    contrasenaHash: string,
    activada: boolean,
    nombreUsuario: string | null = null,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE usuarios SET nombre = ${nombre}, contrasena_hash = ${contrasenaHash},
        nombre_usuario = COALESCE(${nombreUsuario}, nombre_usuario), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND id = ${usuarioId}
        AND (activada_en IS NOT NULL) = ${activada}`;
  }

  async registrarAceptaciones(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    aceptaciones: AceptacionNueva[],
  ): Promise<void> {
    for (const aceptacion of aceptaciones) {
      await tx.$executeRaw`
        INSERT INTO aceptaciones_cuenta (empresa_id, usuario_id, finalidad, version)
        VALUES (${empresaId}, ${usuarioId}, ${aceptacion.finalidad}::finalidad_aceptacion_cuenta,
          ${aceptacion.version})`;
    }
  }

  async activar(tx: Transaccion, empresaId: number, usuarioId: number): Promise<boolean> {
    const filas = await tx.$executeRaw`
      UPDATE usuarios SET activo = true, activada_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND id = ${usuarioId} AND activada_en IS NULL
        AND contrasena_hash IS NOT NULL AND correo_verificado_en IS NOT NULL`;
    return filas === 1;
  }

  async hashDeCuentaActiva(empresaId: number, usuarioId: number): Promise<string | null> {
    const filas = await this.enEmpresa(empresaId, function (tx) {
      return tx.$queryRaw<{ hash: string | null }[]>`
        SELECT contrasena_hash AS "hash" FROM usuarios
        WHERE empresa_id = ${empresaId} AND id = ${usuarioId} AND activo`;
    });
    return filas[0]?.hash ?? null;
  }

  async bloquearConHash(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    hash: string,
  ): Promise<boolean> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM usuarios
      WHERE empresa_id = ${empresaId} AND id = ${usuarioId} AND activo
        AND contrasena_hash = ${hash}
      FOR UPDATE`;
    return filas.length === 1;
  }

  async fijarContrasena(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    contrasenaHash: string,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE usuarios SET contrasena_hash = ${contrasenaHash}, actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND id = ${usuarioId}`;
  }

  async quitarVinculoGoogle(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
  ): Promise<boolean> {
    const filas = await tx.$executeRaw`
      DELETE FROM vinculos_google_cuenta
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}`;
    return filas === 1;
  }

  async invalidarPendientes(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    propositos: readonly PropositoEnlaceCuenta[],
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE enlaces_cuenta SET invalidado_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND proposito::text = ANY (${propositos as string[]}::text[])
        AND usado_en IS NULL AND invalidado_en IS NULL`;
  }

  async cuentaParaRestablecer(empresaId: number, correo: string): Promise<number | null> {
    const filas = await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM usuarios
        WHERE empresa_id = ${empresaId} AND lower(btrim(correo)) = ${correo}
          AND activo AND activada_en IS NOT NULL AND correo_verificado_en IS NOT NULL`;
    });
    return filas[0]?.id ?? null;
  }

  enEmpresaActual<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion);
  }

  async rolInvitable(tx: Transaccion, rolId: number): Promise<RolInvitable | null> {
    const filas = await tx.$queryRaw<RolInvitable[]>`
      SELECT r.id, r.clase::text AS clase,
        EXISTS (SELECT 1 FROM rol_permisos rp
          WHERE rp.empresa_id = r.empresa_id AND rp.rol_id = r.id
            AND rp.permiso = ${PERMISO_ADMINISTRATIVO_TIENDA}) AS administrativo
      FROM roles r
      WHERE r.empresa_id = ${empresaExigida()} AND r.id = ${rolId}
      FOR SHARE OF r`;
    return filas[0] ?? null;
  }

  async rolEmpleadoPredeterminado(tx: Transaccion): Promise<RolInvitable | null> {
    const filas = await tx.$queryRaw<RolInvitable[]>`
      SELECT r.id, r.clase::text AS clase,
        EXISTS (SELECT 1 FROM rol_permisos rp
          WHERE rp.empresa_id = r.empresa_id AND rp.rol_id = r.id
            AND rp.permiso = ${PERMISO_ADMINISTRATIVO_TIENDA}) AS administrativo
      FROM roles r
      WHERE r.empresa_id = ${empresaExigida()} AND r.predeterminado AND r.rol_origen = 'empleado'
        AND r.clase = 'empleado'
      ORDER BY r.id
      LIMIT 1
      FOR SHARE OF r`;
    return filas[0] ?? null;
  }

  async crearConCredenciales(
    tx: Transaccion,
    datos: DatosCrearCuentaConCredenciales,
  ): Promise<void> {
    await tx.usuario.create({
      data: {
        empresaId: datos.empresaId,
        nombre: datos.nombre.trim(),
        nombreUsuario: datos.nombreUsuario,
        contrasenaHash: datos.contrasenaHash,
        correo: datos.correo,
        telefono: datos.telefono,
        rolId: datos.rolId,
        clase: datos.clase,
        activo: true,
        activadaEn: new Date(),
      },
    });
  }

  async limiteDeUsuariosAlcanzado(tx: Transaccion): Promise<boolean> {
    const filas = await tx.$queryRaw<{ alcanzado: boolean }[]>`
      SELECT public.limite_usuarios_alcanzado() AS "alcanzado"`;
    return filas[0]?.alcanzado ?? false;
  }

  correoOcupado(tx: Transaccion, correo: string, exceptoId: number | null): Promise<boolean> {
    return noSirveComoAcceso(tx, empresaExigida(), correo, exceptoId);
  }

  telefonoOcupado(tx: Transaccion, telefono: string): Promise<boolean> {
    return telefonoDeCuentaActivada(tx, empresaExigida(), telefono);
  }

  async pendientePorCorreo(tx: Transaccion, correo: string): Promise<number | null> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM usuarios
      WHERE empresa_id = ${empresaExigida()} AND lower(btrim(correo)) = ${correo}
        AND activada_en IS NULL
      LIMIT 1`;
    return filas[0]?.id ?? null;
  }

  private async telefonoParaPendiente(
    tx: Transaccion,
    telefono: string | null,
  ): Promise<string | null> {
    if (telefono === null || (await this.telefonoOcupado(tx, telefono))) {
      return null;
    }
    await liberarTelefonoDePendientes(tx, empresaExigida(), telefono);
    return telefono;
  }

  async crearPendiente(tx: Transaccion, datos: DatosCuentaPendiente): Promise<{ id: number }> {
    const telefono = await this.telefonoParaPendiente(tx, datos.telefono);
    return tx.usuario.create({
      data: {
        empresaId: empresaExigida(),
        nombre: datos.nombre,
        correo: datos.correo,
        telefono,
        clase: datos.clase,
        rolId: datos.rolId,
        contrasenaHash: null,
        activo: false,
        activadaEn: null,
      },
      select: { id: true },
    });
  }

  async renovarPendiente(tx: Transaccion, id: number, datos: DatosCuentaPendiente): Promise<void> {
    const telefono = await this.telefonoParaPendiente(tx, datos.telefono);
    await tx.usuario.updateMany({
      where: { id, empresaId: empresaExigida(), activadaEn: null },
      data: {
        nombre: datos.nombre,
        telefono,
        clase: datos.clase,
        rolId: datos.rolId,
        contrasenaHash: null,
      },
    });
  }

  async bloquearGestionada(tx: Transaccion, id: number): Promise<CuentaGestionada | null> {
    const empresaId = empresaExigida();
    const filas = await tx.$queryRaw<Omit<CuentaGestionada, 'administrativo'>[]>`
      SELECT id, clase::text AS clase, rol_id AS "rolId", activo, activada_en AS "activadaEn", correo,
        correo_verificado_en IS NOT NULL AS verificado
      FROM usuarios
      WHERE empresa_id = ${empresaId} AND id = ${id}
      FOR UPDATE`;
    const cuenta = filas[0];
    if (!cuenta) {
      return null;
    }
    const permisos = await tx.$queryRaw<{ id: number }[]>`
      SELECT rp.id FROM roles r
      JOIN rol_permisos rp ON rp.empresa_id = r.empresa_id AND rp.rol_id = r.id
        AND rp.permiso = ${PERMISO_ADMINISTRATIVO_TIENDA}
      WHERE r.empresa_id = ${empresaId} AND r.id = ${cuenta.rolId}
      FOR SHARE OF r`;
    return {
      id: cuenta.id,
      clase: cuenta.clase,
      rolId: cuenta.rolId,
      activo: cuenta.activo,
      activadaEn: cuenta.activadaEn,
      correo: cuenta.correo,
      verificado: cuenta.verificado,
      administrativo: permisos.length > 0,
    };
  }

  async reiniciarPendiente(tx: Transaccion, id: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE usuarios SET contrasena_hash = NULL, actualizado_en = now()
      WHERE empresa_id = ${empresaExigida()} AND id = ${id} AND activada_en IS NULL`;
  }

  async hashDeCuenta(empresaId: number, usuarioId: number): Promise<string | null> {
    const filas = await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$queryRaw<{ hash: string | null }[]>`
        SELECT contrasena_hash AS hash FROM usuarios
        WHERE empresa_id = ${empresaId} AND id = ${usuarioId} AND activo`;
    });
    return filas[0]?.hash ?? null;
  }

  async correoDeCuenta(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
  ): Promise<string | null> {
    const filas = await tx.$queryRaw<{ correo: string | null }[]>`
      SELECT correo FROM usuarios WHERE empresa_id = ${empresaId} AND id = ${usuarioId}`;
    return filas[0]?.correo ?? null;
  }

  async correoDeEnlace(
    tx: Transaccion,
    empresaId: number,
    tokenHash: string,
  ): Promise<string | null> {
    const filas = await tx.$queryRaw<{ correo: string | null }[]>`
      SELECT u.correo FROM enlaces_cuenta l
      JOIN usuarios u ON u.empresa_id = l.empresa_id AND u.id = l.usuario_id
      WHERE l.empresa_id = ${empresaId} AND l.token_hash = ${tokenHash}`;
    return filas[0]?.correo ?? null;
  }
}
