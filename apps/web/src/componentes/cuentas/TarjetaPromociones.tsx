import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import {
  autorizarPromociones,
  clavesPromociones,
  consultarPromociones,
  retirarPromociones,
} from '../../api/compra';
import { formatearFechaHora } from '../../utilidades/fechas';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_SECUNDARIO } from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesTarjetaPromociones {
  className: string;
}

export function TarjetaPromociones({ className }: PropiedadesTarjetaPromociones) {
  const clienteConsultas = useQueryClient();
  const consulta = useQuery({
    queryKey: clavesPromociones.estado,
    queryFn: consultarPromociones,
    retry: false,
  });
  const cambio = useMutation({
    mutationFn: function (autorizar: string | null) {
      return autorizar ? autorizarPromociones(autorizar) : retirarPromociones();
    },
    onSuccess: function (estado) {
      clienteConsultas.setQueryData(clavesPromociones.estado, estado);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando…
      </p>
    );
  } else if (consulta.isError || !consulta.data.texto) {
    contenido = (
      <p className="text-cuerpo text-texto-suave">
        Esta tienda todavía no ofrece promociones por correo.
      </p>
    );
  } else {
    const estado = consulta.data;
    const texto = consulta.data.texto;
    contenido = (
      <>
        <p className="text-cuerpo text-texto">
          {estado.autorizada && estado.otorgadaEn
            ? `Recibes promociones por correo desde ${formatearFechaHora(estado.otorgadaEn)}.`
            : 'No recibes promociones. Es opcional y no afecta tus compras.'}
        </p>
        <a
          href={texto.url}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-12 items-center gap-2 text-cuerpo font-semibold text-texto-primario underline"
        >
          <ExternalLink size={TAMANO_ICONO.control} aria-hidden="true" />
          Leer la autorización de promociones
        </a>
        <ErroresApi error={cambio.error} />
        <div className="mt-auto flex flex-col gap-3 sm:flex-row sm:items-center">
          {estado.autorizada ? (
            <button
              type="button"
              disabled={cambio.isPending}
              onClick={function () {
                cambio.mutate(null);
              }}
              className={CLASES_BOTON_SECUNDARIO}
            >
              Dejar de recibir promociones
            </button>
          ) : (
            <button
              type="button"
              disabled={cambio.isPending}
              onClick={function () {
                cambio.mutate(texto.version);
              }}
              className={CLASES_BOTON_PRINCIPAL}
            >
              Recibir promociones por correo
            </button>
          )}
        </div>
      </>
    );
  }

  return (
    <section aria-labelledby="titulo-promociones" className={className}>
      <h2 id="titulo-promociones" className="text-cuerpo-destacado font-semibold text-texto">
        Promociones
      </h2>
      {contenido}
    </section>
  );
}
