import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  AceptacionesAcceso,
  AccesoCompletado,
  PerfilUsuario,
  RespuestaInicioSesion,
  ResultadoEntradaCentral,
} from '@almacenity/tipos';
import { alEmpresaSuspendida, alSesionExpirada } from '../api/cliente';
import { iniciarSesion as solicitarInicioSesion, obtenerPerfil } from '../api/seguridad';
import { cerrarSesionActual, entrarCentral } from '../api/sesiones';
import { ContextoPush } from '../notificaciones/contextoPush';
import { useCoordinadorPush } from '../notificaciones/useCoordinadorPush';
import {
  borrarEmpresaPestana,
  borrarToken,
  guardarEmpresaPestana,
  guardarToken,
  haySesionGuardada,
  leerEmpresaPestana,
  leerToken,
  olvidarModoCentral,
} from './almacenamiento';
import {
  ContextoSesion,
  type IngresoMfaEnCurso,
  type ResultadoAcceso,
  type ValorSesion,
} from './contexto';
import { enSoloLectura } from './soloLectura';

interface PropiedadesProveedorSesion {
  children: ReactNode;
}

export function ProveedorSesion({ children }: PropiedadesProveedorSesion) {
  const clienteConsultas = useQueryClient();
  const { valor: valorPush, evaluar: evaluarPush, reiniciar: reiniciarPush } = useCoordinadorPush();
  const [usuario, asignarUsuario] = useState<PerfilUsuario | null>(null);
  const [cargando, asignarCargando] = useState(haySesionGuardada);
  const [sesionCentral, asignarSesionCentral] = useState(function () {
    return leerEmpresaPestana() !== null;
  });
  const [ingresoMfa, asignarIngresoMfa] = useState<IngresoMfaEnCurso | null>(null);

  const olvidarSesion = useCallback(
    function () {
      if (leerEmpresaPestana() !== null) {
        borrarEmpresaPestana();
      } else {
        reiniciarPush(leerToken());
        borrarToken();
      }
      asignarSesionCentral(false);
      asignarUsuario(null);
      clienteConsultas.clear();
    },
    [clienteConsultas, reiniciarPush],
  );

  const cerrarSesion = useCallback(
    function () {
      if (leerEmpresaPestana() !== null) {
        cerrarSesionActual().catch(function () {
          return undefined;
        });
      }
      olvidarSesion();
    },
    [olvidarSesion],
  );

  const cargarPerfilNuevo = useCallback(
    async function () {
      let perfil: PerfilUsuario;
      try {
        perfil = await obtenerPerfil();
      } catch (motivo) {
        olvidarSesion();
        throw motivo;
      }
      asignarUsuario(enSoloLectura(perfil));
      evaluarPush(perfil.id, true);
    },
    [olvidarSesion, evaluarPush],
  );

  const establecerSesion = useCallback(
    async function (respuesta: RespuestaInicioSesion) {
      olvidarModoCentral();
      asignarSesionCentral(false);
      guardarToken(respuesta.tokenAcceso);
      await cargarPerfilNuevo();
    },
    [cargarPerfilNuevo],
  );

  const completarAcceso = useCallback(
    async function (acceso: AccesoCompletado) {
      asignarIngresoMfa(null);
      if (acceso.metodo === 'central') {
        guardarEmpresaPestana(acceso.codigoEmpresa);
        asignarSesionCentral(true);
        await cargarPerfilNuevo();
        return;
      }
      await establecerSesion({ tokenAcceso: acceso.tokenAcceso, usuario: acceso.usuario });
    },
    [cargarPerfilNuevo, establecerSesion],
  );

  const descartarIngresoMfa = useCallback(function () {
    asignarIngresoMfa(null);
  }, []);

  const aplicarResultadoCentral = useCallback(
    async function (respuesta: ResultadoEntradaCentral): Promise<ResultadoAcceso> {
      if ('mfa' in respuesta) {
        asignarIngresoMfa({ ingreso: respuesta.mfa, metodo: 'central' });
        return 'mfa';
      }
      asignarIngresoMfa(null);
      guardarEmpresaPestana(respuesta.codigoEmpresa);
      asignarSesionCentral(true);
      await cargarPerfilNuevo();
      return 'completo';
    },
    [cargarPerfilNuevo],
  );

  const iniciarSesionCentral = useCallback(
    async function (
      codigoEmpresa: string,
      correo: string,
      contrasena: string,
      aceptaciones?: AceptacionesAcceso,
    ): Promise<ResultadoAcceso> {
      return aplicarResultadoCentral(
        await entrarCentral({
          codigoEmpresa,
          correo,
          contrasena,
          ...(aceptaciones ? { aceptaciones } : {}),
        }),
      );
    },
    [aplicarResultadoCentral],
  );

  const iniciarSesion = useCallback(
    async function (telefono: string, contrasena: string): Promise<ResultadoAcceso> {
      const respuesta = await solicitarInicioSesion({ telefono, contrasena });
      if ('mfa' in respuesta) {
        asignarIngresoMfa({ ingreso: respuesta.mfa, metodo: 'heredado' });
        return 'mfa';
      }
      asignarIngresoMfa(null);
      await establecerSesion(respuesta);
      return 'completo';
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
          olvidarSesion();
        });
      });
    },
    [refrescarSesion, olvidarSesion],
  );

  useEffect(
    function () {
      return alSesionExpirada(olvidarSesion);
    },
    [olvidarSesion],
  );

  useEffect(
    function () {
      if (!haySesionGuardada()) {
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
            if (leerEmpresaPestana() !== null) {
              borrarEmpresaPestana();
              asignarSesionCentral(false);
            } else {
              borrarToken();
            }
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
        iniciarSesionCentral,
        aplicarResultadoCentral,
        ingresoMfa,
        completarAcceso,
        descartarIngresoMfa,
        sesionCentral,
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
      iniciarSesionCentral,
      aplicarResultadoCentral,
      ingresoMfa,
      completarAcceso,
      descartarIngresoMfa,
      sesionCentral,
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
