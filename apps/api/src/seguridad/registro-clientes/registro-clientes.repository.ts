import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { noSirveComoAcceso } from '../cuentas/direcciones-empresa';
import type { Transaccion } from '../seguridad.repository';

export const NOMBRE_REGISTRO_PENDIENTE = 'Registro sin verificar';

export interface CuentaPorCorreo {
  id: number;
  clase: string;
  activadaEn: Date | null;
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
      SELECT id, clase::text AS clase, activada_en AS "activadaEn"
      FROM usuarios
      WHERE empresa_id = ${empresaId} AND lower(btrim(correo)) = ${correo}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  correoOcupado(tx: Transaccion, empresaId: number, correo: string): Promise<boolean> {
    return noSirveComoAcceso(tx, empresaId, correo, null);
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
    correo: string,
  ): Promise<number> {
    const creada = await tx.usuario.create({
      data: {
        empresaId,
        nombre: NOMBRE_REGISTRO_PENDIENTE,
        correo,
        telefono: null,
        clase: 'cliente',
        rolId,
        contrasenaHash: null,
        activo: false,
        activadaEn: null,
      },
      select: { id: true },
    });
    return creada.id;
  }
}
