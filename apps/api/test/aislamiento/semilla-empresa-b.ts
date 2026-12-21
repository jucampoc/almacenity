import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import type { PrismaClient } from './../../src/generated/prisma/client';
import type { Transaccion } from './../../src/prisma/prisma.service';
import { siguienteNumero } from './../../src/ventas/numeracion';
import { asignacionPredeterminada, type RolDeSemilla } from './../../prisma/roles-predeterminados';
import { hostDeEmpresa, registrarSubdominioDePrueba } from './../dominio-e2e';
import { clientePropietario } from './../propietario';

export const EMPRESA_B = { nombre: 'Empresa de aislamiento B', identificador: 'aislamiento-b' };
export const CONTRASENA_EMPRESA_B = 'clave-aislamiento-b';
export const PREFIJO_TELEFONO_B = '3990098';
export const HOST_EMPRESA_B = hostDeEmpresa(EMPRESA_B.identificador);

const ROLES_B = ['dueno', 'encargada', 'empacador', 'distribuidor', 'cliente'] as const;
const SUFIJO_E2E = '_e2e';

export type RolEmpresaB = (typeof ROLES_B)[number];

export interface UsuarioEmpresaB {
  id: number;
  telefono: string;
  nombreUsuario: string;
  rol: RolDeSemilla;
}

export interface SemillaEmpresaB {
  empresaId: number;
  usuarios: Record<RolEmpresaB, UsuarioEmpresaB>;
  clienteId: number;
  categoriaId: number;
  cuartoId: number;
  ubicacionId: number;
  productoId: number;
  productoCodigo: string;
  varianteId: number;
  pedidoId: number;
  pedidoNumero: number;
  facturaId: number;
  facturaNumero: number;
  pagoId: number;
}

export async function verificarBaseDePrueba(prisma: PrismaClient): Promise<void> {
  const [fila] = await prisma.$queryRaw<{ base: string }[]>`
    SELECT current_database() AS "base"`;
  if (!fila.base.endsWith(SUFIJO_E2E)) {
    throw new Error(
      `La semilla de la empresa B solo se crea en una base de pruebas terminada en "${SUFIJO_E2E}".`,
    );
  }
}

function telefonoB(indice: number): string {
  return `${PREFIJO_TELEFONO_B}${String(indice).padStart(3, '0')}`;
}

const TRIGGERS_INMUTABLES = [
  ['excepciones_pago_eventos', 'excepciones_pago_eventos_inmutables'],
  ['reembolsos_pago', 'reembolsos_pago_inmutables'],
];

export async function borrarExcepcionesDeFacturas(
  tx: Transaccion,
  facturaIds: number[],
): Promise<void> {
  if (facturaIds.length === 0) {
    return;
  }
  for (const [tabla, trigger] of TRIGGERS_INMUTABLES) {
    await tx.$executeRawUnsafe(`ALTER TABLE "${tabla}" DISABLE TRIGGER "${trigger}"`);
  }
  await tx.$executeRaw`
    DELETE FROM reembolsos_pago
    WHERE excepcion_id IN (SELECT id FROM excepciones_pago WHERE factura_id = ANY(${facturaIds}))`;
  await tx.$executeRaw`
    DELETE FROM excepciones_pago_eventos
    WHERE excepcion_id IN (SELECT id FROM excepciones_pago WHERE factura_id = ANY(${facturaIds}))`;
  await tx.$executeRaw`DELETE FROM excepciones_pago WHERE factura_id = ANY(${facturaIds})`;
  for (const [tabla, trigger] of TRIGGERS_INMUTABLES) {
    await tx.$executeRawUnsafe(`ALTER TABLE "${tabla}" ENABLE TRIGGER "${trigger}"`);
  }
}

const TRIGGERS_MIGRACION_CUENTAS = [
  ['comprobaciones_migracion_cuentas', 'comprobaciones_migracion_cuentas_inmutable'],
  ['migraciones_cuentas_detalle', 'migraciones_cuentas_detalle_inmutable'],
  ['migraciones_cuentas', 'migraciones_cuentas_proteger'],
];

