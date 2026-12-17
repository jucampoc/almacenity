import { useMutation } from '@tanstack/react-query';
import { XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { anularInvitacion, type AlcanceCuentas } from '../../api/cuentas';
import { AvisoExito } from '../AvisoExito';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_BOTON_PELIGRO } from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesAnularInvitacion {
  alcance: AlcanceCuentas;
}

export function AnularInvitacion({ alcance }: PropiedadesAnularInvitacion) {
  const [correo, asignarCorreo] = useState('');
  const mutacion = useMutation({
    mutationFn: function (escrito: string) {
      return anularInvitacion(alcance, escrito);
    },
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    mutacion.mutate(correo.trim());
  }

  return (
    <form
      onSubmit={enviar}
      aria-labelledby="titulo-anular-invitacion"
      className="flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6"
    >
      <h2 id="titulo-anular-invitacion" className="text-cuerpo-destacado font-semibold text-texto">
        Anular una invitación
      </h2>
      <p className="text-cuerpo text-texto-suave">
        Escribe el correo al que la pediste. Si había una invitación pendiente, su enlace deja de
        servir.
      </p>
      <CampoTexto
        id="correo-anular"
        etiqueta="Correo de la invitación"
        type="email"
        required
        maxLength={150}
        autoComplete="off"
        value={correo}
        onChange={function (evento) {
          asignarCorreo(evento.target.value);
          mutacion.reset();
        }}
      />
      <ErroresApi error={mutacion.error} />
      {mutacion.isSuccess && <AvisoExito mensaje={mutacion.data.mensaje} />}
      <div>
        <button type="submit" disabled={mutacion.isPending} className={CLASES_BOTON_PELIGRO}>
          <XCircle size={TAMANO_ICONO.control} aria-hidden="true" />
          {mutacion.isPending ? 'Anulando…' : 'Anular invitación'}
        </button>
      </div>
    </form>
  );
}
