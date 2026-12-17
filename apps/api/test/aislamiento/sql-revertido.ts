import type { DatabaseError, PoolClient } from 'pg';
import { EMPRESA_INICIAL_ID } from './../../src/comun/contexto/contexto-peticion';
import { poolPropietario } from './../propietario';

export type Fila = Record<string, unknown> & { id: number };

class Revertir extends Error {}

export async function enTransaccionSqlRevertida(
  operacion: (cliente: PoolClient) => Promise<void>,
): Promise<void> {
  const cliente = await poolPropietario().connect();
  try {
    await cliente.query('BEGIN');
    await operacion(cliente);
    throw new Revertir();
  } catch (error) {
    if (!(error instanceof Revertir)) {
      throw error;
    }
  } finally {
    await cliente.query('ROLLBACK');
    cliente.release();
  }
}

export async function intentar(
  cliente: PoolClient,
  operacion: () => Promise<unknown>,
): Promise<DatabaseError | null> {
  await cliente.query('SAVEPOINT intento');
  try {
    await operacion();
    await cliente.query('RELEASE SAVEPOINT intento');
    return null;
  } catch (error) {
    await cliente.query('ROLLBACK TO SAVEPOINT intento');
    return error as DatabaseError;
  }
}

const TABLAS_SIN_ACTUALIZADO_EN = [
  'revisiones_reclamo_operador',
  'correcciones_vinculo_operador',
  'aprobaciones_correccion_operador',
  'aprobaciones_reclamo_operador',
  'reenvios_aviso_vinculo',
  'intentos_aviso_vinculo',
  'cierres_aviso_vinculo',
];

export async function insertar(
  cliente: PoolClient,
  tabla: string,
  datos: Record<string, unknown>,
): Promise<Fila> {
  const columnas = Object.keys(datos);
  const valores = columnas.map(function (_columna, indice) {
    return `$${indice + 1}`;
  });
  const nombres = columnas.map(function (columna) {
    return `"${columna}"`;
  });
  if (!TABLAS_SIN_ACTUALIZADO_EN.includes(tabla)) {
    nombres.push('"actualizado_en"');
    valores.push('now()');
  }
  const { rows } = await cliente.query<Fila>(
    `INSERT INTO "${tabla}" (${nombres.join(', ')}) VALUES (${valores.join(', ')}) RETURNING *`,
    Object.values(datos),
  );
  return rows[0];
}

export async function siguienteNumeroEn(
  cliente: PoolClient,
  tabla: 'pedidos' | 'facturas',
  empresaId: number,
): Promise<number> {
  const { rows } = await cliente.query<{ numero: number }>(
    `SELECT coalesce(max("numero"), 0)::int + 1 AS "numero" FROM "${tabla}" WHERE "empresa_id" = $1`,
    [empresaId],
  );
  return rows[0].numero;
}

export function siguienteNumeroFactura(
  cliente: PoolClient,
  empresaId: number = EMPRESA_INICIAL_ID,
): Promise<number> {
  return siguienteNumeroEn(cliente, 'facturas', empresaId);
}

export interface Cadena {
  empresaId: number;
  cuarto: Fila;
  categoria: Fila;
  ubicacion: Fila;
  producto: Fila;
  variante: Fila;
  cliente: Fila;
  pedido: Fila;
  pedidoLibre: Fila;
  detalle: Fila;
  factura: Fila;
  cuadre: Fila;
  pago: Fila;
  pagoLibre: Fila;
  excepcion: Fila;
  evento: Fila;
  devolucion: Fila;
}

