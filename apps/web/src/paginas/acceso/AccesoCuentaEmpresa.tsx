import { BotonTemaEsquina } from '../../componentes/BotonTema';
import { Heading } from '@astryxdesign/core/Heading';
import { useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import type { AceptacionesAcceso, TextoLegal } from '@almacenity/tipos';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { Boton } from '../../componentes/formulario/Boton';
import { AvisoExito } from '../../componentes/AvisoExito';
import { IndicadorCarga } from '../../componentes/IndicadorCarga';
import { EntrarConGoogle } from '../../componentes/cuentas/EntrarConGoogle';
import { PasoAceptaciones } from '../../componentes/cuentas/PasoAceptaciones';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  RUTA_INICIO,
  RUTA_OLVIDE_CONTRASENA,
  type EstadoInicioSesion,
} from '../../rutas/navegacion';
import { textosPendientesDe } from '../../sesion/aceptaciones';
import {
  leerEmpresaPestana,
  leerTiendaCliente,
  olvidarTiendaCliente,
} from '../../sesion/almacenamiento';
import { esMaximoSesiones } from '../../sesion/maximoSesiones';
import { useSesion } from '../../sesion/useSesion';
import { EnlaceVolverInicio, LogoPortada } from './EnlacesPortada';
import { PasoVerificacionMfa } from './PasoVerificacionMfa';
import { iniciarSesionOperador } from '../../api/soporte';
import { AccesoPlataforma } from '../plataforma/AccesoPlataforma';

export const AYUDA_MAXIMO_SESIONES =
  'Para cerrar una sesión, abre «Mis sesiones» en un dispositivo donde sigas conectado y elige «Cerrar» en la que ya no uses, o «Cerrar las demás».';

function esCorreoDeOperador(valor: string): boolean {
  return /^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(valor.trim());
}

function nombraEmpresa(valor: string): boolean {
  return valor.includes('@') && !esCorreoDeOperador(valor);
}

function empresaEscrita(valor: string): string {
  const limpio = valor.trim().toLowerCase();
  return nombraEmpresa(limpio) ? limpio.slice(limpio.lastIndexOf('@') + 1) : '';
}

