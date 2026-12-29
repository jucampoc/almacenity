import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  AceptacionesAcceso,
  AccesoCompletado,
  PerfilUsuario,
  ResultadoEntradaCentral,
} from '@almacenity/tipos';
import { alEmpresaSuspendida, alSesionExpirada } from '../api/cliente';
import { obtenerPerfil } from '../api/seguridad';
import { cerrarSesionActual, entrarCentral } from '../api/sesiones';
import { ContextoPush } from '../notificaciones/contextoPush';
import { useCoordinadorPush } from '../notificaciones/useCoordinadorPush';
import {
  borrarEmpresaPestana,
  guardarEmpresaPestana,
  haySesionGuardada,
  leerEmpresaPestana,
  recordarTiendaDeCliente,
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
  const [ingresoMfa, asignarIngresoMfa] = useState<IngresoMfaEnCurso | null>(null);

  const olvidarSesion = useCallback(
    function (): Promise<void> {
      const retiro = reiniciarPush(leerEmpresaPestana());
      borrarEmpresaPestana();
      asignarUsuario(null);
      clienteConsultas.clear();
      return retiro;
    },
    [clienteConsultas, reiniciarPush],
  );

  const cerrarSesion = useCallback(
    function () {
      const codigoEmpresa = leerEmpresaPestana();
      const retiro = olvidarSesion();
      if (codigoEmpresa !== null) {
        void retiro
          .then(function () {
            return cerrarSesionActual(codigoEmpresa);
          })
          .catch(function () {
            return undefined;
          });
      }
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
      recordarTiendaDeCliente(perfil.clase);
      asignarUsuario(enSoloLectura(perfil));
      evaluarPush(perfil.id, true);
    },
    [olvidarSesion, evaluarPush],
  );

  const completarAcceso = useCallback(
    async function (acceso: AccesoCompletado) {
      guardarEmpresaPestana(acceso.codigoEmpresa);
      try {
        await cargarPerfilNuevo();
      } finally {
        asignarIngresoMfa(null);
      }
    },
    [cargarPerfilNuevo],
  );

  const descartarIngresoMfa = useCallback(function () {
    asignarIngresoMfa(null);
  }, []);

  const aplicarResultadoCentral = useCallback(
    async function (respuesta: ResultadoEntradaCentral): Promise<ResultadoAcceso> {
      if ('mfa' in respuesta) {
        asignarIngresoMfa({ ingreso: respuesta.mfa });
        return 'mfa';
      }
      asignarIngresoMfa(null);
      guardarEmpresaPestana(respuesta.codigoEmpresa);
      await cargarPerfilNuevo();
      return 'completo';
    },
    [cargarPerfilNuevo],
  );

  const iniciarSesionCentral = useCallback(
    async function (
      codigoEmpresa: string,
      identificador: string,
      contrasena: string,
      aceptaciones?: AceptacionesAcceso,
    ): Promise<ResultadoAcceso> {
      return aplicarResultadoCentral(
        await entrarCentral({
          codigoEmpresa,
          identificador,
          contrasena,
          ...(aceptaciones ? { aceptaciones } : {}),
        }),
      );
    },
    [aplicarResultadoCentral],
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
          void olvidarSesion();
        });
      });
    },
    [refrescarSesion, olvidarSesion],
  );

  useEffect(
    function () {
      return alSesionExpirada(function () {
        void olvidarSesion();
      });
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
            recordarTiendaDeCliente(perfil.clase);
            asignarUsuario(enSoloLectura(perfil));
            evaluarPush(perfil.id, false);
          }
        })
        .catch(function () {
          if (vigente) {
            borrarEmpresaPestana();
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
        iniciarSesionCentral,
        aplicarResultadoCentral,
        ingresoMfa,
        completarAcceso,
        descartarIngresoMfa,
        cerrarSesion,
        refrescarSesion,
        actualizarUsuario,
      };
    },
    [
      usuario,
      cargando,
      iniciarSesionCentral,
      aplicarResultadoCentral,
      ingresoMfa,
      completarAcceso,
      descartarIngresoMfa,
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
