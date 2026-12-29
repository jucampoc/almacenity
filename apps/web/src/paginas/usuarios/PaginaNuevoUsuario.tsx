import { Heading } from '@astryxdesign/core/Heading';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { RespuestaSolicitudEnviada, RolEmpresa } from '@almacenity/tipos';
import { Boton } from '../../componentes/formulario/Boton';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import {
  clavesSolicitudesInvitacion,
  crearUsuarioConCredenciales,
  invitarUsuario,
} from '../../api/cuentas';
import { clavesRoles } from '../../api/roles';
import { clavesSeguridad, obtenerPerfilPropio } from '../../api/seguridad';
import { clavesUsuarios } from '../../api/usuarios';
import { AvisoExito } from '../../componentes/AvisoExito';
import { SolicitudesInvitacion } from '../../componentes/cuentas/SolicitudesInvitacion';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { usuarioDeEmpresa } from '../../sesion/usuarioDeEmpresa';
import { SelectorRol } from './SelectorRol';

const CLASES_ASIGNABLES = ['empleado', 'dueno'] as const;

function textoDelBoton(invita: boolean, enviando: boolean): string {
  if (invita) {
    return enviando ? 'Enviando…' : 'Enviar invitación';
  }
  return enviando ? 'Creando…' : 'Crear empleado';
}

export function PaginaNuevoUsuario() {
  const clienteConsultas = useQueryClient();
  const [aviso, asignarAviso] = useState<string | null>(null);
  const [nombre, asignarNombre] = useState('');
  const [correo, asignarCorreo] = useState('');
  const [nombreUsuario, asignarNombreUsuario] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [telefono, asignarTelefono] = useState('');
  const [rol, asignarRol] = useState<RolEmpresa | null>(null);

  const esAdministrador = rol?.clase === 'dueno';
  const perfil = useQuery({
    queryKey: clavesSeguridad.perfilPropio,
    queryFn: obtenerPerfilPropio,
  });
  const identificadorEmpresa = perfil.data?.identificadorEmpresa;

  const mutacion = useMutation({
    mutationFn: function (rolId: number): Promise<RespuestaSolicitudEnviada> {
      const datos = { nombre, telefono: telefono.trim() || undefined, rolId };
      return esAdministrador
        ? invitarUsuario({ ...datos, correo: correo.trim() })
        : crearUsuarioConCredenciales({
            ...datos,
            nombreUsuario,
            contrasena,
            correo: correo.trim() || undefined,
          });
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
    mutacion.mutate(rol.id);
  }

  return (
    <div className="@container flex flex-col gap-4">
      <Heading level={1}>Crear empleado</Heading>
      <p className="text-cuerpo text-texto-suave">
        Crea sus credenciales de acceso. El empleado podrá cambiar la contraseña después de entrar.
        El correo es opcional y sirve para avisos o recuperación cuando se verifique. Si el rol es
        de administrador, recibirá una invitación en su correo y elegirá su propia contraseña.
      </p>
      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,36rem)_minmax(0,1fr)]">
        <form
          onSubmit={enviar}
          className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
        >
          <SelectorRol
            valor={rol?.id ?? null}
            clases={CLASES_ASIGNABLES}
            ayuda="Define qué puede hacer. Administra los roles en Usuarios › Roles."
            alCambiar={asignarRol}
          />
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
          {!esAdministrador && (
            <>
              <CampoTexto
                id="nombre-usuario"
                etiqueta="Nombre de usuario"
                required
                minLength={3}
                maxLength={40}
                autoComplete="off"
                ayuda={
                  identificadorEmpresa
                    ? `Entrará como ${usuarioDeEmpresa(nombreUsuario, identificadorEmpresa)}. Usa letras sin tilde, números, puntos o guiones.`
                    : 'Único dentro de esta empresa. Usa letras sin tilde, números, puntos o guiones.'
                }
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
            </>
          )}
          <CampoTexto
            id="correo"
            etiqueta={esAdministrador ? 'Correo' : 'Correo (opcional)'}
            required={esAdministrador}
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
          {aviso && <AvisoExito mensaje={aviso} />}
          <ErroresApi error={mutacion.error} />
          <div className="flex flex-col gap-3 sm:flex-row">
            <Boton type="submit" disabled={mutacion.isPending} variante="principal">
              {textoDelBoton(esAdministrador, mutacion.isPending)}
            </Boton>
            <EnlaceBoton to="/usuarios" variante="secundario">
              Volver
            </EnlaceBoton>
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
