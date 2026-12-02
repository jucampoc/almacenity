import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { PerfilUsuario, RespuestaInicioSesion } from '@almacenity/tipos';
import { alEmpresaSuspendida, alSesionExpirada } from '../api/cliente';
import { iniciarSesion as solicitarInicioSesion, obtenerPerfil } from '../api/seguridad';
import { ContextoPush } from '../notificaciones/contextoPush';
import { useCoordinadorPush } from '../notificaciones/useCoordinadorPush';
import { borrarToken, guardarToken, leerToken } from './almacenamiento';
import { ContextoSesion, type ValorSesion } from './contexto';
import { enSoloLectura } from './soloLectura';

interface PropiedadesProveedorSesion {
  children: ReactNode;
}

export function ProveedorSesion({ children }: PropiedadesProveedorSesion) {
  const clienteConsultas = useQueryClient();
  const { valor: valorPush, evaluar: evaluarPush, reiniciar: reiniciarPush } = useCoordinadorPush();
  const [usuario, asignarUsuario] = useState<PerfilUsuario | null>(null);
  const [cargando, asignarCargando] = useState(function () {
    return leerToken() !== null;
  });

  const cerrarSesion = useCallback(
    function () {
      reiniciarPush(leerToken());
      borrarToken();
      asignarUsuario(null);
      clienteConsultas.clear();
    },
    [clienteConsultas, reiniciarPush],
  );

  const establecerSesion = useCallback(
    async function (respuesta: RespuestaInicioSesion) {
      guardarToken(respuesta.tokenAcceso);
      let perfil: PerfilUsuario;
      try {
        perfil = await obtenerPerfil();
      } catch (motivo) {
        cerrarSesion();
        throw motivo;
      }
      asignarUsuario(enSoloLectura(perfil));
      evaluarPush(perfil.id, true);
    },
    [cerrarSesion, evaluarPush],
  );

  const iniciarSesion = useCallback(
    async function (telefono: string, contrasena: string) {
      await establecerSesion(await solicitarInicioSesion({ telefono, contrasena }));
    },
    [establecerSesion],
  );

  const actualizarUsuario = useCallback(function (perfil: PerfilUsuario) {
    asignarUsuario(
      enSoloLectura({
        id: perfil.id,
        nombre: perfil.nombre,
        clase: perfil.clase,
        rolAsignado: perfil.rolAsignado,
        permisos: perfil.permisos,
        empresaSuspendida: perfil.empresaSuspendida,
      }),
    );
  }, []);

  const refrescarSesion = useCallback(async function () {
    asignarUsuario(enSoloLectura(await obtenerPerfil()));
  }, []);

  useEffect(
    function () {
      return alEmpresaSuspendida(function () {
        refrescarSesion().catch(function () {
          cerrarSesion();
        });
      });
    },
    [refrescarSesion, cerrarSesion],
  );

  useEffect(
    function () {
      return alSesionExpirada(cerrarSesion);
    },
    [cerrarSesion],
  );

  useEffect(
    function () {
      if (!leerToken()) {
        return;
      }
      let vigente = true;
      obtenerPerfil()
        .then(function (perfil) {
          if (vigente) {
            asignarUsuario(enSoloLectura(perfil));
            evaluarPush(perfil.id, false);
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
    },
    [evaluarPush],
  );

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

  return (
    <ContextoSesion value={valor}>
      <ContextoPush value={valorPush}>{children}</ContextoPush>
    </ContextoSesion>
  );
}
