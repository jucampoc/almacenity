import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { PerfilUsuario, RespuestaInicioSesion } from '@almacenity/tipos';
import { alSesionExpirada } from '../api/cliente';
import { iniciarSesion as solicitarInicioSesion, obtenerPerfil } from '../api/seguridad';
import { retirarPushDelDispositivo } from '../notificaciones/push';
import { borrarToken, guardarToken, leerToken } from './almacenamiento';
import { ContextoSesion, type ValorSesion } from './contexto';

interface PropiedadesProveedorSesion {
  children: ReactNode;
}

export function ProveedorSesion({ children }: PropiedadesProveedorSesion) {
  const clienteConsultas = useQueryClient();
  const [usuario, asignarUsuario] = useState<PerfilUsuario | null>(null);
  const [cargando, asignarCargando] = useState(function () {
    return leerToken() !== null;
  });

  const cerrarSesion = useCallback(
    function () {
      void retirarPushDelDispositivo(leerToken());
      borrarToken();
      asignarUsuario(null);
      clienteConsultas.clear();
    },
    [clienteConsultas],
  );

  const establecerSesion = useCallback(
    async function (respuesta: RespuestaInicioSesion) {
      guardarToken(respuesta.tokenAcceso);
      try {
        asignarUsuario(await obtenerPerfil());
      } catch (motivo) {
        cerrarSesion();
        throw motivo;
      }
    },
    [cerrarSesion],
  );

  const iniciarSesion = useCallback(
    async function (telefono: string, contrasena: string) {
      await establecerSesion(await solicitarInicioSesion({ telefono, contrasena }));
    },
    [establecerSesion],
  );

  const actualizarUsuario = useCallback(function (perfil: PerfilUsuario) {
    asignarUsuario({
      id: perfil.id,
      nombre: perfil.nombre,
      rol: perfil.rol,
      permisos: perfil.permisos,
    });
  }, []);

  const refrescarSesion = useCallback(async function () {
    asignarUsuario(await obtenerPerfil());
  }, []);

  useEffect(
    function () {
      return alSesionExpirada(cerrarSesion);
    },
    [cerrarSesion],
  );

  useEffect(function () {
    if (!leerToken()) {
      return;
    }
    let vigente = true;
    obtenerPerfil()
      .then(function (perfil) {
        if (vigente) {
          asignarUsuario(perfil);
        }
      })
      .catch(function () {
        if (vigente) {
          borrarToken();
          asignarUsuario(null);
        }
      })
      .finally(function () {
        if (vigente) {
          asignarCargando(false);
        }
      });
    return function () {
      vigente = false;
    };
  }, []);

  const valor = useMemo<ValorSesion>(
    function () {
      return {
        usuario,
        cargando,
        iniciarSesion,
        establecerSesion,
        cerrarSesion,
        refrescarSesion,
        actualizarUsuario,
      };
    },
    [
      usuario,
      cargando,
      iniciarSesion,
      establecerSesion,
      cerrarSesion,
      refrescarSesion,
      actualizarUsuario,
    ],
  );

  return <ContextoSesion value={valor}>{children}</ContextoSesion>;
}
