import { Injectable } from '@nestjs/common';
import type { EstadoPedido, LineaTraspasoCompra } from '@almacenity/tipos';
import { MOTIVO_RUTA_PUBLICA, PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../../seguridad/seguridad.repository';

export interface TiendaDeEmpresa {
  subdominio: string | null;
  codigoEmpresa: string | null;
  activa: boolean;
  estadoOperativo: string;
}

export interface PerfilDeCuenta {
  id: number;
  nombre: string;
  telefono: string | null;
  direccion: string;
  activo: boolean;
}

export interface CandidatoReclamo {
  id: number;
  usuarioId: number | null;
}

export interface PedidoDeResultado {
  id: number;
  numero: number;
  estado: EstadoPedido;
  total: string;
  lineas: number;
}

@Injectable()
export class CompraRepository {
  constructor(private readonly prisma: PrismaService) {}

  tiendaDeEmpresa(empresaId: number): Promise<TiendaDeEmpresa | null> {
    return this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.empresa.findUnique({
        where: { id: empresaId },
        select: { subdominio: true, codigoEmpresa: true, activa: true, estadoOperativo: true },
      });
    });
  }

  async crearTraspaso(
    empresaId: number,
    tokenHash: string,
    lineas: LineaTraspasoCompra[],
    vigenciaMs: number,
  ): Promise<Date> {
    return this.prisma.enEmpresaPublica(MOTIVO_RUTA_PUBLICA, empresaId, async function (tx) {
      const filas = await tx.$queryRaw<{ venceEn: Date }[]>`
        INSERT INTO traspasos_compra (empresa_id, token_hash, lineas, creado_en, vence_en)
        VALUES (${empresaId}, ${tokenHash}, ${JSON.stringify(lineas)}::jsonb, now(),
          now() + ${vigenciaMs}::int * interval '1 millisecond')
        RETURNING vence_en AS "venceEn"`;
      return filas[0].venceEn;
    });
  }

  consumirTraspaso(empresaId: number, tokenHash: string): Promise<LineaTraspasoCompra[] | null> {
    return this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      const filas = await tx.$queryRaw<{ lineas: LineaTraspasoCompra[] }[]>`
        UPDATE traspasos_compra SET usado_en = now(), actualizado_en = now()
        WHERE empresa_id = ${empresaId} AND token_hash = ${tokenHash}
          AND usado_en IS NULL AND vence_en > now()
        RETURNING lineas`;
      return filas[0]?.lineas ?? null;
    });
  }

  enEmpresa<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion);
  }

  async perfilDeCuenta(
    tx: Transaccion,
    usuarioId: number,
    bloquear: boolean,
  ): Promise<PerfilDeCuenta | null> {
    const filas = bloquear
      ? await tx.$queryRaw<PerfilDeCuenta[]>`
          SELECT id, nombre, telefono, direccion, activo FROM clientes
          WHERE usuario_id = ${usuarioId} FOR UPDATE`
      : await tx.$queryRaw<PerfilDeCuenta[]>`
          SELECT id, nombre, telefono, direccion, activo FROM clientes
          WHERE usuario_id = ${usuarioId}`;
    return filas[0] ?? null;
  }

  async crearPerfil(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    datos: { nombre: string; direccion: string; telefono: string | null },
  ): Promise<PerfilDeCuenta> {
    return tx.cliente.create({
      data: { empresaId, usuarioId, ...datos },
      select: { id: true, nombre: true, telefono: true, direccion: true, activo: true },
    });
  }

  async actualizarPerfil(
    tx: Transaccion,
    id: number,
    datos: { nombre: string; direccion: string; telefono: string | null },
  ): Promise<PerfilDeCuenta> {
    const filas = await tx.$queryRaw<PerfilDeCuenta[]>`
      UPDATE clientes SET nombre = ${datos.nombre}, direccion = ${datos.direccion},
        telefono = ${datos.telefono}, actualizado_en = now()
      WHERE id = ${id}
      RETURNING id, nombre, telefono, direccion, activo`;
    return filas[0];
  }

  async candidatosDeReclamo(
    tx: Transaccion,
    usuarioId: number,
    digitos: string,
  ): Promise<CandidatoReclamo[]> {
    return tx.$queryRaw<CandidatoReclamo[]>`
      SELECT id, usuario_id AS "usuarioId" FROM clientes
      WHERE usuario_id IS DISTINCT FROM ${usuarioId}
        AND regexp_replace(coalesce(telefono, ''), '[^0-9]', '', 'g') = ${digitos}
      ORDER BY creado_en, id`;
  }

  async registrarReclamo(
    tx: Transaccion,
    empresaId: number,
    caso: {
      usuarioId: number;
      clienteId: number | null;
      telefono: string;
      motivo: 'contacto_no_verificable' | 'conflicto' | 'sin_coincidencia';
    },
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO reclamos_perfil_cliente
        (empresa_id, usuario_id, cliente_id, telefono_declarado, motivo, origen)
      VALUES (${empresaId}, ${caso.usuarioId}, ${caso.clienteId}, ${caso.telefono},
        ${caso.motivo}::motivo_reclamo_perfil, 'compra')
      ON CONFLICT (empresa_id, usuario_id, telefono_declarado) DO NOTHING`;
  }

  async pedidoDelCliente(
    tx: Transaccion,
    usuarioId: number,
    numero: number,
  ): Promise<{ id: number } | null> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT p.id FROM pedidos p
      JOIN clientes c ON c.id = p.cliente_id AND c.empresa_id = p.empresa_id
      WHERE c.usuario_id = ${usuarioId} AND p.numero = ${numero}
      FOR UPDATE OF p`;
    return filas[0] ?? null;
  }

  async emitirCodigoResultado(
    tx: Transaccion,
    empresaId: number,
    pedidoId: number,
    usuarioId: number,
    codigoHash: string,
    vigenciaMs: number,
  ): Promise<Date> {
    await tx.$executeRaw`
      UPDATE codigos_resultado_compra SET invalidado_en = now(), actualizado_en = now()
      WHERE empresa_id = ${empresaId} AND pedido_id = ${pedidoId}
        AND usado_en IS NULL AND invalidado_en IS NULL`;
    const filas = await tx.$queryRaw<{ venceEn: Date }[]>`
      INSERT INTO codigos_resultado_compra (empresa_id, pedido_id, usuario_id, codigo_hash, creado_en, vence_en)
      VALUES (${empresaId}, ${pedidoId}, ${usuarioId}, ${codigoHash}, now(),
        now() + ${vigenciaMs}::int * interval '1 millisecond')
      RETURNING vence_en AS "venceEn"`;
    return filas[0].venceEn;
  }

  consumirCodigoResultado(
    empresaId: number,
    codigoHash: string,
  ): Promise<PedidoDeResultado | null> {
    return this.prisma.enEmpresaPublica(MOTIVO_RUTA_PUBLICA, empresaId, async function (tx) {
      const usados = await tx.$queryRaw<{ pedidoId: number }[]>`
        UPDATE codigos_resultado_compra SET usado_en = now(), actualizado_en = now()
        WHERE empresa_id = ${empresaId} AND codigo_hash = ${codigoHash}
          AND usado_en IS NULL AND invalidado_en IS NULL AND vence_en > now()
        RETURNING pedido_id AS "pedidoId"`;
      const usado = usados[0];
      if (!usado) {
        return null;
      }
      const filas = await tx.$queryRaw<PedidoDeResultado[]>`
        SELECT p.id, p.numero, p.estado::text AS estado, p.total::text AS total,
          (SELECT count(*)::int FROM pedido_detalles d WHERE d.pedido_id = p.id) AS lineas
        FROM pedidos p
        WHERE p.empresa_id = ${empresaId} AND p.id = ${usado.pedidoId}`;
      return filas[0] ?? null;
    });
  }
}
