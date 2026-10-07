import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { MovimientoRegistrado } from '@almacenity/tipos';
import { clavesInventario } from '../../api/inventario';
import type { VarianteElegida } from '../../componentes/inventario/BuscadorVariantes';
import { borrarBorrador, guardarBorrador, leerBorrador } from '../../utilidades/borrador';
import { nombreLinea, type LineaBase } from './lineas';

interface BorradorMovimientos<L> {
  lineas: L[];
  texto: string;
}

function leerBorradorMovimientos<L>(clave: string): BorradorMovimientos<L> {
  const guardado = leerBorrador<BorradorMovimientos<L>>(clave);
  if (!guardado || !Array.isArray(guardado.lineas)) {
    return { lineas: [], texto: '' };
  }
  return {
    lineas: guardado.lineas,
    texto: typeof guardado.texto === 'string' ? guardado.texto : '',
  };
}

export function useFormularioMovimientos<L extends LineaBase, S>(
  clave: string,
  registrar: (solicitud: S) => Promise<MovimientoRegistrado[]>,
) {
  const clienteConsultas = useQueryClient();
  const [inicial] = useState(function () {
    return leerBorradorMovimientos<L>(clave);
  });
  const campos = useRef(new Map<number, HTMLInputElement>());
  const [lineas, asignarLineas] = useState<L[]>(inicial.lineas);
  const [texto, asignarTexto] = useState(inicial.texto);
  const [errores, asignarErrores] = useState<Record<string, string>>({});
  const [avisoDuplicado, asignarAvisoDuplicado] = useState('');
  const [registrados, asignarRegistrados] = useState<MovimientoRegistrado[] | null>(null);

  useEffect(
    function () {
      if (lineas.length === 0 && texto.trim() === '') {
        borrarBorrador(clave);
      } else {
        guardarBorrador<BorradorMovimientos<L>>(clave, { lineas, texto });
      }
    },
    [clave, lineas, texto],
  );

  function descartar() {
    asignarLineas([]);
    asignarTexto('');
    asignarErrores({});
    asignarAvisoDuplicado('');
    borrarBorrador(clave);
  }

  const mutacion = useMutation({
    mutationFn: function (solicitud: S) {
      return registrar(solicitud);
    },
    onSuccess: async function (movimientos) {
      asignarRegistrados(movimientos);
      descartar();
      await clienteConsultas.invalidateQueries({ queryKey: clavesInventario.productos });
    },
  });

  function agregar(elegida: VarianteElegida, crear: (elegida: VarianteElegida) => L) {
    const existente = lineas.find(function (linea) {
      return linea.varianteId === elegida.varianteId;
    });
    if (existente) {
      asignarAvisoDuplicado(`${nombreLinea(existente)}: ya está en la lista`);
      campos.current.get(elegida.varianteId)?.focus();
      return;
    }
    asignarAvisoDuplicado('');
    asignarLineas(function (anteriores) {
      return [...anteriores, crear(elegida)];
    });
  }

  function actualizar(varianteId: number, cambios: Partial<L>) {
    asignarLineas(function (anteriores) {
      return anteriores.map(function (linea) {
        return linea.varianteId === varianteId ? { ...linea, ...cambios } : linea;
      });
    });
  }

  function quitar(varianteId: number) {
    asignarLineas(function (anteriores) {
      return anteriores.filter(function (linea) {
        return linea.varianteId !== varianteId;
      });
    });
  }

  function registrarCampo(varianteId: number) {
    return function (elemento: HTMLInputElement | null) {
      if (elemento) {
        campos.current.set(varianteId, elemento);
      } else {
        campos.current.delete(varianteId);
      }
    };
  }

  function registrarOtro() {
    asignarRegistrados(null);
    mutacion.reset();
  }

  return {
    lineas,
    texto,
    asignarTexto,
    errores,
    asignarErrores,
    avisoDuplicado,
    agregar,
    actualizar,
    quitar,
    registrarCampo,
    descartar,
    hayContenido: lineas.length > 0 || texto.trim() !== '',
    mutacion,
    registrados,
    registrarOtro,
  };
}
