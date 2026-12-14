import type { PedidoCliente, PerfilCompra } from '@almacenity/tipos';
import { ClipboardList } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { crearPedidoCliente } from '../../api/ventas';
import { aCentavos } from '../../carrito/lineas';
import { totalDeCompra, type LineaCompra } from '../../compra/lineasCompra';
import { CLAVE_IDEMPOTENCIA_COMPRA } from '../../compra/almacenamiento';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { AvisoConflicto } from '../../componentes/pedidos/AvisoConflicto';
import { CampoNota } from '../../componentes/pedidos/CampoNota';
import { leerConflicto, type Conflicto } from '../../pedidos/conflictos';
import { obtenerClaveIdempotencia } from '../../pedidos/claveIdempotencia';
import { formatearPesos } from '../../utilidades/formato';

function firmaCompra(lineas: LineaCompra[]): string {
  return JSON.stringify(
    lineas
      .map(function (linea) {
        return [linea.variante.varianteId, linea.cantidad, aCentavos(linea.variante.precio)];
      })
      .sort(function (a, b) {
        return a[0] - b[0];
      }),
  );
}

interface PropiedadesConfirmacion {
  lineas: LineaCompra[];
  perfil: PerfilCompra;
  alEditarPerfil: () => void;
  alRevalidar: () => Promise<unknown>;
  alCrear: (pedido: PedidoCliente) => void;
}

export function ConfirmacionCompra({
  lineas,
  perfil,
  alEditarPerfil,
  alRevalidar,
  alCrear,
}: PropiedadesConfirmacion) {
  const [nota, asignarNota] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const [conflicto, asignarConflicto] = useState<Conflicto | null>(null);
  const pedibles = lineas.filter(function (linea) {
    return linea.cantidad > 0;
  });
  const ajustadas = lineas.some(function (linea) {
    return linea.cantidad !== linea.solicitada;
  });

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando || pedibles.length === 0) {
      return;
    }
    asignarEnviando(true);
    asignarError(null);
    asignarConflicto(null);
    const textoNota = nota.trim();
    try {
      const pedido = await crearPedidoCliente({
        lineas: pedibles.map(function (linea) {
          return {
            varianteId: linea.variante.varianteId,
            cantidad: linea.cantidad,
            precioEsperado: linea.variante.precio,
          };
        }),
        ...(textoNota ? { nota: textoNota } : {}),
        claveIdempotencia: obtenerClaveIdempotencia(
          firmaCompra(pedibles),
          CLAVE_IDEMPOTENCIA_COMPRA,
        ),
      });
      alCrear(pedido);
    } catch (motivo) {
      const nuevo = leerConflicto(motivo);
      if (nuevo) {
        asignarConflicto(nuevo);
        await alRevalidar();
      } else {
        asignarError(motivo);
      }
      asignarEnviando(false);
    }
  }

  return (
    <form
      aria-labelledby="titulo-confirmar"
      onSubmit={function (evento) {
        void enviar(evento);
      }}
      className="flex flex-col gap-4"
    >
      <h2 id="titulo-confirmar" className="text-subtitulo font-semibold text-texto">
        Confirmar pedido
      </h2>
      <section
        aria-label="Datos de entrega"
        className="flex flex-col gap-1 rounded-md border border-borde p-4"
      >
        <span className="font-semibold text-texto">{perfil.nombre}</span>
        <span className="text-cuerpo text-texto">{perfil.direccion}</span>
        {perfil.telefono && (
          <span className="text-cuerpo-pequeno text-texto-suave">{perfil.telefono}</span>
        )}
        <button
          type="button"
          onClick={alEditarPerfil}
          className={`${CLASES_BOTON_TEXTO} self-start`}
        >
          Cambiar datos de entrega
        </button>
      </section>
      {conflicto && (
        <AvisoConflicto
          conflicto={conflicto}
          indicacion="Actualizamos el resumen con los datos vigentes. Revísalo y confirma de nuevo."
        />
      )}
      {ajustadas && !conflicto && (
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          Ajustamos algunas cantidades a lo disponible. Revisa el resumen antes de confirmar.
        </p>
      )}
      <CampoNota valor={nota} alCambiar={asignarNota} />
      <ErroresApi error={error} />
      {pedibles.length === 0 ? (
        <p className="text-texto-suave">No hay productos disponibles para pedir.</p>
      ) : (
        <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
          <ClipboardList size={TAMANO_ICONO.control} aria-hidden="true" />
          {enviando
            ? 'Enviando pedido…'
            : `Confirmar pedido por ${formatearPesos(totalDeCompra(pedibles))}`}
        </button>
      )}
    </form>
  );
}
