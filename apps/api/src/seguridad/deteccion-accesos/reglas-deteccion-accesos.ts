import type { ConfigService } from '@nestjs/config';

const MINUTO_MS = 60_000;
const MINUTOS_DE_UN_DIA = 1440;
const MINUTOS_DE_DOS_BLOQUEOS = 31;

export const TIPOS_DETECCION = [
  'bloqueo_cuenta',
  'bloqueos_repetidos',
  'identificadores_por_origen',
  'origenes_por_empresa',
] as const;
export type TipoDeteccion = (typeof TIPOS_DETECCION)[number];

export const VARIABLES_DETECCION = {
  ventanaBloqueos: 'DETECCION_BLOQUEOS_VENTANA_MINUTOS',
  bloqueos: 'DETECCION_BLOQUEOS_POR_CUENTA',
  ventana: 'DETECCION_VENTANA_MINUTOS',
  identificadores: 'DETECCION_IDENTIFICADORES_POR_ORIGEN',
  origenes: 'DETECCION_ORIGENES_POR_EMPRESA',
} as const;
type Campo = keyof typeof VARIABLES_DETECCION;

const RANGOS: Record<Campo, readonly [number, number]> = {
  ventanaBloqueos: [MINUTOS_DE_DOS_BLOQUEOS, MINUTOS_DE_UN_DIA],
  bloqueos: [2, 1_000_000],
  ventana: [1, MINUTOS_DE_UN_DIA],
  identificadores: [2, 1_000_000],
  origenes: [2, 1_000_000],
};

export interface UmbralesDeteccion {
  repetidos: { umbral: number; ventanaMs: number } | null;
  repartidos: { identificadores: number; origenes: number; ventanaMs: number } | null;
}

function leerCampo(campo: Campo, configuracion: ConfigService): number | null {
  const variable = VARIABLES_DETECCION[campo];
  const texto = (configuracion.get<string>(variable) ?? '').trim();
  if (texto === '') {
    return null;
  }
  const [minimo, maximo] = RANGOS[campo];
  const numero = Number(texto);
  if (!/^\d{1,9}$/.test(texto) || numero < minimo || numero > maximo) {
    throw new Error(`${variable} debe ser un entero de ${minimo} a ${maximo}.`);
  }
  return numero;
}

function exigirJuntas(campos: readonly Campo[], valores: readonly (number | null)[]): boolean {
  const definidas = valores.filter(function (valor) {
    return valor !== null;
  });
  if (definidas.length !== 0 && definidas.length !== campos.length) {
    const nombres = campos.map(function (campo) {
      return VARIABLES_DETECCION[campo];
    });
    throw new Error(`Hay que definir juntas: ${nombres.join(', ')}.`);
  }
  return definidas.length > 0;
}

export function leerUmbralesDeteccion(configuracion: ConfigService): UmbralesDeteccion {
  const valores = {} as Record<Campo, number | null>;
  for (const campo of Object.keys(VARIABLES_DETECCION) as Campo[]) {
    valores[campo] = leerCampo(campo, configuracion);
  }
  const conRepetidos = exigirJuntas(
    ['ventanaBloqueos', 'bloqueos'],
    [valores.ventanaBloqueos, valores.bloqueos],
  );
  const conRepartidos = exigirJuntas(
    ['ventana', 'identificadores', 'origenes'],
    [valores.ventana, valores.identificadores, valores.origenes],
  );
  if (configuracion.get<string>('NODE_ENV') === 'production' && !(conRepetidos && conRepartidos)) {
    throw new Error(
      `En producción hay que definir los umbrales de detección, calibrados con métricas: ${Object.values(VARIABLES_DETECCION).join(', ')}.`,
    );
  }
  return {
    repetidos: conRepetidos
      ? {
          umbral: valores.bloqueos as number,
          ventanaMs: (valores.ventanaBloqueos as number) * MINUTO_MS,
        }
      : null,
    repartidos: conRepartidos
      ? {
          identificadores: valores.identificadores as number,
          origenes: valores.origenes as number,
          ventanaMs: (valores.ventana as number) * MINUTO_MS,
        }
      : null,
  };
}

export function claveDeDeteccion(
  operacion: string,
  contador: 'bloqueos' | 'par_origen' | 'origen' | 'par_empresa' | 'empresa',
  ...valores: string[]
): string {
  return `deteccion:${operacion}:${contador}:${JSON.stringify(valores)}`;
}
