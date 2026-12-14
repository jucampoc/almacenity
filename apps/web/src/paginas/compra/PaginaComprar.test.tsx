import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { PedidoCliente, PerfilCompra, VarianteCarrito } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  condicionesRegistroCliente,
  consumirTraspasoCompra,
  emitirResultadoCompra,
  guardarPerfilCompra,
  obtenerPerfilCompra,
  reclamarPerfil,
  registrarCuentaCliente,
  variantesCompra,
  verificarRegistroCliente,
} from '../../api/compra';
import { crearPedidoCliente } from '../../api/ventas';
import { guardarCompraEnCurso, leerCompraEnCurso } from '../../compra/almacenamiento';
import { crearSesion } from '../../pruebas/sesion';
import { guardarEmpresaPestana } from '../../sesion/almacenamiento';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';
import { PaginaComprar } from './PaginaComprar';

vi.mock('../../api/compra');
vi.mock('../../api/ventas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/ventas')>();
  return { ...original, crearPedidoCliente: vi.fn() };
});

const consumir = vi.mocked(consumirTraspasoCompra);
const variantes = vi.mocked(variantesCompra);
const perfilActual = vi.mocked(obtenerPerfilCompra);
const guardarPerfil = vi.mocked(guardarPerfilCompra);
const reclamar = vi.mocked(reclamarPerfil);
const condiciones = vi.mocked(condicionesRegistroCliente);
const registrar = vi.mocked(registrarCuentaCliente);
const verificar = vi.mocked(verificarRegistroCliente);
const crearPedido = vi.mocked(crearPedidoCliente);
const emitirResultado = vi.mocked(emitirResultadoCompra);

const TOKEN = 't'.repeat(43);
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
  activo: true,
};
const PEDIDO = { numero: 45, total: 30000 } as PedidoCliente;

function sesionCliente(): ValorSesion {
  guardarEmpresaPestana('bodega');
  return crearSesion({
    usuario: { id: 5, nombre: 'Ana', rolPredeterminado: 'cliente' },
    sesionCentral: true,
  });
}

function renderizar(entrada: string, sesion: ValorSesion = crearSesion()) {
  const enrutador = createMemoryRouter([{ path: '/comprar', Component: PaginaComprar }], {
    initialEntries: [entrada],
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
}

describe('compra en el dominio central', function () {
  beforeEach(function () {
    vi.resetAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    variantes.mockResolvedValue([VARIANTE]);
    perfilActual.mockResolvedValue({ perfil: PERFIL });
  });

  describe('traspaso', function () {
    it('lo consume una vez y conserva solo las líneas en la pestaña, nunca el token', async function () {
      consumir.mockResolvedValue(COMPRA);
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

    it('entra con el código de la tienda del traspaso, sin pedirlo', async function () {
      const usuario = userEvent.setup();
      const sesion = crearSesion();
      vi.mocked(sesion.iniciarSesionCentral).mockResolvedValue('completo');
      renderizar(RUTA, sesion);

      await usuario.type(await screen.findByLabelText('Correo'), 'ana@correo.co');
      await usuario.type(screen.getByLabelText('Contraseña'), CONTRASENA);
      await usuario.click(screen.getByRole('button', { name: 'Entrar y continuar' }));

      expect(sesion.iniciarSesionCentral).toHaveBeenCalledWith(
        'bodega',
        'ana@correo.co',
        CONTRASENA,
      );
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
          sesionCentral: true,
        }),
      );

      expect(await screen.findByText(/Necesitas una cuenta de cliente/)).toBeVisible();
      expect(perfilActual).not.toHaveBeenCalled();
    });

    it.each([
      { caso: 'sin promociones', marcar: false },
      { caso: 'con promociones autorizadas', marcar: true },
    ])('registra y verifica con las versiones aceptadas, $caso', async function ({ marcar }) {
      const usuario = userEvent.setup();
      const sesion = crearSesion();
      condiciones.mockResolvedValue({
        textos: [
          { finalidad: 'terminos', version: 't-1', url: 'https://textos.prueba/t' },
          { finalidad: 'aviso_tratamiento', version: 'a-1', url: 'https://textos.prueba/a' },
        ],
        promociones: { canal: 'correo', version: 'p-1', url: 'https://textos.prueba/p' },
      });
      registrar.mockResolvedValue({ mensaje: 'Revisa tu correo.' });
      const resultado = { codigoEmpresa: 'bodega', venceEn: '2027-01-20T00:00:00.000Z' };
      verificar.mockResolvedValue(resultado);
      renderizar(RUTA, sesion);

      await usuario.click(await screen.findByRole('button', { name: 'Crear cuenta' }));
      const promociones = await screen.findByLabelText(/Quiero recibir promociones/);
      expect(promociones).not.toBeChecked();
      if (marcar) {
        await usuario.click(promociones);
      }
      await usuario.type(screen.getByLabelText('Nombre'), 'Ana');
      await usuario.type(screen.getByLabelText('Correo'), 'ana@correo.co');
      await usuario.type(screen.getByLabelText('Contraseña nueva'), CONTRASENA);
      await usuario.type(screen.getByLabelText('Confirma la contraseña'), CONTRASENA);
      await usuario.click(screen.getByLabelText(/Acepto los términos/));
      await usuario.click(screen.getByLabelText(/Acepto el aviso/));
      const botones = screen.getAllByRole('button', { name: 'Crear cuenta' });
      await usuario.click(botones[botones.length - 1]);

      await usuario.type(await screen.findByLabelText('Código de verificación'), '123456');
      await usuario.click(screen.getByRole('button', { name: 'Verificar y continuar' }));

      await waitFor(function () {
        expect(sesion.aplicarResultadoCentral).toHaveBeenCalledWith(resultado);
      });
      expect(verificar).toHaveBeenCalledWith({
        codigoEmpresa: 'bodega',
        correo: 'ana@correo.co',
        contrasena: CONTRASENA,
        codigo: '123456',
        aceptaciones: { terminos: 't-1', avisoTratamiento: 'a-1' },
        ...(marcar ? { promociones: 'p-1' } : {}),
      });
      expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain(CONTRASENA);
    });
  });

  describe('perfil', function () {
    beforeEach(function () {
      guardarCompraEnCurso(COMPRA);
    });

    it('exige los datos de entrega antes de confirmar; el teléfono es opcional', async function () {
      const usuario = userEvent.setup();
      perfilActual.mockResolvedValue({ perfil: null });
      guardarPerfil.mockResolvedValue({ perfil: PERFIL });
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
      perfilActual.mockResolvedValue({ perfil: { ...PERFIL, activo: false } });
      renderizar(RUTA, sesionCliente());

      expect(await screen.findByRole('link', { name: 'Ver mis pedidos' })).toBeVisible();
      expect(screen.queryByRole('button', { name: /Confirmar pedido/ })).not.toBeInTheDocument();
    });

    it('reclamar exige confirmación expresa y no vincula ni completa el perfil', async function () {
      const usuario = userEvent.setup();
      perfilActual.mockResolvedValue({ perfil: null });
      reclamar.mockResolvedValue({ mensaje: 'Recibimos tu solicitud.' });
      renderizar(RUTA, sesionCliente());

      await usuario.click(await screen.findByRole('button', { name: /Reclamar ese perfil/ }));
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
