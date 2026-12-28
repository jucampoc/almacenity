import { EMPRESA_INICIAL_ID } from '../contexto/contexto-peticion';

export const MAXIMO_ID_ARCHIVO = 2147483647;

export type TipoArchivo = 'productos' | 'devoluciones' | 'logos';

export interface ClaveArchivo {
  clave: string;
  empresaId: number | null;
  tipo: TipoArchivo;
  propietarioId: number;
  archivo: string;
}

const ID = '[1-9][0-9]{0,9}';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const PATRON_CLAVE_EMPRESA = new RegExp(
  `^empresas/(${ID})/(productos|devoluciones|logos)/(${ID})/(${UUID}(?:-miniatura)?\\.webp)$`,
);
const PATRON_CLAVE_ANTIGUA = new RegExp(
  `^(productos|devoluciones)/(${ID})/(${UUID}(?:-miniatura)?\\.webp)$`,
);
const PATRON_ARCHIVO_UNICO = new RegExp(`^${UUID}\\.webp$`);

function idValido(texto: string): number | null {
  const valor = Number(texto);
  return valor <= MAXIMO_ID_ARCHIVO ? valor : null;
}

function armar(
  clave: string,
  empresaTexto: string | null,
  tipo: string,
  propietarioTexto: string,
  archivo: string,
): ClaveArchivo | null {
  const empresaId = empresaTexto === null ? null : idValido(empresaTexto);
  const propietarioId = idValido(propietarioTexto);
  if ((empresaTexto !== null && empresaId === null) || propietarioId === null) {
    return null;
  }
  if (tipo !== 'productos' && !PATRON_ARCHIVO_UNICO.test(archivo)) {
    return null;
  }
  return { clave, empresaId, tipo: tipo as TipoArchivo, propietarioId, archivo };
}

export function analizarClave(clave: string): ClaveArchivo | null {
  const deEmpresa = PATRON_CLAVE_EMPRESA.exec(clave);
  if (deEmpresa) {
    return armar(clave, deEmpresa[1], deEmpresa[2], deEmpresa[3], deEmpresa[4]);
  }
  const antigua = PATRON_CLAVE_ANTIGUA.exec(clave);
  if (antigua) {
    return armar(clave, null, antigua[1], antigua[2], antigua[3]);
  }
  return null;
}

export function claveDeEmpresa(
  empresaId: number,
  tipo: TipoArchivo,
  propietarioId: number,
  archivo: string,
): string {
  return `empresas/${empresaId}/${tipo}/${propietarioId}/${archivo}`;
}

export function claveAntigua(tipo: TipoArchivo, propietarioId: number, archivo: string): string {
  return `${tipo}/${propietarioId}/${archivo}`;
}

export function esClaveDe(
  analizada: ClaveArchivo | null,
  empresaId: number,
  tipo: TipoArchivo,
  propietarioId: number,
): boolean {
  return (
    analizada !== null &&
    analizada.empresaId === empresaId &&
    analizada.tipo === tipo &&
    analizada.propietarioId === propietarioId
  );
}

export function esFotoDeProducto(
  analizada: ClaveArchivo | null,
  empresaId: number,
  productoId: number,
): boolean {
  if (analizada?.empresaId === null) {
    return (
      empresaId === EMPRESA_INICIAL_ID &&
      analizada.tipo === 'productos' &&
      analizada.propietarioId === productoId
    );
  }
  return esClaveDe(analizada, empresaId, 'productos', productoId);
}
