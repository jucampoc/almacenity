import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { SolicitudInvitarEmpleado } from '@almacenity/tipos';
import { invitarEmpleado } from '../../api/cuentas';
import { clavesEmpleados } from '../../api/empleados';
import { AnularInvitacion } from '../../componentes/cuentas/AnularInvitacion';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import type { EstadoConAviso } from '../../utilidades/navegacion';

export function PaginaInvitarEmpleado() {
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
  const [nombre, asignarNombre] = useState('');
  const [correo, asignarCorreo] = useState('');
  const [telefono, asignarTelefono] = useState('');

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudInvitarEmpleado) {
      return invitarEmpleado(solicitud);
    },
    onSuccess: async function (respuesta) {
      await clienteConsultas.invalidateQueries({ queryKey: clavesEmpleados.todas });
      const estado: EstadoConAviso = { aviso: respuesta.mensaje };
      navegar('/empleados', { state: estado });
    },
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const telefonoLimpio = telefono.trim();
    mutacion.mutate({
      nombre,
      correo: correo.trim(),
      telefono: telefonoLimpio || undefined,
    });
  }

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Invitar empleado</h1>
      <p className="text-cuerpo text-texto-suave">
        Si el correo se puede usar, recibirá un enlace de activación de un solo uso, válido por 72
        horas. La persona elige su contraseña al activarla.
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
        <div className="flex flex-col gap-1">
          <span className={CLASES_ETIQUETA}>Rol</span>
          <span className="text-texto">Empleado</span>
          <span className="text-cuerpo-pequeno text-texto-suave">
            El Administrador de la empresa asigna después un rol más específico.
          </span>
        </div>
        <ErroresApi error={mutacion.error} />
        <div className="flex flex-col gap-3 sm:flex-row">
          <button type="submit" disabled={mutacion.isPending} className={CLASES_BOTON_PRINCIPAL}>
            {mutacion.isPending ? 'Enviando…' : 'Enviar invitación'}
          </button>
          <Link to="/empleados" className={CLASES_BOTON_SECUNDARIO}>
            Cancelar
          </Link>
        </div>
      </form>
      <AnularInvitacion alcance="empleados" />
    </div>
  );
}
