import { ROLES } from '@almacenity/tipos';

export const MENSAJES_USUARIO = {
  nombreObligatorio: 'El nombre es obligatorio',
  nombreTexto: 'El nombre debe ser un texto',
  nombreLongitud: 'El nombre no puede tener más de 100 caracteres',
  telefonoObligatorio: 'El teléfono es obligatorio',
  telefonoTexto: 'El teléfono debe ser un texto',
  telefonoDigitos: 'El teléfono solo puede contener dígitos',
  telefonoLongitud: 'El teléfono debe tener entre 7 y 15 dígitos',
  correoTexto: 'El correo debe ser un texto',
  correoFormato: 'El correo no tiene un formato válido',
  correoLongitud: 'El correo no puede tener más de 150 caracteres',
  contrasenaObligatoria: 'La contraseña es obligatoria',
  contrasenaTexto: 'La contraseña debe ser un texto',
  contrasenaLongitud: 'La contraseña debe tener entre 8 y 72 caracteres',
  contrasenaActualObligatoria: 'La contraseña actual es obligatoria',
  contrasenaActualTexto: 'La contraseña actual debe ser un texto',
  contrasenaNuevaObligatoria: 'La contraseña nueva es obligatoria',
  contrasenaNuevaTexto: 'La contraseña nueva debe ser un texto',
  contrasenaNuevaLongitud: 'La contraseña nueva debe tener entre 8 y 72 caracteres',
  rolObligatorio: 'El rol es obligatorio',
  rolValido: `El rol debe ser uno de: ${ROLES.join(', ')}`,
  rolIdEntero: 'rolId debe ser un número entero positivo',
  direccionObligatoria: 'La dirección es obligatoria para un cliente',
  direccionTexto: 'La dirección debe ser un texto',
  direccionLongitud: 'La dirección no puede tener más de 200 caracteres',
  activoBooleano: 'El campo activo debe ser verdadero o falso',
  busquedaTexto: 'La búsqueda debe ser un texto',
  busquedaLongitud: 'La búsqueda no puede tener más de 100 caracteres',
};

export const MENSAJES_HISTORIAL_PERMISOS = {
  paginaMinima: 'La página debe ser un número entero mayor o igual a 1',
  porPaginaRango: 'El tamaño de página debe ser un número entero entre 1 y 50',
};

export const MENSAJES_CAMBIO_PERMISO = {
  estadoObligatorio: 'El estado es obligatorio',
  estadoInvalido: 'El estado debe ser concedido, quitado o por_defecto',
};
