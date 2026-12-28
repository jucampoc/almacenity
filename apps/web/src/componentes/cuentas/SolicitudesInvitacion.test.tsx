import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SolicitudInvitacionResumen } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  anularSolicitudInvitacion,
  corregirSolicitudInvitacion,
  listarSolicitudesInvitacion,
  reintentarSolicitudInvitacion,
  type AlcanceSolicitudes,
} from '../../api/cuentas';
import { SolicitudesInvitacion, type CampoRolCorreccion } from './SolicitudesInvitacion';
import { buscarEstado } from '../../pruebas/consultas';

vi.mock('../../api/cuentas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/cuentas')>();
  return {
    ...original,
    listarSolicitudesInvitacion: vi.fn(),
    reintentarSolicitudInvitacion: vi.fn(),
    anularSolicitudInvitacion: vi.fn(),
    corregirSolicitudInvitacion: vi.fn(),
  };
});

const listar = vi.mocked(listarSolicitudesInvitacion);
const reintentar = vi.mocked(reintentarSolicitudInvitacion);
const anular = vi.mocked(anularSolicitudInvitacion);
const corregir = vi.mocked(corregirSolicitudInvitacion);

function solicitud(cambios: Partial<SolicitudInvitacionResumen>): SolicitudInvitacionResumen {
  return {
    id: '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f',
    nombre: 'Ana',
    correo: 'a***@bodega.test',
    rol: { id: 30, nombre: 'Empleado', clase: 'empleado' },
    solicitadaPor: 'Tienda',
    solicitadaEn: '2026-12-17T15:00:00.000Z',
    venceEn: '2026-12-20T15:00:00.000Z',
    reintentos: 0,
    estado: 'solicitada',
    ...cambios,
  };
}

function campoRol({ valor, alCambiar }: CampoRolCorreccion) {
  return (
    <label>
      Rol
      <select
        value={valor ?? ''}
        onChange={function (evento) {
          alCambiar(Number(evento.target.value));
        }}
      >
        <option value="30">Empleado</option>
        <option value="31">Encargada</option>
      </select>
    </label>
  );
}

function renderizar(alcance: AlcanceSolicitudes, conRol = false) {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidar = vi.spyOn(clienteConsultas, 'invalidateQueries');
  render(
    <QueryClientProvider client={clienteConsultas}>
      <SolicitudesInvitacion alcance={alcance} campoRol={conRol ? campoRol : undefined} />
    </QueryClientProvider>,
  );
  return { invalidar };
}

function pagina(solicitudes: SolicitudInvitacionResumen[], total = solicitudes.length) {
  return { solicitudes, total, pagina: 1, tamano: 20 };
}

