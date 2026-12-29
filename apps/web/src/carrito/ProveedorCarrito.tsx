import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { VarianteCarrito } from '@almacenity/tipos';
import { listarVariantesCarrito } from '../api/catalogo';
import { CLAVE_CARRITO, guardarCarrito, leerCarrito, serializarCarrito } from './almacenamiento';
import { ContextoCarrito, type ResultadoAgregarCarrito, type ValorCarrito } from './contexto';
import {
  agregarLinea,
  aplicarRevalidacion,
  calcularTotales,
  cambiarCantidadLinea,
  quitarLinea,
  type CambioCarrito,
  type DatosLineaCarrito,
  type LineaCarrito,
} from './lineas';

interface PropiedadesProveedorCarrito {
  children: ReactNode;
  clave?: string;
  listarVariantes?: (ids: number[]) => Promise<VarianteCarrito[]>;
}

export function ProveedorCarrito({
  children,
  clave = CLAVE_CARRITO,
  listarVariantes = listarVariantesCarrito,
}: PropiedadesProveedorCarrito) {
  const [lineas, asignarLineas] = useState<LineaCarrito[]>(function () {
    return leerCarrito(clave);
  });
  const actuales = useRef(lineas);
  const guardadas = useRef(serializarCarrito(lineas));

  const actualizar = useCallback(function (siguientes: LineaCarrito[]) {
    actuales.current = siguientes;
    asignarLineas(siguientes);
  }, []);

  useEffect(
    function () {
      const serializadas = serializarCarrito(lineas);
      if (serializadas !== guardadas.current) {
        guardadas.current = serializadas;
        guardarCarrito(lineas, clave);
      }
    },
    [lineas, clave],
  );

  useEffect(
    function () {
      function alCambiarAlmacenamiento(evento: StorageEvent) {
        if (evento.key !== clave && evento.key !== null) {
          return;
        }
        const recibidas = leerCarrito(clave);
        guardadas.current = serializarCarrito(recibidas);
        actualizar(recibidas);
      }
      window.addEventListener('storage', alCambiarAlmacenamiento);
      return function () {
        window.removeEventListener('storage', alCambiarAlmacenamiento);
      };
    },
    [actualizar, clave],
  );

  const agregar = useCallback(
    function (datos: DatosLineaCarrito, cantidad: number): ResultadoAgregarCarrito {
      const { lineas: siguientes, ...resultado } = agregarLinea(actuales.current, datos, cantidad);
      if (resultado.agregado) {
        actualizar(siguientes);
      }
      return resultado;
    },
    [actualizar],
  );

  const cambiarCantidad = useCallback(
    function (varianteId: number, cantidad: number) {
      actualizar(cambiarCantidadLinea(actuales.current, varianteId, cantidad));
    },
    [actualizar],
  );

  const quitar = useCallback(
    function (varianteId: number) {
      actualizar(quitarLinea(actuales.current, varianteId));
    },
    [actualizar],
  );

  const vaciar = useCallback(
    function () {
      actualizar([]);
    },
    [actualizar],
  );

  const revalidar = useCallback(
    async function (): Promise<CambioCarrito[]> {
      const ids = actuales.current.map(function (linea) {
        return linea.varianteId;
      });
      if (ids.length === 0) {
        return [];
      }
      const variantes = await listarVariantes(ids);
      const resultado = aplicarRevalidacion(actuales.current, variantes);
      actualizar(resultado.lineas);
      return resultado.cambios;
    },
    [actualizar, listarVariantes],
  );

  const valor = useMemo<ValorCarrito>(
    function () {
      const totales = calcularTotales(lineas);
      return {
        lineas,
        unidades: totales.unidades,
        total: totales.total,
        agregar,
        cambiarCantidad,
        quitar,
        vaciar,
        revalidar,
      };
    },
    [lineas, agregar, cambiarCantidad, quitar, vaciar, revalidar],
  );

  return <ContextoCarrito value={valor}>{children}</ContextoCarrito>;
}
