import { inputWrapperStyles } from '@astryxdesign/core/Field';
import * as stylex from '@stylexjs/stylex';

export const CLASES_ETIQUETA = 'text-boton font-medium text-texto-suave';
export const CLASES_CONTROL = `${stylex.props(inputWrapperStyles.base, inputWrapperStyles.textField).className} min-h-control text-cuerpo text-texto pointer-coarse:text-base placeholder:text-texto-suave aria-invalid:border-error disabled:cursor-not-allowed disabled:opacity-50`;
export const CLASES_AYUDA = 'text-cuerpo-pequeno text-texto-suave';
export const CLASES_ERROR_CAMPO = 'flex items-center gap-1 text-cuerpo-pequeno text-error-texto';
