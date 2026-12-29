import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import {
  CODIGO_ACEPTACIONES_PENDIENTES,
  type PedidoCliente,
  type PerfilCompra,
  type VarianteCarrito,
} from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { consultarDisponibilidadGoogle, iniciarRegistroGoogle } from '../../api/google';
import {
  confirmarReclamo,
  consumirTraspasoCompra,
  emitirResultadoCompra,
  guardarPerfilCompra,
  obtenerPerfilCompra,
  pedirCodigoReclamo,
  reclamarPerfil,
  registrarCuentaCliente,
  variantesCompra,
} from '../../api/compra';
import { crearPedidoCliente } from '../../api/ventas';
import { guardarCompraEnCurso, leerCompraEnCurso } from '../../compra/almacenamiento';
import { crearSesion } from '../../pruebas/sesion';
import { guardarEmpresaPestana } from '../../sesion/almacenamiento';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';
import { PaginaIniciarSesion } from '../PaginaIniciarSesion';
import { PaginaComprar } from './PaginaComprar';

vi.mock('../../api/compra');
vi.mock('../../api/google');
vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, crearPedidoCliente: vi.fn() };
});

const consumir = vi.mocked(consumirTraspasoCompra);
const variantes = vi.mocked(variantesCompra);
const perfilActual = vi.mocked(obtenerPerfilCompra);
const guardarPerfil = vi.mocked(guardarPerfilCompra);
const reclamar = vi.mocked(reclamarPerfil);
const pedirCodigo = vi.mocked(pedirCodigoReclamo);
const confirmarCodigo = vi.mocked(confirmarReclamo);
const registrar = vi.mocked(registrarCuentaCliente);
const crearPedido = vi.mocked(crearPedidoCliente);
const emitirResultado = vi.mocked(emitirResultadoCompra);

const TOKEN = 't'.repeat(43);
const USUARIO = 'ana@bodega';
const CONTRASENA = 'clave-segura-1';
const COMPRA = { codigoEmpresa: 'bodega', lineas: [{ varianteId: 7, cantidad: 3 }] };
const RUTA = '/comprar?empresa=bodega';
const VARIANTE: VarianteCarrito = {
  varianteId: 7,
  productoId: 1,
  codigo: 'P-001',
  nombre: 'Escoba',
  variante: null,
  codigoVariante: null,
  precio: 10000,
  precioNormal: 10000,
  descuentoPorcentaje: null,
  disponible: 10,
  fotoMiniatura: null,
};
const PERFIL: PerfilCompra = {
  nombre: 'Ana Compra',
  direccion: 'Calle 8 # 1-2',
  telefono: null,
  correoContacto: null,
  correoContactoVerificado: false,
  activo: true,
};
const PEDIDO = { numero: 45, total: 30000 } as PedidoCliente;

function sesionCliente(): ValorSesion {
  guardarEmpresaPestana('bodega');
  return crearSesion({
    usuario: { id: 5, nombre: 'Ana', rolPredeterminado: 'cliente' },
  });
}

