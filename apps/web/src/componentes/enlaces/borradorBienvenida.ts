import {
  NOMBRES_RED_BIENVENIDA,
  type EnlaceBienvenida,
  type PaginaBienvenidaEditable,
  type PaginaBienvenidaPublica,
  type RedBienvenida,
  type SolicitudPaginaBienvenida,
} from '@almacenity/tipos';

export interface EnlaceBorrador {
  clave: number;
  red: RedBienvenida;
  destino: string;
  titulo: string;
}

export interface BorradorBienvenida {
  color: string;
  mostrarCatalogo: boolean;
  enlaces: EnlaceBorrador[];
}

export function crearBorrador(pagina: PaginaBienvenidaEditable): BorradorBienvenida {
  return {
    color: pagina.color,
    mostrarCatalogo: pagina.mostrarCatalogo,
    enlaces: pagina.enlaces.map(function (enlace, indice) {
      return {
        clave: indice,
        red: enlace.red,
        destino: enlace.red === 'whatsapp' ? `+${enlace.destino}` : enlace.destino,
        titulo: enlace.titulo ?? '',
      };
    }),
  };
}

export function agregarEnlace(enlaces: EnlaceBorrador[], red: RedBienvenida): EnlaceBorrador[] {
  const mayor = enlaces.reduce(function (maximo, enlace) {
    return Math.max(maximo, enlace.clave);
  }, -1);
  return [...enlaces, { clave: mayor + 1, red, destino: '', titulo: '' }];
}

export function moverEnlace(
  enlaces: EnlaceBorrador[],
  indice: number,
  paso: -1 | 1,
): EnlaceBorrador[] {
  const copia = [...enlaces];
  const [enlace] = copia.splice(indice, 1);
  copia.splice(indice + paso, 0, enlace);
  return copia;
}

export function aSolicitud(borrador: BorradorBienvenida): SolicitudPaginaBienvenida {
  return {
    color: borrador.color,
    mostrarCatalogo: borrador.mostrarCatalogo,
    enlaces: borrador.enlaces.map(function (enlace): EnlaceBienvenida {
      return {
        red: enlace.red,
        destino: enlace.destino.trim(),
        titulo: enlace.red === 'otro' ? enlace.titulo.trim() : null,
      };
    }),
  };
}

export function aVistaPrevia(
  pagina: PaginaBienvenidaEditable,
  borrador: BorradorBienvenida,
): PaginaBienvenidaPublica {
  return {
    nombre: pagina.nombre,
    logoUrl: pagina.logoUrl,
    color: borrador.color,
    mostrarCatalogo: borrador.mostrarCatalogo,
    enlaces: borrador.enlaces.map(function (enlace) {
      const titulo = enlace.red === 'otro' ? enlace.titulo.trim() : '';
      return { red: enlace.red, titulo: titulo || NOMBRES_RED_BIENVENIDA[enlace.red], url: '#' };
    }),
  };
}
