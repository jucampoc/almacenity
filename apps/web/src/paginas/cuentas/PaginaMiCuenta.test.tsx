import { screen, waitFor } from '@testing-library/react';
import { obtenerEstadoMfa } from '../../api/mfa';
import { obtenerPerfilPropio } from '../../api/seguridad';
import { listarSesionesPropias } from '../../api/sesiones';
import { renderizarComo } from '../../pruebas/catalogo';
import { crearPerfil, type RolDePrueba, type UsuarioDePrueba } from '../../pruebas/sesion';

vi.mock('../../api/seguridad', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/seguridad')>();
  return { ...original, obtenerPerfilPropio: vi.fn() };
});

vi.mock('../../api/mfa', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/mfa')>();
  return { ...original, obtenerEstadoMfa: vi.fn() };
});

vi.mock('../../api/sesiones', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/sesiones')>();
  return { ...original, listarSesionesPropias: vi.fn() };
});

function cuenta(rolPredeterminado: RolDePrueba): UsuarioDePrueba {
  return { id: 4, nombre: 'Cuenta Ficticia', rolPredeterminado };
}

function preparar(rol: RolDePrueba, ruta = '/mi-cuenta') {
  vi.mocked(obtenerPerfilPropio).mockResolvedValue({
    ...crearPerfil(cuenta(rol)),
    telefono: null,
    correo: 'actual@correo.co',
    correoVerificado: true,
  });
  return renderizarComo(cuenta(rol), ruta);
}

describe('PaginaMiCuenta', function () {
  beforeEach(function () {
    vi.stubGlobal(
      'fetch',
      vi.fn(async function () {
        return new Response(null, { status: 503 });
      }),
    );
    vi.mocked(listarSesionesPropias).mockResolvedValue([]);
    vi.mocked(obtenerEstadoMfa).mockResolvedValue({
      requerido: true,
      passkeys: [],
      totp: true,
      codigosRecuperacionDisponibles: 4,
      codigosRecuperacionDeshabilitados: false,
    });
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it('reúne correo, contraseña, seguridad y sesiones en una sola vista, sin id repetidos', async function () {
    preparar('dueno');

    for (const nombre of [
      'Correo de acceso',
      'Cambiar contraseña',
      'Correos de recuperación',
      'Seguridad de la cuenta',
      'Mis sesiones',
    ]) {
      expect(await screen.findByRole('region', { name: nombre })).toBeInTheDocument();
    }
    expect(await screen.findByText('Códigos de recuperación')).toBeInTheDocument();
    const ids = [...document.querySelectorAll('[id]')].map(function (elemento) {
      return elemento.id;
    });
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('una cuenta que no exige dos pasos no ve la seguridad ni consulta sus factores', async function () {
    vi.mocked(obtenerEstadoMfa).mockClear();
    preparar('encargada');

    expect(await screen.findByRole('region', { name: 'Mis sesiones' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Seguridad de la cuenta' })).toBeNull();
    expect(obtenerEstadoMfa).not.toHaveBeenCalled();
  });

  it.each(['/seguridad-de-la-cuenta', '/correo-de-acceso', '/cambiar-contrasena', '/mis-sesiones'])(
    'la dirección anterior %s lleva a Mi cuenta',
    async function (ruta) {
      const enrutador = preparar('dueno', ruta);

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Mi cuenta' }),
      ).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/mi-cuenta');
    },
  );

  it('un cliente conserva su Perfil y su página de sesiones', async function () {
    const enrutador = preparar('cliente');

    await waitFor(function () {
      expect(enrutador.state.location.pathname).toBe('/perfil');
    });
    await enrutador.navigate('/mis-sesiones');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mis sesiones' }),
    ).toBeInTheDocument();
  });
});