function renderizar(entrada: string, sesion: ValorSesion = crearSesion()) {
  const enrutador = createMemoryRouter(
    [
      { path: '/comprar', Component: PaginaComprar },
      { path: '/iniciar-sesion', Component: PaginaIniciarSesion },
    ],
    { initialEntries: [entrada] },
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return enrutador;
}

async function abrirAcceso(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(await screen.findByRole('button', { name: 'Ya tengo cuenta' }));
}

async function escribirCredenciales(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(
    await screen.findByLabelText('Usuario de empresa o correo de operador'),
    USUARIO,
  );
  await usuario.type(screen.getByLabelText('Contraseña'), CONTRASENA);
  await usuario.click(screen.getByRole('button', { name: 'Ingresar' }));
}

describe('compra en el dominio central', function () {
  beforeEach(function () {
    vi.resetAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    vi.mocked(consultarDisponibilidadGoogle).mockResolvedValue({ disponible: false });
    variantes.mockResolvedValue([VARIANTE]);
    perfilActual.mockResolvedValue({ perfil: PERFIL, promociones: null });
  });

  describe('traspaso', function () {
    it('lo consume una vez y conserva solo las líneas en la pestaña, nunca el token', async function () {
      consumir.mockResolvedValue({ ...COMPRA, codigoMayorista: null });
      renderizar(`${RUTA}#${TOKEN}`);

      expect(await screen.findByText('Tu pedido')).toBeInTheDocument();
      expect(consumir).toHaveBeenCalledExactlyOnceWith('bodega', TOKEN);
      expect(leerCompraEnCurso('bodega')).toEqual(COMPRA);
      expect(JSON.stringify({ ...sessionStorage })).not.toContain(TOKEN);
      expect(localStorage).toHaveLength(0);
    });

    it('vencido o usado explica cómo volver a empezar', async function () {
      consumir.mockRejectedValue(new ErrorApi(400, ['El enlace de compra venció o ya se usó.']));
      renderizar(`${RUTA}#${TOKEN}`);

      expect(await screen.findByText('El enlace de compra venció o ya se usó.')).toBeVisible();
      expect(screen.getByText(/elige «Continuar compra» de nuevo/)).toBeVisible();
    });

    it('al recargar sin token no usa la compra guardada de otra empresa', async function () {
      guardarCompraEnCurso({ ...COMPRA, codigoEmpresa: 'otra' });
      renderizar(RUTA);

      expect(await screen.findByText('El enlace de compra no es válido')).toBeVisible();
      expect(consumir).not.toHaveBeenCalled();
    });
  });

  describe('acceso', function () {
    beforeEach(function () {
      guardarCompraEnCurso(COMPRA);
    });

    it('«Ya tengo cuenta» lleva al acceso único y, al entrar, vuelve a la compra', async function () {
      const usuario = userEvent.setup();
      const sesion = crearSesion();
      vi.mocked(sesion.iniciarSesionCentral).mockResolvedValue('completo');
      const enrutador = renderizar(RUTA, sesion);

      await abrirAcceso(usuario);
      expect(enrutador.state.location).toMatchObject({
        pathname: '/iniciar-sesion',
        search: '?empresa=bodega',
        state: { origen: RUTA },
      });
      await escribirCredenciales(usuario);

      expect(await screen.findByText('Tu pedido')).toBeVisible();
      expect(enrutador.state.location).toMatchObject({
        pathname: '/comprar',
        search: '?empresa=bodega',
      });
      expect(sesion.iniciarSesionCentral).toHaveBeenCalledExactlyOnceWith(
        '',
        USUARIO,
        CONTRASENA,
        undefined,
      );
      expect(leerCompraEnCurso('bodega')).toEqual(COMPRA);
    });

    it('el acceso con Google desde la compra la conserva si falla', async function () {
      vi.mocked(consultarDisponibilidadGoogle).mockResolvedValue({ disponible: true });
      vi.mocked(iniciarRegistroGoogle).mockRejectedValue(new ErrorApi(503, ['No disponible.']));
      const usuario = userEvent.setup();
      renderizar(RUTA);
      await abrirAcceso(usuario);
      const boton = await screen.findByRole('button', { name: 'Continuar con Google' });
      await waitFor(function () {
        expect(boton).toBeEnabled();
      });
      await usuario.click(boton);
      expect(await screen.findByText('No disponible.')).toBeVisible();
      expect(iniciarRegistroGoogle).toHaveBeenCalledExactlyOnceWith();
      expect(leerCompraEnCurso('bodega')).toEqual(COMPRA);
    });

    it('pide las aceptaciones pendientes antes de volver a la compra', async function () {
      const usuario = userEvent.setup();
      const sesion = crearSesion();
      vi.mocked(sesion.iniciarSesionCentral)
        .mockRejectedValueOnce(
          new ErrorApi(409, ['Faltan aceptaciones.'], {
            codigo: CODIGO_ACEPTACIONES_PENDIENTES,
            textos: [
              {
                finalidad: 'aviso_tratamiento',
                version: 'prueba-a',
                url: 'https://ejemplo.test/aviso',
              },
            ],
          }),
        )
        .mockResolvedValueOnce('completo');
      renderizar(RUTA, sesion);

      await abrirAcceso(usuario);
      await escribirCredenciales(usuario);
      await usuario.click(
        await screen.findByLabelText('Acepto el aviso de tratamiento de datos personales'),
      );
      await usuario.click(screen.getByRole('button', { name: 'Aceptar y continuar' }));

      expect(await screen.findByText('Tu pedido')).toBeVisible();
      expect(sesion.iniciarSesionCentral).toHaveBeenLastCalledWith('', USUARIO, CONTRASENA, {
        avisoTratamiento: 'prueba-a',
      });
    });

    it('con la sesión de otra empresa en la pestaña pide entrar y no la reutiliza', async function () {
      const sesion = sesionCliente();
      guardarEmpresaPestana('otra');
      renderizar(RUTA, sesion);

      expect(await screen.findByText(/sesión de otra empresa/)).toBeVisible();
      expect(perfilActual).not.toHaveBeenCalled();
      expect(sessionStorage.getItem('almacenity.empresa')).toBe('otra');
    });

    it('una cuenta del personal no puede comprar', async function () {
      guardarEmpresaPestana('bodega');
      renderizar(
        RUTA,
        crearSesion({
          usuario: { id: 2, nombre: 'Luz', rolPredeterminado: 'encargada' },
        }),
      );

      expect(await screen.findByText(/Necesitas una cuenta de cliente/)).toBeVisible();
      expect(perfilActual).not.toHaveBeenCalled();
    });

    it('para crear la cuenta pide solo el correo, envía un enlace y conserva la compra en la pestaña (D168, D228)', async function () {
      const usuario = userEvent.setup();
      registrar.mockResolvedValue({ mensaje: 'Revisa tu correo.' });
      renderizar(RUTA);

      await usuario.click(await screen.findByRole('button', { name: 'Crear cuenta' }));
      await usuario.type(await screen.findByLabelText('Correo'), 'ana@correo.co');
      expect(screen.queryByLabelText('Contraseña nueva')).not.toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Enviar enlace' }));

      expect(await screen.findByText('Revisa tu correo.')).toBeVisible();
      expect(screen.queryByLabelText(/Código/)).not.toBeInTheDocument();
      await usuario.click(screen.getByRole('button', { name: 'Enviar otro enlace' }));
      expect(registrar.mock.calls).toEqual([
        [{ codigoEmpresa: 'bodega', correo: 'ana@correo.co' }],
        [{ codigoEmpresa: 'bodega', correo: 'ana@correo.co' }],
      ]);
      await usuario.click(screen.getByRole('button', { name: 'Ya creé mi cuenta' }));
      expect(await screen.findByRole('button', { name: 'Ingresar' })).toBeVisible();
      expect(leerCompraEnCurso('bodega')).toEqual(COMPRA);
    });
  });

  describe('perfil', function () {
    beforeEach(function () {
      guardarCompraEnCurso(COMPRA);
    });

    it('exige los datos de entrega antes de confirmar; el teléfono es opcional', async function () {
      const usuario = userEvent.setup();
      perfilActual.mockResolvedValueOnce({ perfil: null, promociones: null });
      guardarPerfil.mockResolvedValue({ perfil: PERFIL, promociones: null });
      renderizar(RUTA, sesionCliente());

      await usuario.type(await screen.findByLabelText('Nombre'), PERFIL.nombre);
      expect(screen.queryByRole('button', { name: /Confirmar pedido/ })).not.toBeInTheDocument();
      await usuario.type(screen.getByLabelText('Dirección de entrega'), PERFIL.direccion);
      await usuario.click(screen.getByRole('button', { name: 'Guardar y continuar' }));

      expect(await screen.findByRole('button', { name: /Confirmar pedido/ })).toBeEnabled();
      expect(guardarPerfil).toHaveBeenCalledWith({
        nombre: PERFIL.nombre,
        direccion: PERFIL.direccion,
      });
    });

    it('un perfil inactivo no confirma y conserva el acceso a sus pedidos', async function () {
      perfilActual.mockResolvedValue({
        perfil: { ...PERFIL, activo: false },
        promociones: null,
      });
      renderizar(RUTA, sesionCliente());

      expect(await screen.findByRole('link', { name: 'Ver mis pedidos' })).toBeVisible();
      expect(screen.queryByRole('button', { name: /Confirmar pedido/ })).not.toBeInTheDocument();
    });

    it('las promociones llegan desmarcadas, son del perfil y solo se envían si se marcan (D166)', async function () {
      const usuario = userEvent.setup();
      const promociones = {
        canal: 'correo',
        version: 'p-1',
        url: 'https://textos.prueba/p',
      } as const;
      perfilActual.mockResolvedValueOnce({ perfil: null, promociones });
      guardarPerfil.mockResolvedValue({ perfil: PERFIL, promociones });
      renderizar(RUTA, sesionCliente());

      const casilla = await screen.findByLabelText(/Quiero recibir promociones/);
      expect(casilla).not.toBeChecked();
      await usuario.click(casilla);
      await usuario.type(screen.getByLabelText('Nombre'), PERFIL.nombre);
      await usuario.type(screen.getByLabelText('Dirección de entrega'), PERFIL.direccion);
      await usuario.type(screen.getByLabelText(/Correo de contacto/), 'casa@correo.co');
      await usuario.click(screen.getByRole('button', { name: 'Guardar y continuar' }));

      expect(await screen.findByRole('button', { name: /Confirmar pedido/ })).toBeEnabled();
      expect(guardarPerfil).toHaveBeenCalledWith({
        nombre: PERFIL.nombre,
        direccion: PERFIL.direccion,
        correoContacto: 'casa@correo.co',
        promociones: 'p-1',
      });
    });

    it('reclama con el código del correo de contacto y, al vincular, usa ese perfil', async function () {
      const usuario = userEvent.setup();
      perfilActual.mockResolvedValueOnce({ perfil: null, promociones: null });
      pedirCodigo.mockResolvedValue({ mensaje: 'Si el perfil existe, enviamos un código.' });
      confirmarCodigo.mockRejectedValueOnce(new ErrorApi(400, ['El código no es válido.']));
      confirmarCodigo.mockResolvedValueOnce({ vinculado: true, mensaje: 'Vinculado.' });
      renderizar(RUTA, sesionCliente());

      await usuario.click(await screen.findByRole('button', { name: /Reclamar ese perfil/ }));
      await usuario.type(screen.getByLabelText(/Correo con el que la tienda/), 'ana@casa.co');
      expect(screen.getByRole('button', { name: 'Enviar código' })).toBeDisabled();
      await usuario.click(screen.getByLabelText(/Confirmo que ese perfil es mío/));
      await usuario.click(screen.getByRole('button', { name: 'Enviar código' }));
      expect(await screen.findByText(/Si el perfil existe/)).toBeVisible();
      expect(pedirCodigo).toHaveBeenCalledWith('ana@casa.co');

      const vincular = screen.getByRole('button', { name: /Vincular el perfil/ });
      await usuario.type(screen.getByLabelText(/Código del correo/), '000000');
      await usuario.click(vincular);
      expect(await screen.findByText('El código no es válido.')).toBeVisible();
      await usuario.type(screen.getByLabelText(/Código del correo/), '123456');
      await usuario.click(vincular);

      expect(await screen.findByRole('button', { name: /Confirmar pedido/ })).toBeEnabled();
      expect(confirmarCodigo).toHaveBeenLastCalledWith('ana@casa.co', '123456');
    });

    it('si el reclamo queda en revisión no vincula ni completa el perfil', async function () {
      const usuario = userEvent.setup();
      perfilActual.mockResolvedValue({ perfil: null, promociones: null });
      pedirCodigo.mockResolvedValue({ mensaje: 'Enviamos un código.' });
      confirmarCodigo.mockResolvedValue({ vinculado: false, mensaje: 'Quedó en revisión.' });
      renderizar(RUTA, sesionCliente());

      await usuario.click(await screen.findByRole('button', { name: /Reclamar ese perfil/ }));
      await usuario.type(screen.getByLabelText(/Correo con el que la tienda/), 'ana@casa.co');
      await usuario.click(screen.getByLabelText(/Confirmo que ese perfil es mío/));
      await usuario.click(screen.getByRole('button', { name: 'Enviar código' }));
      await usuario.type(await screen.findByLabelText(/Código del correo/), '123456');
      await usuario.click(screen.getByRole('button', { name: /Vincular el perfil/ }));

      expect(await screen.findByText('Quedó en revisión.')).toBeVisible();
      expect(perfilActual).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('button', { name: /Confirmar pedido/ })).not.toBeInTheDocument();
    });

    it('con solo un teléfono registra la solicitud, exige confirmación y no vincula', async function () {
      const usuario = userEvent.setup();
      perfilActual.mockResolvedValue({ perfil: null, promociones: null });
      reclamar.mockResolvedValue({ mensaje: 'Recibimos tu solicitud.' });
      renderizar(RUTA, sesionCliente());

      await usuario.click(await screen.findByRole('button', { name: /Reclamar ese perfil/ }));
      await usuario.click(screen.getByRole('button', { name: 'La tienda solo tiene mi teléfono' }));
      await usuario.type(screen.getByLabelText(/Teléfono con el que/), '3001234567');
      const enviar = screen.getByRole('button', { name: 'Enviar solicitud' });
      expect(enviar).toBeDisabled();
      await usuario.click(screen.getByLabelText(/Confirmo que ese perfil es mío/));
      await usuario.click(enviar);

      expect(await screen.findByText('Recibimos tu solicitud.')).toBeVisible();
      expect(reclamar).toHaveBeenCalledWith('3001234567');
      expect(screen.getByLabelText('Dirección de entrega')).toHaveValue('');
      expect(screen.queryByRole('button', { name: /Confirmar pedido/ })).not.toBeInTheDocument();
    });
  });

  describe('pedido', function () {
    beforeEach(function () {
      guardarCompraEnCurso(COMPRA);
    });

    it('reintenta con la misma clave y al terminar ofrece volver a la tienda', async function () {
      const usuario = userEvent.setup();
      const url = 'https://bodega.almacenity.prueba/catalogo/resultado#codigo';
      crearPedido.mockRejectedValueOnce(new ErrorApi(500, ['Falla temporal']));
      crearPedido.mockResolvedValueOnce(PEDIDO);
      emitirResultado.mockResolvedValue({ url, venceEn: '2027-01-20T00:00:00.000Z' });
      renderizar(RUTA, sesionCliente());

      await usuario.click(await screen.findByRole('button', { name: /Confirmar pedido/ }));
      expect(await screen.findByText('Falla temporal')).toBeVisible();
      await usuario.click(screen.getByRole('button', { name: /Confirmar pedido/ }));

      expect(await screen.findByText('Pedido #45 recibido')).toBeVisible();
      expect(crearPedido.mock.calls[1][0]).toEqual(crearPedido.mock.calls[0][0]);
      expect(crearPedido.mock.calls[0][0].lineas).toEqual([
        { varianteId: 7, cantidad: 3, precioEsperado: 10000 },
      ]);
      expect(screen.getByRole('link', { name: 'Volver a la tienda' })).toHaveAttribute('href', url);
      expect(leerCompraEnCurso('bodega')).toBeNull();
    });

    it('una compra mayorista consulta los precios y crea el pedido con su código', async function () {
      const usuario = userEvent.setup();
      const codigoMayorista = 'a'.repeat(32);
      guardarCompraEnCurso({ ...COMPRA, codigoMayorista });
      crearPedido.mockResolvedValueOnce(PEDIDO);
      emitirResultado.mockResolvedValue({ url: null, venceEn: null });
      renderizar(RUTA, sesionCliente());

      await usuario.click(await screen.findByRole('button', { name: /Confirmar pedido/ }));

      expect(await screen.findByText('Pedido #45 recibido')).toBeVisible();
      expect(variantes).toHaveBeenCalledWith('bodega', [7], codigoMayorista);
      expect(crearPedido.mock.calls[0][0]).toMatchObject({ codigoMayorista });
    });

    it('si el precio cambió, actualiza el resumen y confirma con el nuevo y otra clave', async function () {
      const usuario = userEvent.setup();
      variantes.mockResolvedValueOnce([VARIANTE]);
      variantes.mockResolvedValue([{ ...VARIANTE, precio: 12000 }]);
      crearPedido.mockRejectedValueOnce(
        new ErrorApi(409, ['Cambió el precio'], {
          lineas: [
            {
              varianteId: 7,
              codigo: 'P-001',
              nombre: 'Escoba',
              precioEsperado: 10000,
              precioActual: 12000,
            },
          ],
        }),
      );
      crearPedido.mockResolvedValueOnce(PEDIDO);
      emitirResultado.mockResolvedValue({ url: null, venceEn: null });
      renderizar(RUTA, sesionCliente());

      await usuario.click(await screen.findByRole('button', { name: /Confirmar pedido/ }));
      expect(await screen.findByText('El precio de algunos productos cambió')).toBeVisible();
      await usuario.click(await screen.findByRole('button', { name: /36\.000/ }));

      expect(await screen.findByText('Pedido #45 recibido')).toBeVisible();
      const [primera, segunda] = crearPedido.mock.calls;
      expect(segunda[0].lineas[0].precioEsperado).toBe(12000);
      expect(segunda[0].claveIdempotencia).not.toBe(primera[0].claveIdempotencia);
      expect(screen.queryByRole('link', { name: 'Volver a la tienda' })).not.toBeInTheDocument();
    });
  });
});
