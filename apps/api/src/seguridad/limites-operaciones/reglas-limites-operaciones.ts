import type { ConfigService } from '@nestjs/config';
import {
  OPERACIONES_SENSIBLES,
  type OperacionSensible,
} from '../../comun/decoradores/limite-operacion.decorator';

export const VENTANA_OPERACION_MS = 60_000;

export type UmbralesOperacion = Record<OperacionSensible, number | null>;

export function variableDeOperacion(operacion: OperacionSensible): string {
  return `LIMITE_OPERACION_${operacion.toUpperCase()}_POR_MINUTO`;
}

export function claveDeOperacion(operacion: OperacionSensible, ip: string): string {
  return `operacion:${operacion}:ip:${ip}`;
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
  const umbrales = {} as UmbralesOperacion;
  const faltantes: string[] = [];
  for (const operacion of OPERACIONES_SENSIBLES) {
    const variable = variableDeOperacion(operacion);
    umbrales[operacion] = leerUmbral(variable, configuracion.get<string>(variable));
    if (umbrales[operacion] === null) {
      faltantes.push(variable);
    }
  }
  if (faltantes.length > 0 && configuracion.get<string>('NODE_ENV') === 'production') {
    throw new Error(
      `En producción hay que definir los límites por operación sensible, calibrados con métricas. Faltan: ${faltantes.join(', ')}.`,
    );
  }
  return umbrales;
}
