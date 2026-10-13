export const CLASES_ETIQUETA = 'text-cuerpo font-semibold text-texto';
export const CLASES_CONTROL =
  'min-h-12 rounded-sm border-[1.5px] border-borde-interactivo bg-superficie px-3 py-2 text-cuerpo text-texto placeholder:text-texto-suave aria-invalid:border-error disabled:border-borde disabled:bg-borde disabled:text-texto-deshabilitado';
export const CLASES_AYUDA = 'text-cuerpo-pequeno text-texto-suave';
export const CLASES_ERROR_CAMPO = 'flex items-center gap-1 text-cuerpo-pequeno text-error-texto';

const CLASES_BOTON_BASE =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-4 text-boton transition-colors disabled:cursor-not-allowed';

export const CLASES_BOTON_PRINCIPAL = `${CLASES_BOTON_BASE} bg-primario text-on-primario hover:bg-primario-hover active:bg-primario-presionado disabled:bg-borde disabled:text-texto-deshabilitado`;
export const CLASES_BOTON_SECUNDARIO = `${CLASES_BOTON_BASE} border-[1.5px] border-borde-interactivo bg-superficie text-texto hover:bg-primario-suave active:bg-borde disabled:border-borde disabled:bg-superficie disabled:text-texto-deshabilitado`;
export const CLASES_BOTON_PELIGRO = `${CLASES_BOTON_BASE} bg-peligro text-on-peligro hover:bg-peligro-hover active:bg-peligro-presionado disabled:bg-borde disabled:text-texto-deshabilitado`;
export const CLASES_BOTON_TEXTO =
  'inline-flex min-h-10 items-center gap-2 rounded-sm px-2 text-boton text-texto-primario hover:underline disabled:cursor-not-allowed disabled:text-texto-deshabilitado';
