import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Rol, SolicitudCrearUsuario } from '@almacenity/tipos';
import { clavesUsuarios, crearUsuario } from '../../api/usuarios';
import { CampoSelector } from '../../componentes/formulario/CampoSelector';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { ETIQUETAS_ROL } from '../../sesion/etiquetasRol';
import { rolesAsignables } from '../../sesion/rolesAsignables';
import { useSesion } from '../../sesion/useSesion';
import type { EstadoConAviso } from '../../utilidades/navegacion';

export function PaginaNuevoUsuario() {
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
  const sesion = useSesion();
  const [nombre, asignarNombre] = useState('');
  const [telefono, asignarTelefono] = useState('');
  const [correo, asignarCorreo] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [rol, asignarRol] = useState<Rol | ''>('');
  const [direccion, asignarDireccion] = useState('');

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudCrearUsuario) {
      return crearUsuario(solicitud);
    },
    onSuccess: async function () {
      await clienteConsultas.invalidateQueries({ queryKey: clavesUsuarios.todas });
      const estado: EstadoConAviso = { aviso: 'Usuario creado' };
      navegar('/usuarios', { state: estado });
    },
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const correoLimpio = correo.trim();
    mutacion.mutate({
      nombre,
      telefono,
      contrasena,
      rol: rol as Rol,
      correo: correoLimpio || undefined,
      direccion: rol === 'cliente' ? direccion : undefined,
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
        <CampoSelector
          id="rol"
          etiqueta="Rol"
          required
          value={rol}
          onChange={function (evento) {
            asignarRol(evento.target.value as Rol | '');
          }}
        >
          <option value="">Selecciona un rol</option>
          {rolesAsignables(sesion.usuario?.rol).map(function (opcion) {
            return (
              <option key={opcion} value={opcion}>
                {ETIQUETAS_ROL[opcion]}
              </option>
            );
          })}
        </CampoSelector>
        {rol === 'cliente' && (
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
