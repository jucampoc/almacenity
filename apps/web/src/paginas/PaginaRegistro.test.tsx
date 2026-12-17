import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { MENSAJE_TELEFONO_CON_CUENTA, type VarianteCarrito } from '@almacenity/tipos';
import { listarVariantesCarrito } from '../api/catalogo';
import { ErrorApi } from '../api/cliente';
import { obtenerConfiguracionPublica } from '../api/configuracion';
import { obtenerPerfil, registrarCliente } from '../api/seguridad';
import { CLAVE_CARRITO } from '../carrito/almacenamiento';
import { cargarCarrito, crearLineaCarrito, renderizarConProveedor } from '../pruebas/catalogo';
import { crearPerfil, crearSesion } from '../pruebas/sesion';
import type { EstadoInicioSesion } from '../rutas/navegacion';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { PaginaIniciarSesion } from './PaginaIniciarSesion';
import { PaginaRegistro } from './PaginaRegistro';

vi.mock('../api/seguridad', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/seguridad')>();
  return { ...original, registrarCliente: vi.fn(), obtenerPerfil: vi.fn() };
});

vi.mock('../api/configuracion', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/configuracion')>();
  return { ...original, obtenerConfiguracionPublica: vi.fn() };
});

vi.mock('../api/catalogo', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/catalogo')>();
  return { ...original, listarVariantesCarrito: vi.fn() };
});

const registrarSimulado = vi.mocked(registrarCliente);
const ESCOBA = crearLineaCarrito({ cantidad: 3 });
const RESPUESTA = {
  tokenAcceso: 'token.nuevo',
  usuario: { id: 40, nombre: 'Ana Pérez', clase: 'cliente' as const },
};

function paginaSimple(texto: string) {
  return function () {
    return <p>{texto}</p>;
  };
}

function renderizar(sesion: ValorSesion, estado: EstadoInicioSesion | null = null) {
  const enrutador = createMemoryRouter(
    [
      { path: '/registro', Component: PaginaRegistro },
      { path: '/iniciar-sesion', Component: PaginaIniciarSesion },
      { path: '/catalogo', Component: paginaSimple('Catálogo') },
      { path: '/', Component: paginaSimple('Inicio') },
    ],
    { initialEntries: [{ pathname: '/registro', state: estado }] },
  );
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={clienteConsultas}>
      <ContextoSesion value={sesion}>
        <RouterProvider router={enrutador} />
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return enrutador;
}

async function completar(contrasena = 'clave-segura', confirmacion = contrasena) {
  const usuario = userEvent.setup();
  await usuario.type(await screen.findByLabelText('Nombre'), 'Ana Pérez');
  await usuario.type(screen.getByLabelText('Teléfono'), '3101234567');
  await usuario.type(screen.getByLabelText('Dirección'), 'Calle 5 # 6-7');
  await usuario.type(screen.getByLabelText('Contraseña'), contrasena);
  await usuario.type(screen.getByLabelText('Confirma la contraseña'), confirmacion);
  return usuario;
}

const configuracionSimulada = vi.mocked(obtenerConfiguracionPublica);

