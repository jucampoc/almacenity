import { esDestinatarioValido } from '../../comun/correo/correo-transaccional';
import type { SituacionCuentaMigracion } from '../../generated/prisma/client';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';

export interface CuentaPorMigrar {
  id: number;
  correo: string | null;
  verificada: boolean;
  activo: boolean;
  activada: boolean;
  clienteId: number | null;
  conAceptaciones: boolean;
  invitacionVigente: boolean;
}

export interface TablaComprobada {
  tabla: string;
  columnas: string;
  filtro?: string;
}

export interface HuellaTabla {
  tabla: string;
  maximo: number;
  total: number;
  huella: string;
}

export const SITUACIONES: readonly SituacionCuentaMigracion[] = [
  'invitable',
  'sin_correo',
  'correo_no_valido',
  'verificada',
  'inactiva',
  'pendiente_activacion',
];
export const SITUACIONES_EN_REVISION: readonly SituacionCuentaMigracion[] = [
  'sin_correo',
  'correo_no_valido',
];

export const TABLAS_COMPROBADAS: readonly TablaComprobada[] = [
  { tabla: 'usuarios', columnas: 'id, creado_en' },
  { tabla: 'clientes', columnas: 'id, creado_en' },
  { tabla: 'pedidos', columnas: 'id, numero, cliente_id, creado_por, origen, creado_en' },
  {
    tabla: 'pedido_detalles',
    columnas: 'id, pedido_id, variante_id, cantidad, precio_unitario, costo_unitario',
    filtro:
      'pedido_id IN (SELECT p.id FROM pedidos p WHERE p.empresa_id = $1 AND p.fecha_entrega <= $2)',
  },
  { tabla: 'facturas', columnas: 'id, numero, pedido_id, fecha' },
  { tabla: 'pagos', columnas: 'id, factura_id, monto, medio, recibido_por, fecha' },
  { tabla: 'devoluciones', columnas: 'id, pedido_detalle_id, cantidad, creado_en' },
  { tabla: 'cuadres_efectivo', columnas: 'id, distribuidor_id, recibido_por, fecha' },
  {
    tabla: 'movimientos_inventario',
    columnas: 'id, variante_id, usuario_id, tipo, cantidad, stock_resultante, pedido_id, fecha',
  },
  {
    tabla: 'clientes_estado_historial',
    columnas: 'id, cliente_id, accion, realizado_por, fecha',
  },
  { tabla: 'aceptaciones_cuenta', columnas: 'id, usuario_id, finalidad, version, aceptado_en' },
];

export function situacionDe(
  cuenta: Pick<CuentaPorMigrar, 'correo' | 'verificada' | 'activo' | 'activada'>,
): SituacionCuentaMigracion {
  if (!cuenta.activada) {
    return 'pendiente_activacion';
  }
  if (!cuenta.activo) {
    return 'inactiva';
  }
  if (cuenta.correo === null || cuenta.correo.trim() === '') {
    return 'sin_correo';
  }
  if (cuenta.verificada) {
    return 'verificada';
  }
  return esDestinatarioValido(normalizarCorreoCuenta(cuenta.correo))
    ? 'invitable'
    : 'correo_no_valido';
}

export function contarSituaciones(
  cuentas: CuentaPorMigrar[],
): Record<SituacionCuentaMigracion, number> {
  const conteo = Object.fromEntries(
    SITUACIONES.map(function (situacion) {
      return [situacion, 0];
    }),
  ) as Record<SituacionCuentaMigracion, number>;
  for (const cuenta of cuentas) {
    conteo[situacionDe(cuenta)] += 1;
  }
  return conteo;
}

export function tablasDistintas(antes: HuellaTabla[], despues: HuellaTabla[]): string[] {
  return antes
    .filter(function (inicial) {
      const actual = despues.find(function (huella) {
        return huella.tabla === inicial.tabla;
      });
      return actual?.total !== inicial.total || actual.huella !== inicial.huella;
    })
    .map(function (inicial) {
      return inicial.tabla;
    });
}
