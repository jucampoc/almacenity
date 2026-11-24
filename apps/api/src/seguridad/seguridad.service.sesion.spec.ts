import { JwtService } from '@nestjs/jwt';
import { EMPRESA_INICIAL_ID } from '../comun/contexto/contexto-peticion';
import type { PermisosService } from './permisos/permisos.service';
import type { SeguridadRepository } from './seguridad.repository';
import { empresaDeLaCarga, SeguridadService } from './seguridad.service';

const SECRETO = 'secreto-de-prueba-de-sesion';

function usuarioVigente(id: number, empresaId: number) {
  return { id, nombre: `Usuario ${id}`, rol: 'encargada' as const, empresaId, ajustes: [] };
}

describe('SeguridadService: sesión con empresa', function () {
  const jwt = new JwtService({ secret: SECRETO, signOptions: { expiresIn: '1h' } });
  const repositorio = { buscarUsuarioVigente: jest.fn() };
  const servicio = new SeguridadService(
    repositorio as unknown as SeguridadRepository,
    jwt,
    {} as PermisosService,
  );

  beforeEach(function () {
    repositorio.buscarUsuarioVigente.mockReset();
  });

  function firmar(carga: object) {
    return jwt.signAsync(carga);
  }

  it('acepta un token nuevo cuya empresa coincide con la del usuario y la pone en la sesión', async function () {
    repositorio.buscarUsuarioVigente.mockResolvedValue(usuarioVigente(7, 3));

    const sesion = await servicio.validarSesion(
      await firmar({ sub: 7, nombre: 'Usuario 7', rol: 'encargada', empresaId: 3 }),
    );

    expect(sesion).toMatchObject({ sub: 7, empresaId: 3 });
    expect(repositorio.buscarUsuarioVigente).toHaveBeenCalledWith(7);
  });

  it('acepta un token antiguo sin empresa como de la empresa inicial', async function () {
    repositorio.buscarUsuarioVigente.mockResolvedValue(usuarioVigente(7, EMPRESA_INICIAL_ID));

    const sesion = await servicio.validarSesion(
      await firmar({ sub: 7, nombre: 'Usuario 7', rol: 'encargada' }),
    );

    expect(sesion).toMatchObject({ sub: 7, empresaId: EMPRESA_INICIAL_ID });
  });

  it('rechaza un token antiguo sin empresa de un usuario de otra empresa', async function () {
    repositorio.buscarUsuarioVigente.mockResolvedValue(usuarioVigente(7, 2));

    await expect(
      servicio.validarSesion(await firmar({ sub: 7, nombre: 'Usuario 7', rol: 'encargada' })),
    ).resolves.toBeNull();
  });

  it('rechaza un token cuya empresa no coincide con la del usuario en la base', async function () {
    repositorio.buscarUsuarioVigente.mockResolvedValue(usuarioVigente(7, 1));

    await expect(
      servicio.validarSesion(
        await firmar({ sub: 7, nombre: 'Usuario 7', rol: 'encargada', empresaId: 2 }),
      ),
    ).resolves.toBeNull();
  });

  it.each([
    ['texto', '1'],
    ['cero', 0],
    ['negativo', -1],
    ['decimal', 1.5],
    ['nulo', null],
  ])(
    'rechaza un token con empresa inválida (%s) sin consultar al usuario',
    async function (_caso, empresaId) {
      await expect(
        servicio.validarSesion(
          await firmar({ sub: 7, nombre: 'Usuario 7', rol: 'encargada', empresaId }),
        ),
      ).resolves.toBeNull();
      expect(repositorio.buscarUsuarioVigente).not.toHaveBeenCalled();
    },
  );

  it('rechaza un token vencido, aunque sea antiguo y de la empresa inicial', async function () {
    repositorio.buscarUsuarioVigente.mockResolvedValue(usuarioVigente(7, EMPRESA_INICIAL_ID));
    const vencido = await new JwtService({ secret: SECRETO }).signAsync({
      sub: 7,
      nombre: 'Usuario 7',
      rol: 'encargada',
      exp: Math.floor(Date.now() / 1000) - 60,
    });

    await expect(servicio.validarSesion(vencido)).resolves.toBeNull();
  });

  it('rechaza un token firmado con otro secreto', async function () {
    const ajeno = new JwtService({ secret: 'otro-secreto' });

    await expect(
      servicio.validarSesion(
        await ajeno.signAsync({ sub: 7, nombre: 'Usuario 7', rol: 'encargada', empresaId: 1 }),
      ),
    ).resolves.toBeNull();
  });

  it('empresaDeLaCarga solo deduce la empresa inicial cuando falta el campo', function () {
    expect(empresaDeLaCarga({ sub: 1, nombre: 'x', rol: 'dueno' })).toBe(EMPRESA_INICIAL_ID);
    expect(empresaDeLaCarga({ sub: 1, nombre: 'x', rol: 'dueno', empresaId: 4 })).toBe(4);
    expect(empresaDeLaCarga({ sub: 1, nombre: 'x', rol: 'dueno', empresaId: '4' })).toBeNull();
  });
});
