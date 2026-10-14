import type { PedidoCliente, SolicitudEditarPedido } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { clavesCatalogo, listarVariantesCarrito } from '../../api/catalogo';
import { clasificarErrorEdicion, type Conflicto } from '../../pedidos/conflictos';
import {
  aplicarConflicto,
  lineasDesdePedido,
  type LineaEditable,
} from '../../pedidos/lineasPedido';
import { useLineasPedido } from '../../pedidos/useLineasPedido';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_SECUNDARIO } from '../formulario/estilos';
import { MensajeError } from '../MensajeError';
import { AvisoConflicto } from './AvisoConflicto';
import { CampoNota } from './CampoNota';
import { EditorLineasPedido } from './EditorLineasPedido';

type PedidoEditable = PedidoCliente & { version: string };

const INDICACIONES: Record<Conflicto['tipo'], string> = {
  stock: 'Ajustamos las cantidades a lo disponible. Revisa los cambios y vuelve a guardarlos.',
  precio: 'Actualizamos los precios. Revisa los cambios y vuelve a guardarlos.',
};

interface PropiedadesEdicion<P extends PedidoEditable> {
  pedido: P;
  guardar: (solicitud: SolicitudEditarPedido) => Promise<P>;
  alGuardar: (pedido: P) => void;
  alConflictoVersion: (pedido: P) => void;
  alConflictoEstado: (mensaje: string) => void;
  alCerrar: () => void;
}

function EdicionCargada<P extends PedidoEditable>({
  pedido,
  iniciales,
  guardar,
  alGuardar,
  alConflictoVersion,
  alConflictoEstado,
  alCerrar,
}: PropiedadesEdicion<P> & { iniciales: LineaEditable[] }) {
  const { lineas, asignarLineas, agregar, cambiarCantidad, quitar } = useLineasPedido(iniciales);
  const [nota, asignarNota] = useState(pedido.nota ?? '');
  const [conflicto, asignarConflicto] = useState<Conflicto | null>(null);
  const [error, asignarError] = useState<unknown>(null);
  const [guardando, asignarGuardando] = useState(false);
  const previas = new Map(
    pedido.lineas.map(function (linea) {
      return [linea.varianteId, linea.cantidad] as const;
    }),
  );
  const disponibles = lineas.filter(function (linea) {
    return !linea.noDisponible;
  });

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardando || disponibles.length === 0) {
      return;
    }
    asignarGuardando(true);
    asignarError(null);
    asignarConflicto(null);
    const textoNota = nota.trim();
    try {
      const actualizado = await guardar({
        lineas: disponibles.map(function (linea) {
          return {
            varianteId: linea.varianteId,
            cantidad: linea.cantidad,
            precioEsperado: linea.precio,
          };
        }),
        ...(textoNota ? { nota: textoNota } : {}),
        versionEsperada: pedido.version,
      });
      alGuardar(actualizado);
    } catch (motivo) {
      const clasificado = clasificarErrorEdicion<P>(motivo);
      if (clasificado.tipo === 'version') {
        alConflictoVersion(clasificado.pedido);
        return;
      }
      if (clasificado.tipo === 'estado') {
        alConflictoEstado(clasificado.mensaje);
        return;
      }
      if (clasificado.tipo === 'conflicto') {
        asignarConflicto(clasificado.conflicto);
        asignarLineas(aplicarConflicto(lineas, clasificado.conflicto, previas));
      } else {
        asignarError(motivo);
      }
      asignarGuardando(false);
    }
  }

  return (
    <form
      aria-label="Editar pedido"
      onSubmit={enviar}
      className="flex flex-col gap-4 rounded-lg border border-borde-interactivo bg-superficie p-4"
    >
      <EditorLineasPedido
        titulo="Editar productos"
        habilitado
        lineas={lineas}
        alAgregar={agregar}
        alCambiarCantidad={cambiarCantidad}
        alQuitar={quitar}
      />
      <CampoNota valor={nota} alCambiar={asignarNota} />
      {conflicto && (
        <AvisoConflicto conflicto={conflicto} indicacion={INDICACIONES[conflicto.tipo]} />
      )}
      <ErroresApi error={error} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="submit"
          disabled={guardando || disponibles.length === 0}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </button>
        <button type="button" onClick={alCerrar} className={CLASES_BOTON_SECUNDARIO}>
          Cancelar edición
        </button>
      </div>
    </form>
  );
}

export function FormularioEdicionPedido<P extends PedidoEditable>(
  propiedades: PropiedadesEdicion<P>,
) {
  const ids = propiedades.pedido.lineas.map(function (linea) {
    return linea.varianteId;
  });
  const consulta = useQuery({
    queryKey: [...clavesCatalogo.todas, 'variantes', ids],
    queryFn: function () {
      return listarVariantesCarrito(ids);
    },
    staleTime: 0,
  });

  if (consulta.isPending) {
    return (
      <p role="status" className="text-cuerpo text-texto-suave">
        Consultando la disponibilidad…
      </p>
    );
  }
  if (consulta.isError) {
    return (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  }
  return (
    <EdicionCargada
      {...propiedades}
      iniciales={lineasDesdePedido(propiedades.pedido.lineas, consulta.data)}
    />
  );
}
