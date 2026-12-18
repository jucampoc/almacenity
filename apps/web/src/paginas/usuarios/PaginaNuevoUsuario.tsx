import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { RolEmpresa, SolicitudInvitarUsuario } from '@almacenity/tipos';
import { invitarUsuario, clavesSolicitudesInvitacion } from '../../api/cuentas';
import { clavesRoles } from '../../api/roles';
import { clavesUsuarios } from '../../api/usuarios';
import { AvisoExito } from '../../componentes/AvisoExito';
import { SolicitudesInvitacion } from '../../componentes/cuentas/SolicitudesInvitacion';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { SelectorRol } from './SelectorRol';

const CLASES_ASIGNABLES = ['dueno', 'empleado'] as const;

export function PaginaNuevoUsuario() {
  const clienteConsultas = useQueryClient();
  const [aviso, asignarAviso] = useState<string | null>(null);
  const [nombre, asignarNombre] = useState('');
  const [correo, asignarCorreo] = useState('');
  const [telefono, asignarTelefono] = useState('');
  const [rol, asignarRol] = useState<RolEmpresa | null>(null);

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudInvitarUsuario) {
      return invitarUsuario(solicitud);
    },
    onSuccess: async function (respuesta) {
      await clienteConsultas.invalidateQueries({ queryKey: clavesUsuarios.todas });
      await clienteConsultas.invalidateQueries({ queryKey: clavesRoles.lista });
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
    if (!rol) {
      return;
    }
    const telefonoLimpio = telefono.trim();
    mutacion.mutate({
      nombre,
      correo: correo.trim(),
      telefono: telefonoLimpio || undefined,
      rolId: rol.id,
    });
  }

  return (
    <div className="@container flex flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Invitar usuario</h1>
      <p className="text-cuerpo text-texto-suave">
        Si el correo se puede usar, recibirá un enlace de activación de un solo uso. La persona
        verifica el correo, elige su contraseña y acepta los términos; nadie más conoce la
        contraseña.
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
          <SelectorRol
            valor={rol?.id ?? null}
            clases={CLASES_ASIGNABLES}
            ayuda="Define qué puede hacer. Administra los roles en Usuarios › Roles."
            alCambiar={asignarRol}
          />
          {aviso && <AvisoExito mensaje={aviso} />}
          <ErroresApi error={mutacion.error} />
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="submit" disabled={mutacion.isPending} className={CLASES_BOTON_PRINCIPAL}>
              {mutacion.isPending ? 'Enviando…' : 'Enviar invitación'}
            </button>
            <Link to="/usuarios" className={CLASES_BOTON_SECUNDARIO}>
              Volver
            </Link>
          </div>
        </form>
        <SolicitudesInvitacion
          alcance="empresa"
          campoRol={function (campo) {
            return (
              <SelectorRol
                valor={campo.valor}
                clases={CLASES_ASIGNABLES}
                alCambiar={function (elegido) {
                  campo.alCambiar(elegido?.id ?? null);
                }}
              />
            );
          }}
        />
      </div>
    </div>
  );
}
