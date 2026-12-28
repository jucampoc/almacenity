import { Heading } from '@astryxdesign/core/Heading';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { EnlaceTexto } from '../formulario/EnlaceTexto';
import { Boton } from '../formulario/Boton';
import {
  autorizarPromociones,
  clavesPromociones,
  consultarPromociones,
  retirarPromociones,
} from '../../api/compra';
import { formatearFechaHora } from '../../utilidades/fechas';
import { ErroresApi } from '../formulario/ErroresApi';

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
        <EnlaceTexto
          href={texto.url}
          target="_blank"
          rel="noreferrer"
          subrayado
          icono={ExternalLink}
          className="flex min-h-control text-cuerpo font-semibold"
        >
          Leer la autorización de promociones
        </EnlaceTexto>
        <ErroresApi error={cambio.error} />
        <div className="mt-auto flex flex-col gap-3 sm:flex-row sm:items-center">
          {estado.autorizada ? (
            <Boton
              disabled={cambio.isPending}
              onClick={function () {
                cambio.mutate(null);
              }}
              variante="secundario"
            >
              Dejar de recibir promociones
            </Boton>
          ) : (
            <Boton
              disabled={cambio.isPending}
              onClick={function () {
                cambio.mutate(texto.version);
              }}
              variante="principal"
            >
              Recibir promociones por correo
            </Boton>
          )}
        </div>
      </>
    );
  }

  return (
    <section aria-labelledby="titulo-promociones" className={className}>
      <Heading level={2} id="titulo-promociones" className="text-cuerpo-destacado font-semibold">
        Promociones
      </Heading>
      {contenido}
    </section>
  );
}
