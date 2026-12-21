import { ForbiddenException } from '@nestjs/common';
import {
  CODIGO_EMPRESA_SUSPENDIDA,
  MENSAJE_EMPRESA_SUSPENDIDA,
  type ClaseUsuario,
} from '@almacenity/tipos';

const METODOS_DE_LECTURA = ['GET', 'HEAD'];

export function excepcionEmpresaSuspendida(): ForbiddenException {
  return new ForbiddenException({
    statusCode: 403,
    message: MENSAJE_EMPRESA_SUSPENDIDA,
    error: 'Forbidden',
    codigo: CODIGO_EMPRESA_SUSPENDIDA,
  });
}

export function esEmpresaSuspendida(empresa: { estadoOperativo: string }): boolean {
  return empresa.estadoOperativo === 'suspendida';
}

export function puedeEntrarConEmpresaSuspendida(clase: ClaseUsuario): boolean {
  return clase === 'dueno';
}

export function empresaAdmiteEntrada(
  empresa: { activa: boolean; estadoOperativo: string },
  clase: ClaseUsuario,
): boolean {
  return (
    empresa.activa &&
    (empresa.estadoOperativo === 'activa' ||
      (esEmpresaSuspendida(empresa) && puedeEntrarConEmpresaSuspendida(clase)))
  );
}

export function suspensionImpideEntrada(
  empresa: { activa: boolean; estadoOperativo: string },
  clase: ClaseUsuario,
): boolean {
  return empresa.activa && esEmpresaSuspendida(empresa) && !puedeEntrarConEmpresaSuspendida(clase);
}

export function permitidoConEmpresaSuspendida(clase: ClaseUsuario, metodo: string): boolean {
  return (
    puedeEntrarConEmpresaSuspendida(clase) && METODOS_DE_LECTURA.includes(metodo.toUpperCase())
  );
}
