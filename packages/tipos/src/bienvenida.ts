export const REDES_BIENVENIDA = [
  'whatsapp',
  'facebook',
  'instagram',
  'tiktok',
  'youtube',
  'otro',
] as const;

export type RedBienvenida = (typeof REDES_BIENVENIDA)[number];

export const NOMBRES_RED_BIENVENIDA: Record<RedBienvenida, string> = {
  whatsapp: 'WhatsApp',
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  otro: 'Otro enlace',
};

export const MAXIMO_ENLACES_BIENVENIDA = 10;
export const MAXIMO_TITULO_ENLACE = 40;
export const MAXIMO_DESTINO_ENLACE = 300;
export const COLOR_BIENVENIDA_PREDETERMINADO = '#0b6aa2';
export const RUTA_BIENVENIDA = '/bienvenida';

export interface EnlaceBienvenida {
  red: RedBienvenida;
  destino: string;
  titulo: string | null;
}

export interface SolicitudPaginaBienvenida {
  color: string;
  mostrarCatalogo: boolean;
  enlaces: EnlaceBienvenida[];
}

export interface PaginaBienvenidaEditable extends SolicitudPaginaBienvenida {
  nombre: string;
  logoUrl: string | null;
}

export interface EnlacePublicoBienvenida {
  red: RedBienvenida;
  titulo: string;
  url: string;
}

export interface PaginaBienvenidaPublica {
  nombre: string;
  logoUrl: string | null;
  color: string;
  mostrarCatalogo: boolean;
  enlaces: EnlacePublicoBienvenida[];
}

export interface CambioSubdominioPropio {
  subdominio: string;
  cambiado: boolean;
}
