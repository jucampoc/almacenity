import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import type { AceptacionesAcceso, TextoLegal } from '@almacenity/tipos';
import { completarEntradaGoogle, completarVinculoGoogle } from '../../api/google';
import { AvisoExito } from '../../componentes/AvisoExito';
import { MarcoPublico } from '../../componentes/cuentas/MarcoPublico';
import { PasoAceptaciones } from '../../componentes/cuentas/PasoAceptaciones';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { textosPendientesDe } from '../../sesion/aceptaciones';
import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';
import { borrarIntentoGoogle, leerIntentoGoogle } from '../../sesion/intentoGoogle';
import { esMaximoSesiones } from '../../sesion/maximoSesiones';
import { useSesion } from '../../sesion/useSesion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { AYUDA_MAXIMO_SESIONES } from '../acceso/AccesoCuentaEmpresa';

export function PaginaGoogle() {
  useTituloDocumento('Google');
  const { cargando, aplicarResultadoCentral } = useSesion();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const empresaDelRetorno = new URLSearchParams(ubicacion.search).get('empresa');
  const [intento] = useState(leerIntentoGoogle);
  const empezado = useRef(false);
  const [enviando, asignarEnviando] = useState(intento !== null);
  const [error, asignarError] = useState<unknown>(null);
  const [mensaje, asignarMensaje] = useState<string | null>(null);
  const [textos, asignarTextos] = useState<TextoLegal[] | null>(null);

  const completar = useCallback(
    async function (aceptaciones?: AceptacionesAcceso) {
      if (!intento) {
        return;
      }
      asignarError(null);
      asignarEnviando(true);
      try {
        if (intento.proposito === 'vinculo') {
          const respuesta = await completarVinculoGoogle(intento.intento);
          borrarIntentoGoogle();
          asignarMensaje(respuesta.mensaje);
          asignarEnviando(false);
          return;
        }
        const resultado = await aplicarResultadoCentral(
          await completarEntradaGoogle({
            intento: intento.intento,
            codigoEmpresa: empresaDelRetorno || intento.codigoEmpresa,
            ...(aceptaciones && { aceptaciones }),
          }),
        );
        borrarIntentoGoogle();
        if (resultado === 'mfa') {
          navegar(RUTA_INICIAR_SESION, { replace: true, state: { origen: intento.origen } });
          return;
        }
        navegar(intento.origen, { replace: true });
      } catch (motivo) {
        const pendientes = textosPendientesDe(motivo);
        asignarTextos(pendientes);
        asignarError(pendientes && !aceptaciones ? null : motivo);
        asignarEnviando(false);
        if (!pendientes) {
          borrarIntentoGoogle();
        }
      }
    },
    [intento, aplicarResultadoCentral, navegar],
  );

  useEffect(
    function () {
      if (cargando || empezado.current) {
        return;
      }
      empezado.current = true;
      void completar();
    },
    [cargando, completar],
  );

  let contenido;
  if (textos) {
    contenido = (
      <PasoAceptaciones
        key={JSON.stringify(textos)}
        textos={textos}
        enviando={enviando}
        error={error}
        alAceptar={function (aceptaciones) {
          void completar(aceptaciones);
        }}
      />
    );
  } else if (enviando) {
    contenido = (
      <p role="status" className="text-center text-cuerpo text-texto-suave">
        Comprobando con Google…
      </p>
    );
  } else {
    contenido = (
      <>
        {mensaje && <AvisoExito mensaje={mensaje} />}
        <ErroresApi error={error} />
        {esMaximoSesiones(error) && (
          <p className="text-cuerpo-pequeno text-texto-suave">{AYUDA_MAXIMO_SESIONES}</p>
        )}
        {!intento && (
          <p className="text-cuerpo text-texto">
            Para entrar con Google, empieza desde «Entrar» en esta misma pestaña.
          </p>
        )}
        {intento && (
          <Link
            to={intento.regreso}
            replace
            className={`${CLASES_BOTON_PRINCIPAL} flex items-center justify-center`}
          >
            {mensaje ? 'Continuar' : 'Volver'}
          </Link>
        )}
      </>
    );
  }

  return <MarcoPublico titulo="Google">{contenido}</MarcoPublico>;
}