export async function crearCadena(
  cliente: PoolClient,
  empresaId: number,
  usuarioId: number,
  sufijo: string,
): Promise<Cadena> {
  const cuarto = await insertar(cliente, 'cuartos', {
    empresa_id: empresaId,
    nombre: `Cuarto ${sufijo}`,
  });
  const categoria = await insertar(cliente, 'categorias', {
    empresa_id: empresaId,
    nombre: `Categoría ${sufijo}`,
  });
  const ubicacion = await insertar(cliente, 'ubicaciones', {
    empresa_id: empresaId,
    cuarto: cuarto.nombre,
    caja: `Caja ${sufijo}`,
  });
  const producto = await insertar(cliente, 'productos', {
    empresa_id: empresaId,
    codigo: `CAD-${sufijo}`,
    nombre: `Producto ${sufijo}`,
    categoria_id: categoria.id,
    ubicacion_id: ubicacion.id,
  });
  const variante = await insertar(cliente, 'variantes', {
    empresa_id: empresaId,
    producto_id: producto.id,
    nombre: 'Única',
    codigo: `CAD-${sufijo}-U`,
  });
  const clienteNegocio = await insertar(cliente, 'clientes', {
    empresa_id: empresaId,
    nombre: `Cliente ${sufijo}`,
    telefono: '3000000999',
    direccion: `Calle ${sufijo}`,
  });
  const datosPedido = {
    empresa_id: empresaId,
    cliente_id: clienteNegocio.id,
    creado_por: usuarioId,
  };
  const pedido = await insertar(cliente, 'pedidos', {
    ...datosPedido,
    numero: await siguienteNumeroEn(cliente, 'pedidos', empresaId),
  });
  const pedidoLibre = await insertar(cliente, 'pedidos', {
    ...datosPedido,
    numero: await siguienteNumeroEn(cliente, 'pedidos', empresaId),
  });
  const detalle = await insertar(cliente, 'pedido_detalles', {
    empresa_id: empresaId,
    pedido_id: pedido.id,
    variante_id: variante.id,
    cantidad: 1,
    precio_unitario: 10000,
    costo_unitario: 5000,
  });
  const factura = await insertar(cliente, 'facturas', {
    empresa_id: empresaId,
    numero: await siguienteNumeroFactura(cliente, empresaId),
    pedido_id: pedido.id,
    forma_pago: 'contado',
    total: 10000,
    saldo: 10000,
    estado: 'anulada',
  });
  const cuadre = await insertar(cliente, 'cuadres_efectivo', {
    empresa_id: empresaId,
    distribuidor_id: usuarioId,
    recibido_por: usuarioId,
    monto_esperado: 5000,
    monto_entregado: 5000,
    diferencia: 0,
  });
  const datosPago = {
    empresa_id: empresaId,
    factura_id: factura.id,
    monto: 5000,
    medio: 'efectivo',
    recibido_por: usuarioId,
  };
  const pago = await insertar(cliente, 'pagos', { ...datosPago, cuadre_id: cuadre.id });
  const pagoLibre = await insertar(cliente, 'pagos', datosPago);
  const excepcion = await insertar(cliente, 'excepciones_pago', {
    empresa_id: empresaId,
    pago_id: pago.id,
    factura_id: factura.id,
    custodia: 'banco',
    abierta_en: new Date(),
    abierta_por: usuarioId,
  });
  const evento = await insertar(cliente, 'excepciones_pago_eventos', {
    empresa_id: empresaId,
    excepcion_id: excepcion.id,
    tipo: 'abierta',
    fecha_hecho: new Date(),
  });
  const devolucion = await insertar(cliente, 'devoluciones', {
    empresa_id: empresaId,
    pedido_detalle_id: detalle.id,
    cantidad: 1,
    motivo: `Devolución ${sufijo}`,
  });
  return {
    empresaId,
    cuarto,
    categoria,
    ubicacion,
    producto,
    variante,
    cliente: clienteNegocio,
    pedido,
    pedidoLibre,
    detalle,
    factura,
    cuadre,
    pago,
    pagoLibre,
    excepcion,
    evento,
    devolucion,
  };
}

export interface CadenaConMigracion extends Cadena {
  migracion: Fila;
  correoRecuperacion: Fila;
}

export async function crearCadenaConMigracion(
  cliente: PoolClient,
  empresaId: number,
  usuarioId: number,
  sufijo: string,
): Promise<CadenaConMigracion> {
  const cadena = await crearCadena(cliente, empresaId, usuarioId, sufijo);
  const migracion = await insertar(cliente, 'migraciones_cuentas', {
    empresa_id: empresaId,
    datos_ficticios: true,
  });
  await cliente.query(
    `UPDATE migraciones_cuentas SET estado = 'revertida', revertida_en = now() WHERE id = $1`,
    [migracion.id],
  );
  const correoRecuperacion = await insertar(cliente, 'correos_recuperacion_cuenta', {
    empresa_id: empresaId,
    usuario_id: usuarioId,
    correo: 'cadena@recuperacion.prueba',
  });
  await cliente.query(`UPDATE correos_recuperacion_cuenta SET anulado_en = now() WHERE id = $1`, [
    correoRecuperacion.id,
  ]);
  return { ...cadena, migracion, correoRecuperacion };
}

export async function probarInsercion(
  cliente: PoolClient,
  tabla: string,
  datos: Record<string, unknown>,
): Promise<DatabaseError | null> {
  await cliente.query('SAVEPOINT prueba');
  try {
    await insertar(cliente, tabla, datos);
    return null;
  } catch (error) {
    return error as DatabaseError;
  } finally {
    await cliente.query('ROLLBACK TO SAVEPOINT prueba');
  }
}
