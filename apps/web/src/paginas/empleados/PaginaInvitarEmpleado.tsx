import { Heading } from '@astryxdesign/core/Heading';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { SolicitudInvitarEmpleado } from '@almacenity/tipos';
import { Boton } from '../../componentes/formulario/Boton';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { invitarEmpleado, clavesSolicitudesInvitacion } from '../../api/cuentas';
import { clavesEmpleados } from '../../api/empleados';
import { AvisoExito } from '../../componentes/AvisoExito';
import { SolicitudesInvitacion } from '../../componentes/cuentas/SolicitudesInvitacion';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_ETIQUETA } from '../../componentes/formulario/estilos';

export function PaginaInvitarEmpleado() {
  const clienteConsultas = useQueryClient();
  const [aviso, asignarAviso] = useState<string | null>(null);
  const [nombre, asignarNombre] = useState('');
  const [correo, asignarCorreo] = useState('');
  const [telefono, asignarTelefono] = useState('');

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudInvitarEmpleado) {
      return invitarEmpleado(solicitud);
    },
    onSuccess: async function (respuesta) {
      await clienteConsultas.invalidateQueries({ queryKey: clavesEmpleados.todas });
      await clienteConsultas.invalidateQueries({ queryKey: clavesSolicitudesInvitacion.todas });
      asignarAviso(respuesta.mensaje);
      asignarNombre('');
      asignarCorreo('');
      asignarTelefono('');
    },
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarAviso(null);
    const telefonoLimpio = telefono.trim();
    mutacion.mutate({
      nombre,
      correo: correo.trim(),
      telefono: telefonoLimpio || undefined,
    });
  }

  return (
    <div className="@container flex flex-col gap-4">
      <Heading level={1}>Invitar empleado</Heading>
      <p className="text-cuerpo text-texto-suave">
        Si el correo se puede usar, recibirá un enlace de activación de un solo uso, válido por 72
        horas. La persona elige su contraseña al activarla.
      </p>
      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,36rem)_minmax(0,1fr)]">
        <form
          onSubmit={enviar}
          className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
        >
          <CampoTexto
            id="nombre"
            etiqueta="Nombre"
            required
            maxLength={100}
            autoComplete="off"
            value={nombre}
            onChange={function (evento) {
              asignarNombre(evento.target.value);
            }}
          />
          <CampoTexto
            id="correo"
            etiqueta="Correo"
            type="email"
            required
            maxLength={150}
            autoComplete="off"
            ayuda="Con este correo inicia sesión. Allí llega la invitación. Para reenviar o corregir una invitación usa sus acciones en «Solicitudes de invitación»."
            value={correo}
            onChange={function (evento) {
              asignarCorreo(evento.target.value);
            }}
          />
          <CampoTexto
            id="telefono"
            etiqueta="Teléfono (opcional)"
            type="tel"
            inputMode="numeric"
            maxLength={15}
            autoComplete="off"
            ayuda="Solo dígitos. Es un dato de contacto."
            value={telefono}
            onChange={function (evento) {
              asignarTelefono(evento.target.value);
            }}
          />
          <div className="flex flex-col gap-1">
            <span className={CLASES_ETIQUETA}>Rol</span>
            <span className="text-texto">Empleado</span>
            <span className="text-cuerpo-pequeno text-texto-suave">
              El Administrador de la empresa asigna después un rol más específico.
            </span>
          </div>
          {aviso && <AvisoExito mensaje={aviso} />}
          <ErroresApi error={mutacion.error} />
          <div className="flex flex-col gap-3 sm:flex-row">
            <Boton type="submit" disabled={mutacion.isPending} variante="principal">
              {mutacion.isPending ? 'Enviando…' : 'Enviar invitación'}
            </Boton>
            <EnlaceBoton to="/empleados" variante="secundario">
              Volver
            </EnlaceBoton>
          </div>
        </form>
        <SolicitudesInvitacion alcance="tienda" />
      </div>
    </div>
  );
}
