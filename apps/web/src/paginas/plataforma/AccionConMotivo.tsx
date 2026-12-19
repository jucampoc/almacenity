import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LONGITUD_MOTIVO_SUSCRIPCION } from '@almacenity/tipos';
import { clavesEmpresas } from '../../api/empresasPlataforma';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
} from '../../componentes/formulario/estilos';
import { generarUuid } from '../../pedidos/claveIdempotencia';

export function AccionConMotivo({
  id,
  texto,
  descripcion,
  ayuda,
  etiqueta = 'Motivo de la anulación',
  confirmar = 'Confirmar anulación',
  accion,
}: {
  id: string;
  texto: string;
  descripcion: string;
  ayuda: string;
  etiqueta?: string;
  confirmar?: string;
  accion: (motivo: string, clave: string) => Promise<unknown>;
}) {
  const clienteConsultas = useQueryClient();
  const [abierta, asignarAbierta] = useState(false);
  const [motivo, asignarMotivo] = useState('');
  const [clave, asignarClave] = useState(generarUuid);
  const envio = useMutation({
    mutationFn: function () {
      return accion(motivo.trim(), clave);
    },
    onSettled: function () {
      return clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas });
    },
  });

  if (!abierta) {
    return (
      <button
        type="button"
        aria-label={descripcion}
        onClick={function () {
          asignarAbierta(true);
        }}
        className={`${CLASES_BOTON_TEXTO} min-h-12 self-start`}
      >
        {texto}
      </button>
    );
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={function (evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        envio.mutate();
      }}
    >
      <CampoTexto
        id={id}
        etiqueta={etiqueta}
        ayuda={ayuda}
        required
        maxLength={LONGITUD_MOTIVO_SUSCRIPCION}
        value={motivo}
        onChange={function (evento) {
          asignarMotivo(evento.target.value);
          asignarClave(generarUuid());
        }}
      />
      <ErroresApi error={envio.error} />
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={motivo.trim() === '' || envio.isPending}
          className={CLASES_BOTON_PELIGRO}
        >
          {envio.isPending ? 'Guardando…' : confirmar}
        </button>
        <button
          type="button"
          onClick={function () {
            asignarAbierta(false);
          }}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Volver
        </button>
      </div>
    </form>
  );
}