export function AccesoCuentaEmpresa() {
  const { usuario, cargando, iniciarSesionCentral, ingresoMfa } = useSesion();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const [parametros, asignarParametros] = useSearchParams();
  const estado = ubicacion.state as EstadoInicioSesion | null;
  const origen = estado?.origen ?? RUTA_INICIO;
  const origenDePlataforma = origen === '/plataforma' || origen.startsWith('/plataforma/');
  const empresaPedida = (parametros.get('empresa') ?? '').trim().toLowerCase();
  const [tiendaRecordada, asignarTiendaRecordada] = useState(leerTiendaCliente);
  const tienda = empresaPedida || tiendaRecordada;
  const googleVariasEmpresas = parametros.get('google') === 'empresa';
  const googleRechazado = parametros.get('google') === 'rechazado';
  const [identificador, asignarIdentificador] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const [textos, asignarTextos] = useState<TextoLegal[] | null>(null);
  const [accesoOperador, asignarAccesoOperador] = useState(parametros.get('operador') === 'google');

  if (cargando) {
    return <IndicadorCarga />;
  }
  if (accesoOperador || parametros.get('operador') === 'google' || origenDePlataforma) {
    return <AccesoPlataforma destinoFijo={origenDePlataforma ? origen : '/plataforma'} />;
  }
  const sesionDeOtraEmpresa = empresaPedida !== '' && leerEmpresaPestana() !== empresaPedida;
  if (usuario && !enviando && !sesionDeOtraEmpresa) {
    return <Navigate to={origen} replace />;
  }
  if (ingresoMfa) {
    return <PasoVerificacionMfa origen={origen} />;
  }

  async function entrar(aceptaciones?: AceptacionesAcceso) {
    asignarError(null);
    asignarEnviando(true);
    try {
      const identificadorNormalizado = identificador.trim();
      if (tienda === '' && esCorreoDeOperador(identificadorNormalizado)) {
        await iniciarSesionOperador(identificadorNormalizado, contrasena);
        asignarAccesoOperador(true);
        return;
      }
      const resultado = await iniciarSesionCentral(
        nombraEmpresa(identificadorNormalizado) ? '' : tienda,
        identificador,
        contrasena,
        aceptaciones,
      );
      if (resultado === 'mfa') {
        asignarEnviando(false);
        return;
      }
      navegar(origen, { replace: true });
    } catch (motivo) {
      const pendientes = textosPendientesDe(motivo);
      asignarTextos(pendientes);
      if (pendientes) {
        asignarError(aceptaciones ? motivo : null);
        asignarEnviando(false);
        return;
      }
      asignarError(motivo);
      asignarContrasena('');
      asignarEnviando(false);
    }
  }

  function usarOtraCuenta() {
    olvidarTiendaCliente();
    asignarTiendaRecordada('');
    asignarError(null);
    asignarParametros({}, { replace: true, state: estado });
  }

  function volver() {
    asignarTextos(null);
    asignarError(null);
    asignarContrasena('');
  }

  if (textos) {
    return (
      <main className="relative flex min-h-dvh items-center justify-center bg-fondo px-4 py-16">
        <BotonTemaEsquina />
        <div className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-borde bg-superficie p-6">
          <LogoPortada />
          <Heading level={1}>Términos y tratamiento de datos</Heading>
          <PasoAceptaciones
            key={JSON.stringify(textos)}
            textos={textos}
            enviando={enviando}
            error={error}
            alAceptar={function (aceptaciones) {
              void entrar(aceptaciones);
            }}
            alCancelar={volver}
          />
          <EnlaceVolverInicio />
        </div>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-fondo px-4 py-16">
      <BotonTemaEsquina />
      <div className="w-full max-w-sm rounded-lg border border-borde bg-superficie p-6">
        <Heading level={1} className="mb-6 flex justify-center">
          <LogoPortada />
        </Heading>
        {estado?.aviso && (
          <div className="mb-4">
            <AvisoExito mensaje={estado.aviso} />
          </div>
        )}
        {googleVariasEmpresas && (
          <p role="status" className="mb-4 text-cuerpo-pequeno text-texto-suave">
            Esta cuenta de Google está vinculada a varias empresas. Escribe @ y el nombre de la
            empresa, por ejemplo @supertoys, y vuelve a pulsar «Continuar con Google».
          </p>
        )}
        {googleRechazado && (
          <p role="alert" className="mb-4 text-cuerpo-pequeno text-error-texto">
            No se pudo iniciar sesión con esa cuenta de Google.
          </p>
        )}
        {tienda !== '' && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <p className="text-cuerpo text-texto">
              Tienda: <span className="font-semibold break-all">{tienda}</span>
            </p>
            <Boton variante="texto" onClick={usarOtraCuenta}>
              Usar otra cuenta
            </Boton>
          </div>
        )}
        <form
          className="flex flex-col gap-4"
          onSubmit={function (evento) {
            evento.preventDefault();
            void entrar();
          }}
        >
          <CampoTexto
            id="identificador"
            etiqueta={tienda === '' ? 'Usuario de empresa o correo de operador' : 'Correo'}
            name="identificador"
            autoComplete="username"
            placeholder={tienda === '' ? 'usuario@empresa' : undefined}
            ayuda={
              tienda === ''
                ? 'Usa usuario@empresa para una cuenta de empresa, o el correo del operador de plataforma.'
                : 'El correo de tu cuenta en esta tienda. Si trabajas en ella, también puedes usar usuario@empresa.'
            }
            required
            maxLength={254}
            value={identificador}
            onChange={function (evento) {
              asignarIdentificador(evento.target.value);
            }}
          />
          <CampoTexto
            id="contrasena"
            etiqueta="Contraseña"
            name="contrasena"
            type="password"
            autoComplete="current-password"
            required
            maxLength={200}
            value={contrasena}
            onChange={function (evento) {
              asignarContrasena(evento.target.value);
            }}
          />
          <ErroresApi error={error} />
          {esMaximoSesiones(error) && (
            <p className="text-cuerpo-pequeno text-texto-suave">{AYUDA_MAXIMO_SESIONES}</p>
          )}
          <Boton type="submit" disabled={enviando} variante="principal">
            {enviando ? 'Ingresando…' : 'Ingresar'}
          </Boton>
        </form>
        {(tienda !== '' || !esCorreoDeOperador(identificador)) && (
          <div className="mt-4">
            <EntrarConGoogle
              origen={origen}
              deshabilitado={enviando}
              codigoEmpresa={
                googleVariasEmpresas ? empresaEscrita(identificador) || tienda : undefined
              }
            />
          </div>
        )}
        <EnlaceTexto
          to={
            tienda === ''
              ? RUTA_OLVIDE_CONTRASENA
              : `${RUTA_OLVIDE_CONTRASENA}?empresa=${encodeURIComponent(tienda)}`
          }
          subrayado
          className="mt-4 flex min-h-control justify-center text-cuerpo font-semibold"
        >
          Olvidé mi contraseña
        </EnlaceTexto>
        <EnlaceVolverInicio />
      </div>
    </main>
  );
}
