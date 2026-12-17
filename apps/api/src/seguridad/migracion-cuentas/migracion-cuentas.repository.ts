import { Injectable } from '@nestjs/common';
import type {
  MomentoComprobacionMigracion,
  SituacionCuentaMigracion,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../seguridad.repository';
import { PROPOSITO_MIGRACION } from '../enlaces/vigencias-enlaces';
import {
  TABLAS_COMPROBADAS,
  type CuentaPorMigrar,
  type HuellaTabla,
} from './reglas-migracion-cuentas';

export interface EmpresaPorMigrar {
  id: number;
  codigo: string;
  operativa: boolean;
}

export interface MigracionRegistrada {
  id: number;
  estado: 'en_curso' | 'revertida';
  iniciadaEn: Date;
}

export interface OrigenDatos {
  datosFicticios: boolean;
  copiaReferencia: string | null;
}

@Injectable()
export class MigracionCuentasRepository {
  constructor(private readonly prisma: PrismaService) {}

  enEmpresa<T>(empresaId: number, operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresaDeSesion(empresaId, operacion);
  }

  async baseActual(): Promise<string> {
    const filas = await this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.$queryRaw<{ base: string }[]>`SELECT current_database()::text AS base`;
    });
    return filas[0].base;
  }

  async empresa(codigo: string): Promise<EmpresaPorMigrar | null> {
    const empresa = await this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.empresa.findUnique({
        where: { codigoEmpresa: codigo },
        select: { id: true, activa: true, estadoOperativo: true },
      });
    });
    return empresa
      ? {
          id: empresa.id,
          codigo,
          operativa: empresa.activa && empresa.estadoOperativo === 'activa',
        }
      : null;
  }

  async bloquearEmpresa(tx: Transaccion, empresaId: number): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(7309, ${empresaId}::int)`;
  }

  async ultima(tx: Transaccion, empresaId: number): Promise<MigracionRegistrada | null> {
    const filas = await tx.$queryRaw<MigracionRegistrada[]>`
      SELECT id, estado::text AS estado, iniciada_en AS "iniciadaEn"
      FROM migraciones_cuentas WHERE empresa_id = ${empresaId} ORDER BY id DESC LIMIT 1`;
    return filas[0] ?? null;
  }

  async crear(
    tx: Transaccion,
    empresaId: number,
    origen: OrigenDatos,
  ): Promise<MigracionRegistrada> {
    const filas = await tx.$queryRaw<MigracionRegistrada[]>`
      INSERT INTO migraciones_cuentas (empresa_id, datos_ficticios, copia_referencia)
      VALUES (${empresaId}, ${origen.datosFicticios}, ${origen.copiaReferencia})
      RETURNING id, estado::text AS estado, iniciada_en AS "iniciadaEn"`;
    return filas[0];
  }

  async marcarRevertida(tx: Transaccion, empresaId: number, migracionId: number): Promise<void> {
    await tx.$executeRaw`
      UPDATE migraciones_cuentas SET estado = 'revertida', revertida_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND id = ${migracionId} AND estado = 'en_curso'`;
  }

  cuentas(tx: Transaccion, empresaId: number): Promise<CuentaPorMigrar[]> {
    return tx.$queryRaw<CuentaPorMigrar[]>`
      SELECT u.id, u.correo, u.correo_verificado_en IS NOT NULL AS verificada, u.activo,
        u.activada_en IS NOT NULL AS activada, c.id AS "clienteId",
        (SELECT count(DISTINCT a.finalidad) = 2 FROM aceptaciones_cuenta a
          WHERE a.empresa_id = u.empresa_id AND a.usuario_id = u.id) AS "conAceptaciones",
        EXISTS (SELECT 1 FROM enlaces_cuenta l
          WHERE l.empresa_id = u.empresa_id AND l.usuario_id = u.id
            AND l.proposito = ${PROPOSITO_MIGRACION}::proposito_enlace_cuenta
            AND l.usado_en IS NULL AND l.invalidado_en IS NULL AND now() < l.vence_en
            AND l.correo = lower(btrim(u.correo))) AS "invitacionVigente"
      FROM usuarios u
      LEFT JOIN clientes c ON c.empresa_id = u.empresa_id AND c.usuario_id = u.id
      WHERE u.empresa_id = ${empresaId}
      ORDER BY u.id`;
  }

  async registrarDetalle(
    tx: Transaccion,
    empresaId: number,
    migracionId: number,
    cuentas: { usuarioId: number; clienteId: number | null; situacion: SituacionCuentaMigracion }[],
  ): Promise<void> {
    await tx.detalleMigracionCuentas.createMany({
      data: cuentas.map(function (cuenta) {
        return { empresaId, migracionId, ...cuenta };
      }),
    });
  }

  async perfilesCambiados(
    tx: Transaccion,
    empresaId: number,
    migracionId: number,
  ): Promise<number[]> {
    const filas = await tx.$queryRaw<{ clienteId: number }[]>`
      SELECT d.cliente_id AS "clienteId"
      FROM migraciones_cuentas_detalle d
      JOIN clientes c ON c.empresa_id = d.empresa_id AND c.id = d.cliente_id
      WHERE d.empresa_id = ${empresaId} AND d.migracion_id = ${migracionId}
        AND c.usuario_id IS DISTINCT FROM d.usuario_id AND c.vinculo_separado_en IS NULL
      ORDER BY d.cliente_id`;
    return filas.map(function (fila) {
      return fila.clienteId;
    });
  }

  async huellas(
    tx: Transaccion,
    empresaId: number,
    hasta: Date,
    iniciales: HuellaTabla[] | null,
  ): Promise<HuellaTabla[]> {
    const huellas: HuellaTabla[] = [];
    for (const { tabla, columnas, filtro } of TABLAS_COMPROBADAS) {
      const inicial = iniciales?.find(function (huella) {
        return huella.tabla === tabla;
      });
      const filas = await tx.$queryRawUnsafe<Omit<HuellaTabla, 'tabla'>[]>(
        `SELECT coalesce(max(f.id), 0)::int AS maximo, count(*)::int AS total,
           md5(coalesce(string_agg(md5(f.fila), '' ORDER BY f.id), '')) AS huella
         FROM (SELECT id, ROW(${columnas})::text AS fila FROM ${tabla}
           WHERE empresa_id = $1 AND $2::timestamptz IS NOT NULL AND id <= $3
             AND ${filtro ?? 'true'}) f`,
        empresaId,
        hasta,
        inicial?.maximo ?? 2_147_483_647,
      );
      huellas.push({ tabla, ...filas[0] });
    }
    return huellas;
  }

  async huellasIniciales(
    tx: Transaccion,
    empresaId: number,
    migracionId: number,
  ): Promise<HuellaTabla[]> {
    const inicial = await tx.comprobacionMigracionCuentas.findFirstOrThrow({
      where: { empresaId, migracionId, momento: 'inicial' },
      select: { resultados: true },
    });
    return (inicial.resultados as unknown as { tablas: HuellaTabla[] }).tablas;
  }

  async registrarComprobacion(
    tx: Transaccion,
    empresaId: number,
    migracionId: number,
    momento: MomentoComprobacionMigracion,
    correcta: boolean,
    resultados: object,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO comprobaciones_migracion_cuentas
        (empresa_id, migracion_id, momento, correcta, resultados)
      VALUES (${empresaId}, ${migracionId}, ${momento}::momento_comprobacion_migracion, ${correcta},
        ${JSON.stringify(resultados)}::jsonb)`;
  }

  invalidarInvitaciones(tx: Transaccion, empresaId: number): Promise<number> {
    return tx.$executeRaw`
      UPDATE enlaces_cuenta SET invalidado_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND proposito = ${PROPOSITO_MIGRACION}::proposito_enlace_cuenta
        AND usado_en IS NULL AND invalidado_en IS NULL`;
  }

  async invalidarInvitacion(empresaId: number, usuarioId: number): Promise<void> {
    await this.enEmpresa(empresaId, async function (tx) {
      await tx.$executeRaw`
        UPDATE enlaces_cuenta SET invalidado_en = now(), actualizado_en = now()
        WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
          AND proposito = ${PROPOSITO_MIGRACION}::proposito_enlace_cuenta
          AND usado_en IS NULL AND invalidado_en IS NULL`;
    });
  }
}
