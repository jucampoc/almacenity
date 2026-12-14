import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../seguridad.repository';

export interface CuentaPorCorreo {
  id: number;
  clase: string;
  activadaEn: Date | null;
  contrasenaHash: string | null;
}

export interface DatosCuentaCliente {
  nombre: string;
  correo: string;
  contrasenaHash: string;
}

export interface CodigoPendiente {
  id: number;
  codigoHash: string;
  intentos: number;
  vigente: boolean;
}

@Injectable()
export class RegistroClientesRepository {
  constructor(private readonly prisma: PrismaService) {}

  enEmpresa<T>(empresaId: number, operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresaDeSesion(empresaId, operacion);
  }

  async bloquearCuentaPorCorreo(
    tx: Transaccion,
    empresaId: number,
    correo: string,
  ): Promise<CuentaPorCorreo | null> {
    const filas = await tx.$queryRaw<CuentaPorCorreo[]>`
      SELECT id, clase::text AS clase, activada_en AS "activadaEn", contrasena_hash AS "contrasenaHash"
      FROM usuarios
      WHERE empresa_id = ${empresaId} AND lower(btrim(correo)) = ${correo}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async rolCliente(tx: Transaccion, empresaId: number): Promise<number | null> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM roles WHERE empresa_id = ${empresaId} AND clase = 'cliente' FOR SHARE`;
    return filas[0]?.id ?? null;
  }

  async crearPendiente(
    tx: Transaccion,
    empresaId: number,
    rolId: number,
    datos: DatosCuentaCliente,
  ): Promise<number> {
    const creada = await tx.usuario.create({
      data: {
        empresaId,
        nombre: datos.nombre,
        correo: datos.correo,
        telefono: null,
        clase: 'cliente',
        rolId,
        contrasenaHash: datos.contrasenaHash,
        activo: false,
        activadaEn: null,
      },
      select: { id: true },
    });
    return creada.id;
  }

  async actualizarPendiente(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    datos: DatosCuentaCliente,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE usuarios SET nombre = ${datos.nombre}, contrasena_hash = ${datos.contrasenaHash},
        actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND id = ${usuarioId} AND activada_en IS NULL
        AND clase = 'cliente'`;
  }

  async invalidarCodigos(tx: Transaccion, empresaId: number, usuarioId: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE codigos_verificacion_cuenta SET invalidado_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND proposito = 'registro_cliente' AND usado_en IS NULL AND invalidado_en IS NULL`;
  }

  async crearCodigo(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    codigoHash: string,
    vigenciaMs: number,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO codigos_verificacion_cuenta (empresa_id, usuario_id, proposito, codigo_hash, creado_en, vence_en)
      VALUES (${empresaId}, ${usuarioId}, 'registro_cliente', ${codigoHash}, now(),
        now() + ${vigenciaMs}::int * interval '1 millisecond')`;
  }

  async bloquearCodigoPendiente(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
  ): Promise<CodigoPendiente | null> {
    const filas = await tx.$queryRaw<CodigoPendiente[]>`
      SELECT id, codigo_hash AS "codigoHash", intentos, vence_en > now() AS vigente
      FROM codigos_verificacion_cuenta
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND proposito = 'registro_cliente' AND usado_en IS NULL AND invalidado_en IS NULL
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async registrarIntentoFallido(tx: Transaccion, id: number, agotado: boolean): Promise<void> {
    await tx.$executeRaw`
      UPDATE codigos_verificacion_cuenta
      SET intentos = intentos + 1,
        invalidado_en = CASE WHEN ${agotado} THEN now() ELSE invalidado_en END,
        actualizado_en = now()
      WHERE id = ${id}`;
  }

  async usarCodigo(tx: Transaccion, id: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE codigos_verificacion_cuenta SET usado_en = now(), actualizado_en = now()
      WHERE id = ${id} AND usado_en IS NULL AND invalidado_en IS NULL`;
  }

  async verificarCorreo(tx: Transaccion, empresaId: number, usuarioId: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE usuarios SET correo_verificado_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND id = ${usuarioId}`;
  }

  async autorizarPromociones(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    version: string,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO autorizaciones_promociones (empresa_id, usuario_id, canal, version)
      VALUES (${empresaId}, ${usuarioId}, 'correo', ${version})`;
  }
}