describe('PaginaRegistro', function () {
  beforeEach(function () {
    configuracionSimulada.mockResolvedValue({
      whatsappBodega: null,
      comprasDisponibles: true,
      compraCentral: 'no_configurada',
    });
    localStorage.clear();
    registrarSimulado.mockReset();
  });

  it('pone el título del documento y los atributos de los campos', async function () {
    renderizar(crearSesion());
    await screen.findByLabelText('Teléfono');

    expect(document.title).toBe('Crear cuenta · Almacenity');
    const telefono = screen.getByLabelText('Teléfono');
    expect(telefono).toHaveAttribute('type', 'tel');
    expect(telefono).toHaveAttribute('inputmode', 'numeric');
    expect(telefono).toHaveAttribute('autocomplete', 'tel');
    expect(screen.getByLabelText('Correo (opcional)')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText('Confirma la contraseña')).toHaveAttribute(
      'autocomplete',
      'new-password',
    );
  });

  it('si la confirmación no coincide muestra el error junto al campo y no envía', async function () {
    renderizar(crearSesion());
    const usuario = await completar('clave-segura', 'otra-clave');

    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    const confirmacion = screen.getByLabelText('Confirma la contraseña');
    expect(confirmacion).toHaveAttribute('aria-invalid', 'true');
    expect(confirmacion).toHaveAccessibleDescription('Las contraseñas no coinciden');
    expect(registrarSimulado).not.toHaveBeenCalled();
  });

  it('al registrarse inicia la sesión y navega al catálogo por defecto', async function () {
    registrarSimulado.mockResolvedValue(RESPUESTA);
    const establecerSesion = vi.fn();
    const enrutador = renderizar(crearSesion({ establecerSesion }));
    const usuario = await completar();

    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    expect(await screen.findByText('Catálogo')).toBeInTheDocument();
    expect(registrarSimulado).toHaveBeenCalledWith({
      nombre: 'Ana Pérez',
      telefono: '3101234567',
      direccion: 'Calle 5 # 6-7',
      contrasena: 'clave-segura',
    });
    expect(establecerSesion).toHaveBeenCalledWith(RESPUESTA);
    expect(enrutador.state.location.pathname).toBe('/catalogo');
  });

  it('espera a que la sesión quede establecida antes de navegar', async function () {
    registrarSimulado.mockResolvedValue(RESPUESTA);
    let completarSesion: () => void = function () {};
    const establecerSesion = vi.fn(function () {
      return new Promise<void>(function (resolver) {
        completarSesion = resolver;
      });
    });
    const enrutador = renderizar(crearSesion({ establecerSesion }));
    const usuario = await completar();

    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    expect(establecerSesion).toHaveBeenCalledWith(RESPUESTA);
    expect(enrutador.state.location.pathname).toBe('/registro');
    completarSesion();
    expect(await screen.findByText('Catálogo')).toBeInTheDocument();
  });

  it('si falla la carga del perfil muestra el error y se queda en el registro', async function () {
    registrarSimulado.mockResolvedValue(RESPUESTA);
    const establecerSesion = vi.fn().mockRejectedValue(new ErrorApi(500, ['Falló el perfil']));
    const enrutador = renderizar(crearSesion({ establecerSesion }));
    const usuario = await completar();

    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    expect(await screen.findByText('Falló el perfil')).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/registro');
    expect(screen.getByRole('button', { name: 'Crear cuenta' })).toBeEnabled();
  });

  it('avisa que el correo no queda asociado a la cuenta (D248)', async function () {
    renderizar(crearSesion());

    expect(await screen.findByLabelText('Correo (opcional)')).toHaveAccessibleDescription(
      'Entras con tu teléfono. El correo no queda asociado a tu cuenta.',
    );
  });

  it('envía el correo solo si se escribió', async function () {
    registrarSimulado.mockResolvedValue(RESPUESTA);
    renderizar(crearSesion());
    const usuario = await completar();
    await usuario.type(screen.getByLabelText('Correo (opcional)'), 'ana@correo.com');

    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    await screen.findByText('Catálogo');
    expect(registrarSimulado).toHaveBeenCalledWith(
      expect.objectContaining({ correo: 'ana@correo.com' }),
    );
  });

  it('deshabilita el botón y muestra "Creando cuenta…" mientras espera', async function () {
    registrarSimulado.mockReturnValue(new Promise(function () {}));
    renderizar(crearSesion());
    const usuario = await completar();

    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    expect(screen.getByRole('button', { name: 'Creando cuenta…' })).toBeDisabled();
  });

  it('con el 409 del teléfono ofrece iniciar sesión con el teléfono y el mismo origen', async function () {
    registrarSimulado.mockRejectedValue(new ErrorApi(409, [MENSAJE_TELEFONO_CON_CUENTA]));
    const enrutador = renderizar(crearSesion(), { origen: '/catalogo/carrito' });
    const usuario = await completar();

    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJE_TELEFONO_CON_CUENTA);
    await usuario.click(screen.getByRole('link', { name: 'Iniciar sesión' }));

    expect(enrutador.state.location.pathname).toBe('/iniciar-sesion');
    expect(enrutador.state.location.state).toEqual({
      origen: '/catalogo/carrito',
      telefono: '3101234567',
    });
    expect(screen.getByLabelText('Teléfono')).toHaveValue('3101234567');
  });

  it('otros errores se muestran sin el enlace para iniciar sesión', async function () {
    registrarSimulado.mockRejectedValue(new ErrorApi(400, ['La dirección es obligatoria']));
    renderizar(crearSesion());
    const usuario = await completar();

    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('La dirección es obligatoria');
    expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crear cuenta' })).toBeEnabled();
  });

  it('con una sesión iniciada redirige al inicio', async function () {
    const enrutador = renderizar(
      crearSesion({ usuario: { id: 9, nombre: 'Cliente Uno', rolPredeterminado: 'cliente' } }),
    );

    expect(await screen.findByText('Inicio')).toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/');
  });

  it('desde el carrito crea la cuenta, inicia la sesión y vuelve al carrito intacto', async function () {
    cargarCarrito([ESCOBA]);
    const variantes: VarianteCarrito[] = [
      {
        varianteId: ESCOBA.varianteId,
        productoId: ESCOBA.productoId,
        codigo: ESCOBA.codigo,
        nombre: ESCOBA.nombre,
        variante: ESCOBA.variante,
        codigoVariante: ESCOBA.codigoVariante,
        precio: ESCOBA.precio,
        precioNormal: ESCOBA.precio,
        descuentoPorcentaje: null,
        disponible: ESCOBA.disponible,
        fotoMiniatura: ESCOBA.fotoMiniatura,
      },
    ];
    vi.mocked(listarVariantesCarrito).mockResolvedValue(variantes);
    registrarSimulado.mockResolvedValue(RESPUESTA);
    vi.mocked(obtenerPerfil).mockResolvedValue(
      crearPerfil({ id: 40, nombre: 'Ana Pérez', rolPredeterminado: 'cliente' }),
    );
    const carritoAntes = localStorage.getItem(CLAVE_CARRITO);
    const enrutador = renderizarConProveedor('/catalogo/carrito');
    await screen.findByRole('listitem', { name: 'Escoba plástica' });
    const zonaResumen = screen.getByRole('region', { name: 'Resumen del carrito' });
    await userEvent.setup().click(within(zonaResumen).getByRole('link', { name: 'Crear cuenta' }));
    const usuario = await completar();

    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }));

    expect(await screen.findByRole('button', { name: 'Generar pedido' })).toBeInTheDocument();
    expect(screen.queryByText(/whatsapp/i)).not.toBeInTheDocument();
    expect(enrutador.state.location.pathname).toBe('/catalogo/carrito');
    expect(screen.getByRole('listitem', { name: 'Escoba plástica' })).toBeInTheDocument();
    expect(screen.getByLabelText('Cantidad de Escoba plástica')).toHaveValue('3');
    expect(localStorage.getItem(CLAVE_CARRITO)).toBe(carritoAntes);
    expect(localStorage.getItem('almacenity.token')).toBe('token.nuevo');
  });

  it.each([
    ['disponible', 'Ir al carrito', '/catalogo/carrito'],
    ['no_disponible', 'Ver el catálogo', '/catalogo'],
  ] as const)(
    'con la compra central %s no muestra el formulario heredado (D169)',
    async function (compraCentral, enlace, destino) {
      configuracionSimulada.mockResolvedValue({
        whatsappBodega: null,
        comprasDisponibles: true,
        compraCentral,
      });
      renderizar(crearSesion());

      expect(await screen.findByRole('link', { name: enlace })).toHaveAttribute('href', destino);
      expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument();
    },
  );

  it('si no se puede consultar la configuración falla cerrado', async function () {
    configuracionSimulada.mockRejectedValue(new Error('sin red'));
    renderizar(crearSesion());

    expect(await screen.findByText(/Inténtalo más tarde/)).toBeVisible();
    expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument();
  });

  it('con la empresa suspendida muestra el aviso y no el formulario', async function () {
    configuracionSimulada.mockResolvedValue({
      whatsappBodega: null,
      comprasDisponibles: false,
      compraCentral: 'no_configurada',
    });
    renderizar(crearSesion());

    expect(
      await screen.findByRole('heading', { name: 'Esta tienda no recibe pedidos por ahora' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crear cuenta' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el catálogo' })).toHaveAttribute(
      'href',
      '/catalogo',
    );
  });
});
