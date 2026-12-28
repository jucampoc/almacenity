import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LONGITUD_MOTIVO_SUSCRIPCION } from '@almacenity/tipos';
import { Boton } from '../../componentes/formulario/Boton';
import { clavesEmpresas } from '../../api/empresasPlataforma';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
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
      <Boton
        aria-label={descripcion}
        onClick={function () {
          asignarAbierta(true);
        }}
        variante="texto"
        className="self-start"
      >
        {texto}
      </Boton>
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
        <Boton type="submit" disabled={motivo.trim() === '' || envio.isPending} variante="peligro">
          {envio.isPending ? 'Guardando…' : confirmar}
        </Boton>
        <Boton
          onClick={function () {
            asignarAbierta(false);
          }}
          variante="secundario"
        >
          Volver
        </Boton>
      </div>
    </form>
  );
}
