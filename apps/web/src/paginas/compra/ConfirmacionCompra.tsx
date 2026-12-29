import { Heading } from '@astryxdesign/core/Heading';
import type { PedidoCliente, PerfilCompra } from '@almacenity/tipos';
import { ClipboardList } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Boton } from '../../componentes/formulario/Boton';
import { crearPedidoCliente } from '../../api/ventas';
import { aCentavos } from '../../carrito/lineas';
import { totalDeCompra, type LineaCompra } from '../../compra/lineasCompra';
import { CLAVE_IDEMPOTENCIA_COMPRA } from '../../compra/almacenamiento';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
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
  codigoMayorista?: string;
  lineas: LineaCompra[];
  perfil: PerfilCompra;
  alEditarPerfil: () => void;
  alRevalidar: () => Promise<unknown>;
  alCrear: (pedido: PedidoCliente) => void;
}

export function ConfirmacionCompra({
  codigoMayorista,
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
        ...(codigoMayorista ? { codigoMayorista } : {}),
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
      <Heading level={2} id="titulo-confirmar" className="text-subtitulo font-semibold">
        Confirmar pedido
      </Heading>
      <section
        aria-label="Datos de entrega"
        className="flex flex-col gap-1 rounded-md border border-borde p-4"
      >
        <span className="font-semibold text-texto">{perfil.nombre}</span>
        <span className="text-cuerpo text-texto">{perfil.direccion}</span>
        {perfil.telefono && (
          <span className="text-cuerpo-pequeno text-texto-suave">{perfil.telefono}</span>
        )}
        <Boton onClick={alEditarPerfil} variante="texto" className="self-start">
          Cambiar datos de entrega
        </Boton>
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
        <Boton type="submit" disabled={enviando} variante="principal" icono={ClipboardList}>
          {enviando
            ? 'Enviando pedido…'
            : `Confirmar pedido por ${formatearPesos(totalDeCompra(pedibles))}`}
        </Boton>
      )}
    </form>
  );
}