describe('SolicitudesInvitacion (D250, D251)', function () {
  beforeEach(function () {
    listar.mockReset();
    reintentar.mockReset();
    anular.mockReset();
    corregir.mockReset();
  });

  it('muestra cada solicitud con un estado genérico, el correo enmascarado y sin resultado de entrega', async function () {
    listar.mockResolvedValue(
      pagina([
        solicitud({ nombre: 'Ana', estado: 'solicitada' }),
        solicitud({ id: 'b', nombre: 'Beto', estado: 'vencida' }),
        solicitud({ id: 'c', nombre: 'Caro', estado: 'anulada' }),
        solicitud({ id: 'd', nombre: 'Dani', estado: 'corregida', rol: null }),
      ]),
    );
    renderizar('tienda');

    const ana = await screen.findByRole('listitem', { name: 'Solicitud para Ana' });
    expect(within(ana).getByText('a***@bodega.test')).toBeInTheDocument();
    expect(within(ana).getByText('Solicitada')).toBeInTheDocument();
    expect(within(ana).getByText('Empleado')).toBeInTheDocument();
    expect(
      within(screen.getByRole('listitem', { name: 'Solicitud para Beto' })).getByText('Vencida'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('listitem', { name: 'Solicitud para Dani' })).getByText(
        'Rol eliminado',
      ),
    ).toBeInTheDocument();
    expect(listar).toHaveBeenCalledWith('tienda', 1);
    const texto = document.body.textContent ?? '';
    expect(texto).not.toMatch(/enviad|entregad|en uso|ocupad|ya tiene cuenta|existe/i);
  });

  it('solo las solicitudes vigentes o vencidas tienen acciones', async function () {
    listar.mockResolvedValue(
      pagina([
        solicitud({ nombre: 'Ana', estado: 'vencida' }),
        solicitud({ id: 'c', nombre: 'Caro', estado: 'anulada' }),
        solicitud({ id: 'd', nombre: 'Dani', estado: 'corregida' }),
      ]),
    );
    renderizar('empresa');

    const ana = await screen.findByRole('listitem', { name: 'Solicitud para Ana' });
    expect(within(ana).getByRole('button', { name: 'Reintentar' })).toBeEnabled();
    for (const nombre of ['Caro', 'Dani']) {
      expect(
        within(screen.getByRole('listitem', { name: `Solicitud para ${nombre}` })).queryByRole(
          'button',
        ),
      ).not.toBeInTheDocument();
    }
  });

  it('reintentar muestra solo el mensaje de la api y actualiza la lista', async function () {
    const mensaje =
      'Recibimos la solicitud. Si la invitación se puede enviar, enviaremos un enlace nuevo.';
    listar.mockResolvedValue(pagina([solicitud({})]));
    reintentar.mockResolvedValue({ mensaje });
    const { invalidar } = renderizar('tienda');

    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await buscarEstado()).toHaveTextContent(mensaje);
    expect(reintentar).toHaveBeenCalledWith('tienda', solicitud({}).id);
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['seguridad', 'solicitudes-invitacion'] });
  });

  it('anular pide confirmación antes de llamar a la api', async function () {
    const mensaje =
      'Recibimos la solicitud. Si había una invitación pendiente, su enlace deja de servir.';
    listar.mockResolvedValue(pagina([solicitud({})]));
    anular.mockResolvedValue({ mensaje });
    const usuario = userEvent.setup();
    renderizar('empresa');

    await usuario.click(await screen.findByRole('button', { name: 'Anular' }));
    expect(anular).not.toHaveBeenCalled();
    await usuario.click(screen.getByRole('button', { name: 'Confirmar anulación' }));

    expect(await buscarEstado()).toHaveTextContent(mensaje);
    expect(anular).toHaveBeenCalledWith('empresa', solicitud({}).id);
  });

  it('corregir desde la tienda envía nombre, correo y teléfono, sin rol', async function () {
    listar.mockResolvedValue(pagina([solicitud({})]));
    corregir.mockResolvedValue({ mensaje: 'Recibimos la corrección.' });
    const usuario = userEvent.setup();
    renderizar('tienda');

    await usuario.click(await screen.findByRole('button', { name: 'Corregir' }));
    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana');
    expect(screen.getByLabelText('Correo correcto')).toHaveValue('');
    expect(screen.queryByLabelText('Rol')).not.toBeInTheDocument();
    await usuario.type(screen.getByLabelText('Correo correcto'), ' ana@bodega.test ');
    await usuario.type(screen.getByLabelText('Teléfono (opcional)'), '3001234567');
    await usuario.click(screen.getByRole('button', { name: 'Enviar corrección' }));

    expect(await buscarEstado()).toHaveTextContent('Recibimos la corrección.');
    expect(corregir).toHaveBeenCalledWith('tienda', solicitud({}).id, {
      nombre: 'Ana',
      correo: 'ana@bodega.test',
      telefono: '3001234567',
    });
  });

  it('corregir en la empresa conserva el rol pedido salvo que se elija otro', async function () {
    listar.mockResolvedValue(
      pagina([solicitud({ rol: { id: 31, nombre: 'Encargada', clase: 'empleado' } })]),
    );
    corregir.mockReturnValue(new Promise(function () {}));
    const usuario = userEvent.setup();
    renderizar('empresa', true);

    await usuario.click(await screen.findByRole('button', { name: 'Corregir' }));
    expect(screen.getByLabelText('Rol')).toHaveValue('31');
    await usuario.type(screen.getByLabelText('Correo correcto'), 'ana@bodega.test');
    await usuario.click(screen.getByRole('button', { name: 'Enviar corrección' }));

    expect(corregir).toHaveBeenCalledWith(
      'empresa',
      solicitud({}).id,
      expect.objectContaining({ rolId: 31, telefono: undefined }),
    );
    expect(await screen.findByRole('button', { name: 'Enviando…' })).toBeDisabled();
  });

  it('un error de la api se muestra sin cambiar la lista', async function () {
    listar.mockResolvedValue(pagina([solicitud({})]));
    reintentar.mockRejectedValue(new ErrorApi(429, ['Demasiadas solicitudes']));
    renderizar('tienda');

    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Demasiadas solicitudes');
    expect(screen.getByRole('listitem', { name: 'Solicitud para Ana' })).toBeInTheDocument();
  });

  it('pagina cuando hay más solicitudes que el tamaño de página', async function () {
    listar.mockResolvedValue(pagina([solicitud({})], 45));
    renderizar('empresa');

    await userEvent.click(await screen.findByRole('button', { name: 'Página siguiente' }));

    expect(listar).toHaveBeenLastCalledWith('empresa', 2);
  });

  it('sin solicitudes muestra el estado vacío', async function () {
    listar.mockResolvedValue(pagina([]));
    renderizar('tienda');

    expect(await screen.findByText('Todavía no hay solicitudes de invitación.')).toBeVisible();
  });
});
