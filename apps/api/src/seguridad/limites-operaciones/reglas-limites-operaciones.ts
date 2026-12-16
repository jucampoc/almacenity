import type { ConfigService } from '@nestjs/config';
import {
  OPERACIONES_CON_IDENTIFICADOR,
  OPERACIONES_SENSIBLES,
  type OperacionSensible,
} from '../../comun/decoradores/limite-operacion.decorator';

export const VENTANA_OPERACION_MS = 60_000;

export type DimensionLimite = 'ip' | 'identificador';
export type UmbralesOperacion = Record<
  DimensionLimite,
  Partial<Record<OperacionSensible, number | null>>
>;

const SUFIJOS: Record<DimensionLimite, string> = {
  ip: 'POR_MINUTO',
  identificador: 'POR_IDENTIFICADOR',
};
const OPERACIONES: Record<DimensionLimite, readonly OperacionSensible[]> = {
  ip: OPERACIONES_SENSIBLES,
  identificador: OPERACIONES_CON_IDENTIFICADOR,
};

export function variableDeOperacion(
  operacion: OperacionSensible,
  dimension: DimensionLimite = 'ip',
): string {
  return `LIMITE_OPERACION_${operacion.toUpperCase()}_${SUFIJOS[dimension]}`;
}

export function claveDeOperacion(
  operacion: OperacionSensible,
  valor: string,
  dimension: DimensionLimite = 'ip',
): string {
  return `operacion:${operacion}:${dimension}:${valor}`;
}

function leerUmbral(variable: string, valor: string | undefined): number | null {
  const texto = (valor ?? '').trim();
  if (texto === '') {
    return null;
  }
  if (!/^[1-9]\d{0,8}$/.test(texto)) {
    throw new Error(`${variable} debe ser un entero mayor o igual que 1.`);
  }
  return Number(texto);
}

export function leerUmbralesOperacion(configuracion: ConfigService): UmbralesOperacion {
  const umbrales: UmbralesOperacion = { ip: {}, identificador: {} };
  const faltantes: string[] = [];
  for (const dimension of ['ip', 'identificador'] as const) {
    for (const operacion of OPERACIONES[dimension]) {
      const variable = variableDeOperacion(operacion, dimension);
      const umbral = leerUmbral(variable, configuracion.get<string>(variable));
      umbrales[dimension][operacion] = umbral;
      if (umbral === null) {
        faltantes.push(variable);
      }
    }
  }
  if (faltantes.length > 0 && configuracion.get<string>('NODE_ENV') === 'production') {
    throw new Error(
      `En producción hay que definir los límites por operación sensible, calibrados con métricas. Faltan: ${faltantes.join(', ')}.`,
    );
  }
  return umbrales;
}
