export { CODIGO_MAXIMO_SESIONES } from '@almacenity/tipos';

export const MENSAJE_MAXIMO_SESIONES =
  'Ya tienes cinco sesiones abiertas en esta empresa. Para abrir otra, cierra una desde «Mis sesiones» en un ' +
  'dispositivo donde sigas conectado, o espera a que alguna se cierre por 60 minutos sin uso o por cumplir 12 horas.';
export const MENSAJE_SESION_NO_ENCONTRADA = 'La sesión no existe o ya está cerrada';
export const MENSAJE_ORIGEN_NO_PERMITIDO = 'El origen de la solicitud no está permitido';
export const MENSAJE_SESIONES_NO_DISPONIBLES =
  'No se pudo comprobar la sesión en este momento. Intenta de nuevo más tarde.';
export const MENSAJE_ORIGEN_CENTRAL_INVALIDO =
  'CENTRAL_ORIGEN debe ser un origen http o https, sin credenciales, ruta, consulta ni fragmento.';
export const MENSAJE_ORIGEN_CENTRAL_INSEGURO =
  'En producción CENTRAL_ORIGEN debe usar https para servir las sesiones de cuentas.';
