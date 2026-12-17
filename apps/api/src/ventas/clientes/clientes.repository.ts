import { OPCIONES_TRANSACCION_LARGA } from '../../comun/configuracion/esperas-postgresql';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AccionEstadoCliente,
  Origen,
  Prisma,
  type ClaseUsuario,
} from '../../generated/prisma/client';
import type { Transaccion } from '../../inventario/movimientos/movimientos.repository';
import { PrismaService } from '../../prisma/prisma.service';
import { declararActor } from '../../comun/clientes/actor-contacto';
import { HuellasTelefono } from '../../comun/clientes/huella-telefono';
import type { RechazoTelefono } from '../../comun/clientes/telefono-cliente';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';

export const SELECCION_CLIENTE = {
  id: true,
  nombre: true,
  telefono: true,
  direccion: true,
  usuarioId: true,
} satisfies Prisma.ClienteSelect;

export const SELECCION_PERFIL_CLIENTE = {
  ...SELECCION_CLIENTE,
  correoContacto: true,
  correoContactoVerificadoEn: true,
} satisfies Prisma.ClienteSelect;

export type PerfilSeleccionado = Prisma.ClienteGetPayload<{
  select: typeof SELECCION_PERFIL_CLIENTE;
}>;

export type ClienteSeleccionado = Prisma.ClienteGetPayload<{ select: typeof SELECCION_CLIENTE }>;

export type ClienteConEstado = ClienteSeleccionado & { activo: boolean };

export interface ConsultaClientes {
  texto: string | null;
  digitos: string | null;
}

export interface DatosClienteNuevo {
  nombre: string;
  telefono: string;
  direccion: string;
  correoContacto?: string | null;
}

export type CambiosCliente = Partial<DatosClienteNuevo>;

@Injectable()
export class ClientesRepository {
  private readonly huellas: HuellasTelefono;

  constructor(
    private readonly prisma: PrismaService,
    configuracion: ConfigService,
  ) {
    this.huellas = new HuellasTelefono(configuracion);
  }

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion, OPCIONES_TRANSACCION_LARGA);
  }

  listar(consulta: ConsultaClientes, activo: boolean): Promise<PerfilSeleccionado[]> {
    const empresaId = empresaExigida();
    return this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<PerfilSeleccionado[]>`
      SELECT c.id, c.nombre, c.telefono, c.direccion, c.usuario_id AS "usuarioId",
        c.correo_contacto AS "correoContacto",
        c.correo_contacto_verificado_en AS "correoContactoVerificadoEn"
      FROM clientes c
      WHERE c.empresa_id = ${empresaId}
        AND c.activo = ${activo}
        AND (
          ${consulta.texto}::text IS NULL
          OR strpos(lower(c.nombre), lower(${consulta.texto}::text)) > 0
          OR (
            ${consulta.digitos}::text IS NOT NULL
            AND strpos(regexp_replace(c.telefono, '[^0-9]', '', 'g'), ${consulta.digitos}::text) > 0
          )
        )`;
    });
  }

  buscarActivoPorId(id: number, tx?: Transaccion): Promise<PerfilSeleccionado | null> {
    return this.prisma.conTransaccion(tx, async function (cliente) {
      return cliente.cliente.findFirst({
        where: { id, empresaId: empresaExigida(), activo: true },
        select: SELECCION_PERFIL_CLIENTE,
      });
    });
  }

  async bloquearTelefono(tx: Transaccion, digitos: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`cliente-telefono:${digitos}`}::text, ${empresaExigida()}::bigint))`;
  }

  async buscarActivoPorTelefono(
    tx: Transaccion,
    digitos: string,
  ): Promise<ClienteSeleccionado | null> {
    const filas = await tx.$queryRaw<ClienteSeleccionado[]>`
      SELECT c.id, c.nombre, c.telefono, c.direccion, c.usuario_id AS "usuarioId"
      FROM clientes c
      WHERE c.empresa_id = ${empresaExigida()}
        AND c.activo
        AND regexp_replace(c.telefono, '[^0-9]', '', 'g') = ${digitos}
      ORDER BY c.id
      LIMIT 1`;
    return filas[0] ?? null;
  }

  async buscarClasePorTelefono(tx: Transaccion, digitos: string): Promise<ClaseUsuario | null> {
    const filas = await tx.$queryRaw<{ clase: ClaseUsuario }[]>`
      SELECT u.clase::text AS clase
      FROM usuarios u
      WHERE u.empresa_id = ${empresaExigida()} AND u.activada_en IS NOT NULL
        AND regexp_replace(u.telefono, '[^0-9]', '', 'g') = ${digitos}
      LIMIT 1`;
    return filas[0]?.clase ?? null;
  }

  crear(tx: Transaccion, datos: DatosClienteNuevo): Promise<PerfilSeleccionado> {
    return tx.cliente.create({
      data: { ...datos, empresaId: empresaExigida() },
      select: SELECCION_PERFIL_CLIENTE,
    });
  }

  async bloquearActivo(tx: Transaccion, id: number): Promise<ClienteSeleccionado | null> {
    const filas = await tx.$queryRaw<ClienteSeleccionado[]>`
      SELECT c.id, c.nombre, c.telefono, c.direccion, c.usuario_id AS "usuarioId"
      FROM clientes c
      WHERE c.id = ${id} AND c.empresa_id = ${empresaExigida()} AND c.activo
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async bloquear(tx: Transaccion, id: number): Promise<ClienteConEstado | null> {
    const filas = await tx.$queryRaw<ClienteConEstado[]>`
      SELECT c.id, c.nombre, c.telefono, c.direccion, c.usuario_id AS "usuarioId", c.activo
      FROM clientes c
      WHERE c.id = ${id} AND c.empresa_id = ${empresaExigida()}
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async cambiarEstado(
    tx: Transaccion,
    id: number,
    activo: boolean,
    realizadoPorId: number,
  ): Promise<void> {
    const empresaId = empresaExigida();
    await tx.cliente.update({
      where: { empresaId_id: { empresaId, id } },
      data: { activo },
    });
    await tx.clienteEstadoHistorial.create({
      data: {
        empresaId,
        clienteId: id,
        accion: activo ? AccionEstadoCliente.reactivado : AccionEstadoCliente.desactivado,
        realizadoPorId,
        origen: Origen.persona,
      },
    });
  }

  async actualizar(
    tx: Transaccion,
    id: number,
    cambios: CambiosCliente,
    actorId: number,
  ): Promise<PerfilSeleccionado> {
    await declararActor(tx, actorId);
    return tx.cliente.update({
      where: { empresaId_id: { empresaId: empresaExigida(), id } },
      data: cambios,
      select: SELECCION_PERFIL_CLIENTE,
    });
  }

  async registrarRechazoTelefono(rechazo: RechazoTelefono): Promise<void> {
    const empresaId = empresaExigida();
    const { telefono, ...datos } = rechazo;
    const huella = this.huellas.calcular(empresaId, telefono);
    await this.prisma.enEmpresa(function (tx) {
      return tx.rechazoTelefonoCliente.create({ data: { ...datos, ...huella, empresaId } });
    });
  }
}
