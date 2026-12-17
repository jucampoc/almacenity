import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { RolEmpresa, SolicitudInvitarUsuario } from '@almacenity/tipos';
import { invitarUsuario } from '../../api/cuentas';
import { clavesRoles } from '../../api/roles';
import { clavesUsuarios } from '../../api/usuarios';
import { AnularInvitacion } from '../../componentes/cuentas/AnularInvitacion';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { SelectorRol } from './SelectorRol';

const CLASES_ASIGNABLES = ['dueno', 'empleado'] as const;

export function PaginaNuevoUsuario() {
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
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
      const estado: EstadoConAviso = { aviso: respuesta.mensaje };
      navegar('/usuarios', { state: estado });
    },
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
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
    <div className="flex max-w-xl flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Invitar usuario</h1>
      <p className="text-cuerpo text-texto-suave">
        Si el correo se puede usar, recibirá un enlace de activación de un solo uso. La persona
        verifica el correo, elige su contraseña y acepta los términos; nadie más conoce la
        contraseña.
      </p>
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
          ayuda="Con este correo inicia sesión. Allí llega la invitación. Si ya la pediste, repetirla envía un enlace nuevo."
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
        <ErroresApi error={mutacion.error} />
        <div className="flex flex-col gap-3 sm:flex-row">
          <button type="submit" disabled={mutacion.isPending} className={CLASES_BOTON_PRINCIPAL}>
            {mutacion.isPending ? 'Enviando…' : 'Enviar invitación'}
          </button>
          <Link to="/usuarios" className={CLASES_BOTON_SECUNDARIO}>
            Cancelar
          </Link>
        </div>
      </form>
      <AnularInvitacion alcance="usuarios" />
    </div>
  );
}
