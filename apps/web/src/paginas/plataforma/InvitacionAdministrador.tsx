import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { invitarPrimerAdministrador } from '../../api/empresasPlataforma';
import { AvisoExito } from '../../componentes/AvisoExito';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { CLASES_TARJETA } from './textos';

export function InvitacionAdministrador({ empresaId }: { empresaId: number }) {
  const [nombre, asignarNombre] = useState('');
  const [correo, asignarCorreo] = useState('');
  const invitacion = useMutation({
    mutationFn: function () {
      return invitarPrimerAdministrador(empresaId, {
        nombre: nombre.trim(),
        correo: correo.trim(),
      });
    },
    onSuccess: function () {
      asignarNombre('');
      asignarCorreo('');
    },
  });

  return (
    <section aria-labelledby="titulo-invitacion" className={CLASES_TARJETA}>
      <h2 id="titulo-invitacion" className="text-subtitulo font-semibold text-texto">
        Invitar al primer Administrador de la empresa
      </h2>
      <p className="text-cuerpo text-texto">
        Recibe un enlace de 24 horas para crear su contraseña. Invitar otra vez anula el enlace
        anterior. Solo sirve mientras la empresa no tenga Administrador.
      </p>
      {invitacion.isSuccess && nombre === '' && correo === '' && (
        <AvisoExito mensaje={invitacion.data.mensaje} />
      )}
      <form
        className="flex flex-col gap-4"
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          invitacion.mutate();
        }}
      >
        <CampoTexto
          id="nombre-administrador"
          etiqueta="Nombre"
          required
          maxLength={100}
          value={nombre}
          onChange={function (evento) {
            asignarNombre(evento.target.value);
          }}
        />
        <CampoTexto
          id="correo-administrador"
          etiqueta="Correo electrónico"
          type="email"
          required
          maxLength={150}
          value={correo}
          onChange={function (evento) {
            asignarCorreo(evento.target.value);
          }}
        />
        <ErroresApi error={invitacion.error} />
        <button
          type="submit"
          disabled={nombre.trim() === '' || correo.trim() === '' || invitacion.isPending}
          className={CLASES_BOTON_SECUNDARIO}
        >
          {invitacion.isPending ? 'Enviando…' : 'Enviar invitación'}
        </button>
      </form>
    </section>
  );
}