export async function limpiarEmpresaB(prisma: PrismaClient): Promise<void> {
  const empresa = await prisma.empresa.findUnique({
    where: { identificador: EMPRESA_B.identificador },
  });
  if (!empresa) {
    return;
  }
  if (empresa.id === 1) {
    throw new Error('La limpieza de la empresa B nunca borra la empresa inicial.');
  }
  const empresaId = empresa.id;
  await clientePropietario().$transaction(async function (tx) {
    const facturas = await tx.factura.findMany({ where: { empresaId }, select: { id: true } });
    await borrarExcepcionesDeFacturas(
      tx,
      facturas.map(function (factura) {
        return factura.id;
      }),
    );
    for (const [tabla, trigger] of TRIGGERS_MIGRACION_CUENTAS) {
      await tx.$executeRawUnsafe(`ALTER TABLE "${tabla}" DISABLE TRIGGER "${trigger}"`);
      await tx.$executeRawUnsafe(`DELETE FROM "${tabla}" WHERE empresa_id = $1`, empresaId);
      await tx.$executeRawUnsafe(`ALTER TABLE "${tabla}" ENABLE TRIGGER "${trigger}"`);
    }
    await tx.devolucionFoto.deleteMany({ where: { empresaId } });
    await tx.devolucion.deleteMany({ where: { empresaId } });
    await tx.pago.deleteMany({ where: { empresaId } });
    await tx.cuadreEfectivo.deleteMany({ where: { empresaId } });
    await tx.facturaCuota.deleteMany({ where: { empresaId } });
    await tx.factura.deleteMany({ where: { empresaId } });
    await tx.movimientoInventario.deleteMany({ where: { empresaId } });
    await tx.pedidoDetalle.deleteMany({ where: { empresaId } });
    await tx.pedido.deleteMany({ where: { empresaId } });
    await tx.precio.deleteMany({ where: { empresaId } });
    await tx.productoFoto.deleteMany({ where: { empresaId } });
    await tx.variante.deleteMany({ where: { empresaId } });
    await tx.producto.deleteMany({ where: { empresaId } });
    await tx.ubicacion.deleteMany({ where: { empresaId } });
    await tx.cuarto.deleteMany({ where: { empresaId } });
    await tx.categoria.deleteMany({ where: { empresaId } });
    await tx.$executeRawUnsafe(
      'ALTER TABLE "clientes_estado_historial" DISABLE TRIGGER "clientes_estado_historial_inmutable"',
    );
    await tx.clienteEstadoHistorial.deleteMany({ where: { empresaId } });
    await tx.$executeRawUnsafe(
      'ALTER TABLE "clientes_estado_historial" ENABLE TRIGGER "clientes_estado_historial_inmutable"',
    );
    await tx.cliente.deleteMany({ where: { empresaId } });
    await tx.suscripcionPush.deleteMany({ where: { empresaId } });
    await tx.$executeRawUnsafe(
      'ALTER TABLE "usuario_permisos_historial" DISABLE TRIGGER "usuario_permisos_historial_solo_lectura"',
    );
    await tx.usuarioPermisoHistorial.deleteMany({ where: { empresaId } });
    await tx.$executeRawUnsafe(
      'ALTER TABLE "usuario_permisos_historial" ENABLE TRIGGER "usuario_permisos_historial_solo_lectura"',
    );
    await tx.$executeRawUnsafe(
      'ALTER TABLE "roles_historial" DISABLE TRIGGER "roles_historial_inmutable"',
    );
    await tx.rolHistorial.deleteMany({ where: { empresaId } });
    await tx.$executeRawUnsafe(
      'ALTER TABLE "roles_historial" ENABLE TRIGGER "roles_historial_inmutable"',
    );
    await tx.rolPermiso.deleteMany({ where: { empresaId } });
    await tx.mfaIngresoCuenta.deleteMany({ where: { empresaId } });
    await tx.mfaDesafioCuenta.deleteMany({ where: { empresaId } });
    await tx.mfaCodigoRecuperacionCuenta.deleteMany({ where: { empresaId } });
    await tx.mfaPasskeyCuenta.deleteMany({ where: { empresaId } });
    await tx.mfaTotpCuenta.deleteMany({ where: { empresaId } });
    await tx.sesionCuenta.deleteMany({ where: { empresaId } });
    await tx.aceptacionCuenta.deleteMany({ where: { empresaId } });
    await tx.enlaceCuenta.deleteMany({ where: { empresaId } });
    await tx.usuario.deleteMany({ where: { empresaId } });
    await tx.rolEmpresa.deleteMany({ where: { empresaId } });
    await tx.traspasoCompra.deleteMany({ where: { empresaId } });
    await tx.empresa.delete({ where: { id: empresaId } });
  });
}

