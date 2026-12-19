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

export function AnulacionConMotivo({
  id,
  texto,
  descripcion,
  ayuda,
  anular,
}: {
  id: string;
  texto: string;
  descripcion: string;
  ayuda: string;
  anular: (motivo: string) => Promise<unknown>;
}) {
  const clienteConsultas = useQueryClient();
  const [abierta, asignarAbierta] = useState(false);
  const [motivo, asignarMotivo] = useState('');
  const anulacion = useMutation({
    mutationFn: function () {
      return anular(motivo.trim());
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
        anulacion.mutate();
      }}
    >
      <CampoTexto
        id={id}
        etiqueta="Motivo de la anulación"
        ayuda={ayuda}
        required
        maxLength={LONGITUD_MOTIVO_SUSCRIPCION}
        value={motivo}
        onChange={function (evento) {
          asignarMotivo(evento.target.value);
        }}
      />
      <ErroresApi error={anulacion.error} />
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={motivo.trim() === '' || anulacion.isPending}
          className={CLASES_BOTON_PELIGRO}
        >
          {anulacion.isPending ? 'Anulando…' : 'Confirmar anulación'}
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
