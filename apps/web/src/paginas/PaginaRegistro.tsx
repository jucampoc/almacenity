import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { MENSAJE_TELEFONO_CON_CUENTA } from '@almacenity/tipos';
import { ErrorApi } from '../api/cliente';
import { registrarCliente } from '../api/seguridad';
import { useCompraCentral } from '../carrito/useCompraCentral';
import { useComprasDisponibles } from '../carrito/useComprasDisponibles';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { AvisoCompraNoDisponible } from '../componentes/catalogo/AvisoCompraNoDisponible';
import { AvisoComprasSuspendidas } from '../componentes/catalogo/AvisoComprasSuspendidas';
import { CampoTexto } from '../componentes/formulario/CampoTexto';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../componentes/formulario/estilos';
import type { EstadoInicioSesion } from '../rutas/navegacion';
import { useSesion } from '../sesion/useSesion';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

const ORIGEN_POR_DEFECTO = '/catalogo';
const MENSAJE_CONFIRMACION = 'Las contraseñas no coinciden';

function telefonoYaRegistrado(error: unknown): boolean {
  return (
    error instanceof ErrorApi &&
    error.estado === 409 &&
    error.mensajes.includes(MENSAJE_TELEFONO_CON_CUENTA)
  );
}

export function PaginaRegistro() {
  useTituloDocumento('Crear cuenta');
  const { usuario, cargando, establecerSesion } = useSesion();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const [nombre, asignarNombre] = useState('');
  const [telefono, asignarTelefono] = useState('');
  const [direccion, asignarDireccion] = useState('');
  const [correo, asignarCorreo] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [confirmacion, asignarConfirmacion] = useState('');
  const [errorConfirmacion, asignarErrorConfirmacion] = useState<string | undefined>();
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const comprasDisponibles = useComprasDisponibles();
  const compraCentral = useCompraCentral();

  const origen = (ubicacion.state as EstadoInicioSesion | null)?.origen ?? ORIGEN_POR_DEFECTO;

  if (cargando || compraCentral === 'cargando') {
    return <IndicadorCarga />;
  }
  if (usuario && !enviando) {
    return <Navigate to="/" replace />;
  }
  if (!comprasDisponibles || compraCentral !== 'no_configurada') {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
        <div className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-borde bg-superficie p-6">
          <img
            src="/logo-completo.webp"
            alt="Almacenity"
            width={120}
            height={96}
            className="mx-auto"
          />
          <h1 className="text-center text-titulo text-texto">Crear cuenta</h1>
          {!comprasDisponibles && <AvisoComprasSuspendidas />}
          {comprasDisponibles && compraCentral === 'no_disponible' && <AvisoCompraNoDisponible />}
          {comprasDisponibles && compraCentral === 'disponible' && (
            <p className="text-cuerpo text-texto">
              Tu cuenta se crea al comprar: agrega productos al carrito y elige «Continuar compra».
            </p>
          )}
          <Link
            to={
              comprasDisponibles && compraCentral === 'disponible'
                ? '/catalogo/carrito'
                : '/catalogo'
            }
            className={`${CLASES_BOTON_PRINCIPAL} text-center`}
          >
            {comprasDisponibles && compraCentral === 'disponible'
              ? 'Ir al carrito'
              : 'Ver el catálogo'}
          </Link>
        </div>
      </main>
    );
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    if (contrasena !== confirmacion) {
      asignarErrorConfirmacion(MENSAJE_CONFIRMACION);
      return;
    }
    asignarErrorConfirmacion(undefined);
    asignarEnviando(true);
    try {
      const respuesta = await registrarCliente({
        nombre: nombre.trim(),
        telefono: telefono.trim(),
        direccion: direccion.trim(),
        contrasena,
        ...(correo.trim() ? { correo: correo.trim() } : {}),
      });
      await establecerSesion(respuesta);
      navegar(origen, { replace: true });
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
    }
  }

  const estadoInicioSesion: EstadoInicioSesion = { origen, telefono: telefono.trim() };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
      <div className="w-full max-w-sm rounded-lg bg-superficie p-6 border border-borde">
        <img
          src="/logo-completo.webp"
          alt="Almacenity"
          width={120}
          height={96}
          className="mx-auto mb-2"
        />
        <h1 className="mb-6 text-center text-titulo text-texto">Crear cuenta</h1>
        <form
          className="flex flex-col gap-4"
          onSubmit={function (evento) {
            void enviar(evento);
          }}
        >
          <CampoTexto
            id="nombre"
            etiqueta="Nombre"
            name="nombre"
            autoComplete="name"
            required
            value={nombre}
            onChange={function (evento) {
              asignarNombre(evento.target.value);
            }}
          />
          <CampoTexto
            id="telefono"
            etiqueta="Teléfono"
            name="telefono"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            required
            value={telefono}
            onChange={function (evento) {
              asignarTelefono(evento.target.value);
            }}
          />
          <CampoTexto
            id="direccion"
            etiqueta="Dirección"
            name="direccion"
            autoComplete="street-address"
            required
            value={direccion}
            onChange={function (evento) {
              asignarDireccion(evento.target.value);
            }}
          />
          <CampoTexto
            id="correo"
            etiqueta="Correo (opcional)"
            name="correo"
            type="email"
            autoComplete="email"
            ayuda="Entras con tu teléfono. El correo no queda asociado a tu cuenta."
            value={correo}
            onChange={function (evento) {
              asignarCorreo(evento.target.value);
            }}
          />
          <CampoTexto
            id="contrasena"
            etiqueta="Contraseña"
            name="contrasena"
            type="password"
            autoComplete="new-password"
            ayuda="Entre 8 y 72 caracteres"
            required
            value={contrasena}
            onChange={function (evento) {
              asignarContrasena(evento.target.value);
            }}
          />
          <CampoTexto
            id="confirmacion"
            etiqueta="Confirma la contraseña"
            name="confirmacion"
            type="password"
            autoComplete="new-password"
            required
            error={errorConfirmacion}
            value={confirmacion}
            onChange={function (evento) {
              asignarConfirmacion(evento.target.value);
              asignarErrorConfirmacion(undefined);
            }}
          />
          <ErroresApi error={error} />
          {telefonoYaRegistrado(error) && (
            <Link
              to="/iniciar-sesion"
              state={estadoInicioSesion}
              className="text-center text-cuerpo-pequeno font-medium text-texto underline"
            >
              Iniciar sesión
            </Link>
          )}
          <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
            {enviando ? 'Creando cuenta…' : 'Crear cuenta'}
          </button>
        </form>
        <p className="mt-6 text-center text-cuerpo-pequeno text-texto-suave">
          ¿Ya tienes cuenta?{' '}
          <Link
            to="/iniciar-sesion"
            state={{ origen }}
            className="font-semibold text-texto-primario underline"
          >
            Inicia sesión
          </Link>
        </p>
        <Link
          to="/catalogo"
          className="mt-3 block text-center text-cuerpo font-semibold text-texto-primario underline"
        >
          Ver el catálogo
        </Link>
      </div>
    </main>
  );
}