export async function sembrarEmpresaB(prisma: PrismaClient): Promise<SemillaEmpresaB> {
  await verificarBaseDePrueba(prisma);
  await limpiarEmpresaB(prisma);
  const contrasenaHash = await hash(CONTRASENA_EMPRESA_B, 4);
  return clientePropietario().$transaction(
    async function (tx) {
      const empresa = await tx.empresa.create({ data: EMPRESA_B });
      const empresaId = empresa.id;
      registrarSubdominioDePrueba(empresaId, EMPRESA_B.identificador);
      const usuarios = {} as Record<RolEmpresaB, UsuarioEmpresaB>;
      for (const [indice, rol] of ROLES_B.entries()) {
        const telefono = telefonoB(indice + 1);
        const nombreUsuario = rol;
        const usuario = await tx.usuario.create({
          data: {
            empresaId,
            nombre: `Usuario B ${rol}`,
            nombreUsuario,
            telefono,
            correo: `${rol}@aislamiento-b.prueba`,
            contrasenaHash,
            ...(await asignacionPredeterminada(tx, empresaId, rol)),
          },
        });
        usuarios[rol] = { id: usuario.id, telefono, nombreUsuario, rol };
      }

      await tx.usuarioPermisoHistorial.create({
        data: {
          empresaId,
          usuarioId: usuarios.empacador.id,
          permiso: 'costos.ver',
          accion: 'conceder',
          realizadoPorId: usuarios.dueno.id,
        },
      });
      await tx.suscripcionPush.create({
        data: {
          empresaId,
          usuarioId: usuarios.encargada.id,
          endpoint: `https://push.aislamiento-b.prueba/${randomUUID()}`,
          p256dh: 'clave-publica-empresa-b',
          auth: 'secreto-empresa-b',
        },
      });

      const cliente = await tx.cliente.create({
        data: {
          empresaId,
          usuarioId: usuarios.cliente.id,
          nombre: 'Tienda de aislamiento B',
          telefono: telefonoB(101),
          direccion: 'Calle B # 1-01',
        },
      });
      const categoria = await tx.categoria.create({
        data: { empresaId, nombre: 'Categoría de aislamiento B' },
      });
      const cuarto = await tx.cuarto.create({
        data: { empresaId, nombre: 'Cuarto de aislamiento B' },
      });
      const ubicacion = await tx.ubicacion.create({
        data: { empresaId, cuarto: cuarto.nombre, caja: 'Caja B1' },
      });
      const producto = await tx.producto.create({
        data: {
          empresaId,
          codigo: 'AISB-001',
          nombre: 'Producto de aislamiento B',
          categoriaId: categoria.id,
          ubicacionId: ubicacion.id,
        },
      });
      const variante = await tx.variante.create({
        data: {
          empresaId,
          productoId: producto.id,
          nombre: 'Única',
          codigo: 'AISB-001-U',
          stockActual: 10,
          stockMinimo: 2,
          costoPromedio: '4000',
        },
      });
      await tx.movimientoInventario.create({
        data: {
          empresaId,
          varianteId: variante.id,
          usuarioId: usuarios.encargada.id,
          tipo: 'entrada',
          cantidad: 10,
          costoUnitario: '4000',
          stockResultante: 10,
          motivo: 'Entrada de aislamiento B',
        },
      });
      await tx.precio.create({
        data: {
          empresaId,
          productoId: producto.id,
          precio: '10000',
          vigenteDesde: new Date(Date.now() - 86400000),
          usuarioId: usuarios.encargada.id,
        },
      });

      const pedido = await tx.pedido.create({
        data: {
          empresaId,
          numero: await siguienteNumero(tx, 'pedidos', empresaId),
          clienteId: cliente.id,
          creadoPorId: usuarios.encargada.id,
          distribuidorId: usuarios.distribuidor.id,
          empacadorId: usuarios.empacador.id,
          estado: 'entregado',
          total: '10000',
          fechaEmpaque: new Date(),
          fechaEntrega: new Date(),
        },
      });
      await tx.pedidoDetalle.create({
        data: {
          empresaId,
          pedidoId: pedido.id,
          varianteId: variante.id,
          cantidad: 1,
          precioUnitario: '10000',
          costoUnitario: '4000',
        },
      });
      const factura = await tx.factura.create({
        data: {
          empresaId,
          numero: await siguienteNumero(tx, 'facturas', empresaId),
          pedidoId: pedido.id,
          formaPago: 'contado',
          total: '10000',
          saldo: '6000',
        },
      });
      const pago = await tx.pago.create({
        data: {
          empresaId,
          facturaId: factura.id,
          monto: '4000',
          medio: 'efectivo',
          recibidoPorId: usuarios.distribuidor.id,
          confirmado: true,
          confirmadoPorId: usuarios.distribuidor.id,
        },
      });

      return {
        empresaId,
        usuarios,
        clienteId: cliente.id,
        categoriaId: categoria.id,
        cuartoId: cuarto.id,
        ubicacionId: ubicacion.id,
        productoId: producto.id,
        productoCodigo: producto.codigo,
        varianteId: variante.id,
        pedidoId: pedido.id,
        pedidoNumero: pedido.numero,
        facturaId: factura.id,
        facturaNumero: factura.numero,
        pagoId: pago.id,
      };
    },
    { maxWait: 10000, timeout: 30000 },
  );
}
