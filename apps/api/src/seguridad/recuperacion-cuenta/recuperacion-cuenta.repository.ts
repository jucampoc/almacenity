import { Injectable } from '@nestjs/common';
import type { PerfilRecuperacion } from '@almacenity/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import type { CuentaRecuperacion } from '../correos-recuperacion/correos-recuperacion.repository';
import type { Transaccion } from '../seguridad.repository';

const REGLAS_RECUPERACION = 'recuperaciones_cuenta_reglas';

export interface ContactoRegistrado {
  correoId: number;
  usuarioId: number;
}

export interface RecuperacionAbierta {
  id: number;
  correoId: number;
  solicitadaEn: Date;
}

export function rechazadaPorReglas(error: unknown): boolean {
  return error instanceof Error && error.message.includes(REGLAS_RECUPERACION);
}

@Injectable()
export class RecuperacionCuentaRepository {
  constructor(private readonly prisma: PrismaService) {}

  enEmpresa<T>(empresaId: number, operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresaDeSesion(empresaId, operacion);
  }

  async contacto(empresaId: number, correo: string): Promise<ContactoRegistrado | null> {
    const filas = await this.enEmpresa(empresaId, function (tx) {
      return tx.$queryRaw<ContactoRegistrado[]>`
        SELECT id AS "correoId", usuario_id AS "usuarioId" FROM correos_recuperacion_cuenta
        WHERE empresa_id = ${empresaId} AND correo = ${correo} AND verificado_en IS NOT NULL
          AND disponible_desde <= now() AND (vigente_hasta IS NULL OR now() < vigente_hasta)
        ORDER BY id DESC
        LIMIT 1`;
    });
    return filas[0] ?? null;
  }

  async bloquearCuenta(
    tx: Transaccion,
    { empresaId, usuarioId }: CuentaRecuperacion,
  ): Promise<boolean> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM usuarios
      WHERE empresa_id = ${empresaId} AND id = ${usuarioId} AND activo AND activada_en IS NOT NULL
        AND correo_verificado_en IS NOT NULL
      FOR UPDATE`;
    return filas.length === 1;
  }

  async perfil(tx: Transaccion, usuarioId: number): Promise<PerfilRecuperacion | null> {
    const filas = await tx.$queryRaw<{ perfil: PerfilRecuperacion | null }[]>`
      SELECT public.perfil_para_recuperar(${usuarioId}::integer) AS "perfil"`;
    return filas[0]?.perfil ?? null;
  }

  async abrir(
    tx: Transaccion,
    { empresaId, usuarioId }: CuentaRecuperacion,
    correoId: number,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE recuperaciones_cuenta SET anulada_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND contacto_demostrado_en IS NULL AND anulada_en IS NULL`;
    await tx.$executeRaw`
      INSERT INTO recuperaciones_cuenta (empresa_id, usuario_id, correo_id)
      VALUES (${empresaId}, ${usuarioId}, ${correoId})`;
  }

  async sinPrueba(
    tx: Transaccion,
    { empresaId, usuarioId }: CuentaRecuperacion,
  ): Promise<RecuperacionAbierta | null> {
    const filas = await tx.$queryRaw<RecuperacionAbierta[]>`
      SELECT id, correo_id AS "correoId", solicitada_en AS "solicitadaEn" FROM recuperaciones_cuenta
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}
        AND contacto_demostrado_en IS NULL AND anulada_en IS NULL`;
    return filas[0] ?? null;
  }

  async demostrar(
    tx: Transaccion,
    { empresaId, usuarioId }: CuentaRecuperacion,
    recuperacionId: number,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE recuperaciones_cuenta SET anulada_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId} AND id <> ${recuperacionId}
        AND anulada_en IS NULL AND completada_en IS NULL`;
    await tx.$executeRaw`
      UPDATE recuperaciones_cuenta SET contacto_demostrado_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId} AND id = ${recuperacionId}`;
  }

  async completar(tx: Transaccion, usuarioId: number): Promise<boolean> {
    const filas = await tx.$queryRaw<{ completada: boolean }[]>`
      SELECT public.completar_recuperacion_cuenta(${usuarioId}::integer) AS "completada"`;
    return filas[0]?.completada === true;
  }
}
