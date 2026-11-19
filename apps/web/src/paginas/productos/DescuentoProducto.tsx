import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { ProductoDetalle } from '@almacenity/tipos';
import { tieneDescuento } from '@almacenity/tipos';
import { actualizarProducto, clavesInventario } from '../../api/inventario';
import { AvisoExito } from '../../componentes/AvisoExito';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { CampoDescuento } from '../../componentes/precios/CampoDescuento';
import { VistaPreviaDescuento } from '../../componentes/precios/VistaPreviaDescuento';
import {
  formatearPorcentajeEditable,
  interpretarPorcentaje,
  MENSAJE_PORCENTAJE_INVALIDO,
} from '../../utilidades/porcentajes';

interface PropiedadesDescuentoProducto {
  producto: ProductoDetalle;
  editable: boolean;
}

function mismoValor(a: number | null, b: number | null): boolean {
  return a === b;
}

export function DescuentoProducto({ producto, editable }: PropiedadesDescuentoProducto) {
  const clienteConsultas = useQueryClient();
  const [base, asignarBase] = useState(producto.descuentoPorcentaje);
  const [texto, asignarTexto] = useState(formatearPorcentajeEditable(producto.descuentoPorcentaje));
  const [error, asignarError] = useState('');
  const [aviso, asignarAviso] = useState('');
  const interpretado = interpretarPorcentaje(texto);
  const valor = interpretado.valido ? interpretado.valor : null;
  const hayCambios = !interpretado.valido || !mismoValor(valor, base);

  const mutacion = useMutation({
    mutationFn: function (descuentoPorcentaje: number | null) {
      return actualizarProducto(producto.id, { descuentoPorcentaje });
    },
    onSuccess: async function (actualizado, enviado) {
      asignarBase(actualizado.descuentoPorcentaje);
      asignarTexto(formatearPorcentajeEditable(actualizado.descuentoPorcentaje));
      asignarAviso(tieneDescuento(enviado) ? 'Descuento guardado' : 'Producto sin descuento');
      clienteConsultas.setQueryData(clavesInventario.detalleProducto(producto.id), actualizado);
      await clienteConsultas.invalidateQueries({ queryKey: clavesInventario.productos });
    },
  });

  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarAviso('');
    if (!interpretado.valido) {
      asignarError(MENSAJE_PORCENTAJE_INVALIDO);
      return;
    }
    asignarError('');
    mutacion.mutate(interpretado.valor);
  }

  function quitar() {
    asignarAviso('');
    asignarError('');
    asignarTexto('');
    mutacion.mutate(null);
  }

  if (!editable) {
    return (
      <section
        aria-labelledby="titulo-descuento"
        className="flex flex-col gap-3 rounded-lg bg-superficie p-4 border border-borde md:p-6"
      >
        <h2 id="titulo-descuento" className="text-cuerpo-destacado font-semibold text-texto">
          Descuento
        </h2>
        <VistaPreviaDescuento
          titulo="Precio con descuento"
          precioNormal={producto.precioVigente}
          porcentaje={producto.descuentoPorcentaje}
        />
      </section>
    );
  }

  return (
    <form
      onSubmit={guardar}
      aria-labelledby="titulo-descuento"
      className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
    >
      <h2 id="titulo-descuento" className="text-cuerpo-destacado font-semibold text-texto">
        Descuento
      </h2>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Se aplica al precio normal vigente de todas las variantes, también a un precio programado
        cuando entre en vigor. Los pedidos ya creados conservan su precio.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoDescuento
          id="descuento-producto"
          valor={texto}
          error={error}
          deshabilitado={mutacion.isPending}
          alCambiar={function (nuevo) {
            asignarTexto(nuevo);
            asignarAviso('');
          }}
        />
        <VistaPreviaDescuento precioNormal={producto.precioVigente} porcentaje={valor} />
      </div>
      <ErroresApi error={mutacion.error} />
      {aviso && !hayCambios && <AvisoExito mensaje={aviso} />}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={!hayCambios || mutacion.isPending}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {mutacion.isPending ? 'Guardando…' : 'Guardar descuento'}
        </button>
        {base !== null && (
          <button
            type="button"
            disabled={mutacion.isPending}
            onClick={quitar}
            className={CLASES_BOTON_SECUNDARIO}
          >
            Quitar descuento
          </button>
        )}
      </div>
    </form>
  );
}
