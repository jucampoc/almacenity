export type VarianteBoton = 'principal' | 'secundario' | 'peligro' | 'texto';
export type TamanoBoton = 'sm' | 'md' | 'lg';

export const VARIANTES_ASTRYX = {
  principal: 'primary',
  secundario: 'secondary',
  peligro: 'destructive',
  texto: 'ghost',
} as const;

export const TAMANOS_ICONO_BOTON = { sm: 16, md: 16, lg: 20 } as const;

export const CLASES_BOTON =
  'h-auto min-h-control text-center whitespace-normal disabled:cursor-not-allowed disabled:opacity-50';
export const CLASES_BOTON_ICONO = 'shrink-0 disabled:cursor-not-allowed disabled:opacity-50';
