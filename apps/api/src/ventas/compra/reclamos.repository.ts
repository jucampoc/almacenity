import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../../seguridad/seguridad.repository';

export type MotivoReclamo = 'contacto_no_verificable' | 'conflicto' | 'sin_coincidencia';

export interface CandidatoReclamo {
  id: number;
  usuarioId: number | null;
  activo: boolean;
  conPedidos: boolean;
  separado: boolean;
  contactoEnDisputa: boolean;
}

export interface PerfilReclamado extends Omit<
  CandidatoReclamo,
  'conPedidos' | 'separado' | 'contactoEnDisputa'
> {
  correoContacto: string | null;
}

export interface CasoReclamo {
  usuarioId: number;
  clienteId: number | null;
  telefono?: string;
  correo?: string;
  motivo: MotivoReclamo;
  requiereSegundaAprobacion: boolean;
}

@Injectable()
export class ReclamosRepository {
  constructor(private readonly prisma: PrismaService) {}

  enEmpresa<T>(empresaId: number, operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresaDeSesion(empresaId, operacion);
  }

  candidatosPorTelefono(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    digitos: string,
  ): Promise<CandidatoReclamo[]> {
    return tx.$queryRaw<CandidatoReclamo[]>`
      SELECT c.id, c.usuario_id AS "usuarioId", c.activo, EXISTS (
        SELECT 1 FROM pedidos p WHERE p.empresa_id = c.empresa_id AND p.cliente_id = c.id
      ) AS "conPedidos", c.vinculo_separado_en IS NOT NULL AS "separado", EXISTS (
        SELECT 1 FROM cambios_correo_contacto h
        WHERE h.empresa_id = c.empresa_id AND h.cliente_id = c.id AND h.durante_reclamo
      ) AS "contactoEnDisputa"
      FROM clientes c
      WHERE c.empresa_id = ${empresaId} AND c.usuario_id IS DISTINCT FROM ${usuarioId}
        AND regexp_replace(coalesce(c.telefono, ''), '[^0-9]', '', 'g') = ${digitos}
      ORDER BY c.creado_en, c.id`;
  }

  candidatosPorCorreo(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    correo: string,
  ): Promise<CandidatoReclamo[]> {
    return tx.$queryRaw<CandidatoReclamo[]>`
      SELECT c.id, c.usuario_id AS "usuarioId", c.activo, EXISTS (
        SELECT 1 FROM pedidos p WHERE p.empresa_id = c.empresa_id AND p.cliente_id = c.id
      ) AS "conPedidos", c.vinculo_separado_en IS NOT NULL AS "separado", EXISTS (
        SELECT 1 FROM cambios_correo_contacto h
        WHERE h.empresa_id = c.empresa_id AND h.cliente_id = c.id AND h.durante_reclamo
      ) AS "contactoEnDisputa"
      FROM clientes c
      WHERE c.empresa_id = ${empresaId} AND c.usuario_id IS DISTINCT FROM ${usuarioId}
        AND c.correo_contacto = ${correo}
      ORDER BY c.creado_en, c.id`;
  }

  async tienePerfil(tx: Transaccion, empresaId: number, usuarioId: number): Promise<boolean> {
    const filas = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM clientes WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}`;
    return filas.length > 0;
  }

  async bloquearPerfil(
    tx: Transaccion,
    empresaId: number,
    id: number,
  ): Promise<PerfilReclamado | null> {
    const filas = await tx.$queryRaw<PerfilReclamado[]>`
      SELECT id, usuario_id AS "usuarioId", activo, correo_contacto AS "correoContacto"
      FROM clientes
      WHERE empresa_id = ${empresaId} AND id = ${id}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async vincular(
    tx: Transaccion,
    empresaId: number,
    clienteId: number,
    usuarioId: number,
  ): Promise<void> {
    const filas = await tx.$executeRaw`
      UPDATE clientes
      SET usuario_id = ${usuarioId}, correo_contacto_verificado_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND id = ${clienteId} AND usuario_id IS NULL AND activo`;
    if (filas !== 1) {
      throw new Error('No se pudo vincular el perfil reclamado.');
    }
  }

  async registrarCaso(tx: Transaccion, empresaId: number, caso: CasoReclamo): Promise<number> {
    const nuevas = await tx.$queryRaw<{ id: number }[]>`
      INSERT INTO reclamos_perfil_cliente
        (empresa_id, usuario_id, cliente_id, telefono_declarado, correo_declarado, motivo,
         requiere_segunda_aprobacion, origen)
      VALUES (${empresaId}, ${caso.usuarioId}, ${caso.clienteId}, ${caso.telefono ?? null},
        ${caso.correo ?? null}, ${caso.motivo}::motivo_reclamo_perfil,
        ${caso.requiereSegundaAprobacion}, 'compra')
      ON CONFLICT DO NOTHING
      RETURNING id`;
    if (nuevas[0]) {
      return nuevas[0].id;
    }
    const existentes = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM reclamos_perfil_cliente
      WHERE empresa_id = ${empresaId} AND usuario_id = ${caso.usuarioId}
        AND ((telefono_declarado IS NOT NULL AND telefono_declarado = ${caso.telefono ?? null}::text)
          OR (correo_declarado = ${caso.correo ?? null}::text
            AND motivo = ${caso.motivo}::motivo_reclamo_perfil))`;
    return existentes[0].id;
  }

  async registrarEvidencia(
    tx: Transaccion,
    empresaId: number,
    reclamoId: number,
    clienteId: number,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO evidencias_reclamo_perfil (empresa_id, reclamo_id, cliente_id, tipo)
      VALUES (${empresaId}, ${reclamoId}, ${clienteId}, 'codigo_correo_contacto')`;
  }
}
