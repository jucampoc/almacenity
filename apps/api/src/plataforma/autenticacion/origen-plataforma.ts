export const VARIABLE_ORIGEN_PLATAFORMA = 'PLATAFORMA_ORIGEN';
export const MENSAJE_ORIGEN_PLATAFORMA_INVALIDO =
  'PLATAFORMA_ORIGEN debe ser un origen http o https, sin credenciales, ruta, consulta ni fragmento.';
export const MENSAJE_ORIGEN_PLATAFORMA_INSEGURO =
  'En producción PLATAFORMA_ORIGEN debe usar https para servir la plataforma.';

export interface OrigenPlataforma {
  origen: string;
  host: string;
  seguro: boolean;
}

function normalizarHost(host: string | undefined): string {
  return (host ?? '').trim().toLowerCase().replace(/\.$/, '');
}

export function leerOrigenPlataforma(
  valor: string | undefined,
  produccion: boolean,
): OrigenPlataforma | null {
  const texto = (valor ?? '').trim();
  if (!texto) {
    return null;
  }
  let direccion: URL;
  try {
    direccion = new URL(texto);
  } catch {
    throw new Error(MENSAJE_ORIGEN_PLATAFORMA_INVALIDO);
  }
  const protocoloValido = direccion.protocol === 'https:' || direccion.protocol === 'http:';
  const soloOrigen =
    !direccion.username &&
    !direccion.password &&
    (direccion.pathname === '/' || direccion.pathname === '') &&
    !direccion.search &&
    !direccion.hash &&
    !texto.replace(/\/$/, '').slice(direccion.origin.length);
  if (!protocoloValido || !soloOrigen) {
    throw new Error(MENSAJE_ORIGEN_PLATAFORMA_INVALIDO);
  }
  const seguro = direccion.protocol === 'https:';
  if (produccion && !seguro) {
    throw new Error(MENSAJE_ORIGEN_PLATAFORMA_INSEGURO);
  }
  return { origen: direccion.origin, host: normalizarHost(direccion.hostname), seguro };
}

export function esHostDePlataforma(origen: OrigenPlataforma | null, host: string | undefined) {
  return origen !== null && normalizarHost(host) === origen.host;
}
