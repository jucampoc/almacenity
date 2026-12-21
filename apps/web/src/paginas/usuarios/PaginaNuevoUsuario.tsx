import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { RolEmpresa, SolicitudCrearUsuarioConCredenciales } from '@almacenity/tipos';
import { crearUsuarioConCredenciales, clavesSolicitudesInvitacion } from '../../api/cuentas';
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

const CLASES_ASIGNABLES = ['empleado'] as const;

export function PaginaNuevoUsuario() {
  const clienteConsultas = useQueryClient();
  const [aviso, asignarAviso] = useState<string | null>(null);
  const [nombre, asignarNombre] = useState('');
  const [correo, asignarCorreo] = useState('');
  const [nombreUsuario, asignarNombreUsuario] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [telefono, asignarTelefono] = useState('');
  const [rol, asignarRol] = useState<RolEmpresa | null>(null);

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudCrearUsuarioConCredenciales) {
      return crearUsuarioConCredenciales(solicitud);
    },
    onSuccess: async function (respuesta) {
      await clienteConsultas.invalidateQueries({ queryKey: clavesUsuarios.todas });
      await clienteConsultas.invalidateQueries({ queryKey: clavesRoles.lista });
      await clienteConsultas.invalidateQueries({ queryKey: clavesSolicitudesInvitacion.todas });
      asignarAviso(respuesta.mensaje);
      asignarNombre('');
      asignarCorreo('');
      asignarNombreUsuario('');
      asignarContrasena('');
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
      nombreUsuario,
      contrasena,
      correo: correo.trim() || undefined,
      telefono: telefonoLimpio || undefined,
      rolId: rol.id,
    });
  }

  return (
    <div className="@container flex flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Crear empleado</h1>
      <p className="text-cuerpo text-texto-suave">
        Crea sus credenciales de acceso. El empleado podrá cambiar la contraseña después de entrar.
        El correo es opcional y sirve para avisos o recuperación cuando se verifique.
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
            id="nombre-usuario"
            etiqueta="Nombre de usuario"
            required
            minLength={3}
            maxLength={40}
            autoComplete="off"
            ayuda="Único dentro de esta empresa. Usa letras, números, puntos, guiones o guiones bajos."
            value={nombreUsuario}
            onChange={function (evento) {
              asignarNombreUsuario(evento.target.value);
            }}
          />
          <CampoTexto
            id="contrasena-inicial"
            etiqueta="Contraseña inicial"
            type="password"
            required
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            value={contrasena}
            onChange={function (evento) {
              asignarContrasena(evento.target.value);
            }}
          />
          <CampoTexto
            id="correo"
            etiqueta="Correo (opcional)"
            type="email"
            maxLength={150}
            autoComplete="off"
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
              {mutacion.isPending ? 'Creando…' : 'Crear empleado'}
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
