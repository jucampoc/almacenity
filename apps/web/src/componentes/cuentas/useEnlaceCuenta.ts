import { useLayoutEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { PARAMETRO_EMPRESA_ENLACE } from '@almacenity/tipos';

export interface EnlaceCuenta {
  codigoEmpresa: string;
  token: string;
}

export function leerEnlaceCuenta(busqueda: string, fragmento: string): EnlaceCuenta | null {
  const codigoEmpresa = new URLSearchParams(busqueda).get(PARAMETRO_EMPRESA_ENLACE) ?? '';
  const token = fragmento.replace(/^#/, '');
  if (!codigoEmpresa || !token) {
    return null;
  }
  return { codigoEmpresa, token };
}

export function useEnlaceCuenta(): EnlaceCuenta | null {
  const ubicacion = useLocation();
  const [enlace] = useState(function () {
    return leerEnlaceCuenta(ubicacion.search, ubicacion.hash);
  });

  useLayoutEffect(function () {
    if (window.location.hash) {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
    }
  }, []);

  return enlace;
}
