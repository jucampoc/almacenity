import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { RolEmpresa, SolicitudCrearUsuario } from '@almacenity/tipos';
import { clavesRoles } from '../../api/roles';
import { clavesUsuarios, crearUsuario } from '../../api/usuarios';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { SelectorRol } from './SelectorRol';

const CLASES_ASIGNABLES = ['dueno', 'empleado', 'cliente'] as const;

export function PaginaNuevoUsuario() {
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
  const [nombre, asignarNombre] = useState('');
  const [telefono, asignarTelefono] = useState('');
  const [correo, asignarCorreo] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [rol, asignarRol] = useState<RolEmpresa | null>(null);
  const [direccion, asignarDireccion] = useState('');

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudCrearUsuario) {
      return crearUsuario(solicitud);
    },
    onSuccess: async function () {
      await clienteConsultas.invalidateQueries({ queryKey: clavesUsuarios.todas });
      await clienteConsultas.invalidateQueries({ queryKey: clavesRoles.lista });
      const estado: EstadoConAviso = { aviso: 'Usuario creado' };
      navegar('/usuarios', { state: estado });
    },
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!rol) {
      return;
    }
    const correoLimpio = correo.trim();
    mutacion.mutate({
      nombre,
      telefono,
      contrasena,
      rolId: rol.id,
      correo: correoLimpio || undefined,
      direccion: rol.clase === 'cliente' ? direccion : undefined,
    });
  }

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Nuevo usuario</h1>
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
          id="telefono"
          etiqueta="Teléfono"
          type="tel"
          inputMode="numeric"
          required
          maxLength={15}
          autoComplete="off"
          ayuda="Solo dígitos. Con este número inicia sesión."
          value={telefono}
          onChange={function (evento) {
            asignarTelefono(evento.target.value);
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
          id="contrasena"
          etiqueta="Contraseña"
          type="password"
          autoComplete="new-password"
          required
          maxLength={72}
          ayuda="Entre 8 y 72 caracteres."
          value={contrasena}
          onChange={function (evento) {
            asignarContrasena(evento.target.value);
          }}
        />
        <SelectorRol
          valor={rol?.id ?? null}
          clases={CLASES_ASIGNABLES}
          ayuda="Define qué puede hacer. Administra los roles en Usuarios › Roles."
          alCambiar={asignarRol}
        />
        {rol?.clase === 'cliente' && (
          <CampoTexto
            id="direccion"
            etiqueta="Dirección"
            required
            maxLength={200}
            value={direccion}
            onChange={function (evento) {
              asignarDireccion(evento.target.value);
            }}
          />
        )}
        <ErroresApi error={mutacion.error} />
        <div className="flex gap-3">
          <button type="submit" disabled={mutacion.isPending} className={CLASES_BOTON_PRINCIPAL}>
            {mutacion.isPending ? 'Guardando…' : 'Crear usuario'}
          </button>
          <Link to="/usuarios" className={CLASES_BOTON_SECUNDARIO}>
            Cancelar
          </Link>
        </div>
      </form>
    </div>
  );
}
