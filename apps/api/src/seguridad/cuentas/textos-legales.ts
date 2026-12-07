import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { FinalidadAceptacion, TextoLegal } from '@almacenity/tipos';

export const VARIABLES_TEXTOS_LEGALES: Record<
  FinalidadAceptacion,
  { version: string; url: string }
> = {
  terminos: { version: 'CUENTAS_TERMINOS_VERSION', url: 'CUENTAS_TERMINOS_URL' },
  aviso_tratamiento: {
    version: 'CUENTAS_AVISO_TRATAMIENTO_VERSION',
    url: 'CUENTAS_AVISO_TRATAMIENTO_URL',
  },
};

export const MENSAJE_TEXTOS_LEGALES_INCOMPLETOS =
  'Configura juntas CUENTAS_TERMINOS_VERSION, CUENTAS_TERMINOS_URL, CUENTAS_AVISO_TRATAMIENTO_VERSION y CUENTAS_AVISO_TRATAMIENTO_URL, o deja las cuatro vacías.';
export const MENSAJE_TEXTO_LEGAL_INVALIDO =
  'Cada versión de texto legal debe tener de 1 a 100 caracteres sin espacios al inicio o al final, y cada URL debe ser http o https (https en producción).';

const LONGITUD_MAXIMA_VERSION = 100;

function urlValida(valor: string, produccion: boolean): boolean {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    return false;
  }
  return url.protocol === 'https:' || (!produccion && url.protocol === 'http:');
}

export function leerTextosLegales(
  leer: (variable: string) => string | undefined,
  produccion: boolean,
): TextoLegal[] | null {
  const finalidades = Object.keys(VARIABLES_TEXTOS_LEGALES) as FinalidadAceptacion[];
  const valores = finalidades.map(function (finalidad) {
    const variables = VARIABLES_TEXTOS_LEGALES[finalidad];
    return {
      finalidad,
      version: leer(variables.version) ?? '',
      url: (leer(variables.url) ?? '').trim(),
    };
  });
  const configurados = valores.filter(function (valor) {
    return valor.version !== '' || valor.url !== '';
  });
  if (configurados.length === 0) {
    return null;
  }
  const completos = valores.every(function (valor) {
    return valor.version !== '' && valor.url !== '';
  });
  if (!completos) {
    throw new Error(MENSAJE_TEXTOS_LEGALES_INCOMPLETOS);
  }
  for (const valor of valores) {
    if (
      valor.version !== valor.version.trim() ||
      valor.version.length > LONGITUD_MAXIMA_VERSION ||
      !urlValida(valor.url, produccion)
    ) {
      throw new Error(MENSAJE_TEXTO_LEGAL_INVALIDO);
    }
  }
  return valores;
}

@Injectable()
export class TextosLegalesService {
  readonly textos: TextoLegal[] | null;

  constructor(configuracion: ConfigService) {
    this.textos = leerTextosLegales(
      function (variable) {
        return configuracion.get<string>(variable);
      },
      configuracion.get<string>('NODE_ENV') === 'production',
    );
  }

  version(finalidad: FinalidadAceptacion): string | null {
    const texto = this.textos?.find(function (actual) {
      return actual.finalidad === finalidad;
    });
    return texto?.version ?? null;
  }
}
