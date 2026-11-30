import { JwtService } from '@nestjs/jwt';
import { EMPRESA_INICIAL_ID } from '../comun/contexto/contexto-peticion';
import type { SeguridadRepository } from './seguridad.repository';
import { SeguridadService, sesionDeLaCarga } from './seguridad.service';

const SECRETO = 'secreto-de-prueba-de-sesion';

function usuarioVigente(id: number, empresaId: number) {
  return {
    id,
    nombre: `Usuario ${id}`,
    clase: 'empleado' as const,
    empresaId,
    rolId: 2,
    rolNombre: 'Encargada',
    permisos: [],
  };
}

describe('SeguridadService: sesión con empresa', function () {
  const jwt = new JwtService({ secret: SECRETO, signOptions: { expiresIn: '1h' } });
  const repositorio = { buscarUsuarioVigente: jest.fn() };
  const servicio = new SeguridadService(repositorio as unknown as SeguridadRepository, jwt);

  beforeEach(function () {
    repositorio.buscarUsuarioVigente.mockReset();
  });

  function firmar(carga: object) {
    return jwt.signAsync(carga);
  }

  it('acepta un token nuevo cuya empresa coincide con la del usuario y la pone en la sesión', async function () {
    repositorio.buscarUsuarioVigente.mockResolvedValue(usuarioVigente(7, 3));

    const sesion = await servicio.validarSesion(
      await firmar({ sub: 7, nombre: 'Usuario 7', empresaId: 3 }),
    );

    expect(sesion).toMatchObject({ sub: 7, empresaId: 3 });
    expect(repositorio.buscarUsuarioVigente).toHaveBeenCalledWith(7, 3);
  });

  it('acepta un token válido de la empresa inicial y uno de otra empresa', async function () {
    repositorio.buscarUsuarioVigente.mockImplementation(function (id: number, empresaId: number) {
      return Promise.resolve(usuarioVigente(id, empresaId));
    });

    const inicial = await servicio.validarSesion(
      await firmar({ sub: 7, nombre: 'Usuario 7', empresaId: EMPRESA_INICIAL_ID }),
    );
    const otra = await servicio.validarSesion(
      await firmar({ sub: 9, nombre: 'Usuario 9', empresaId: 2147483647 }),
    );

    expect(inicial).toMatchObject({ sub: 7, empresaId: EMPRESA_INICIAL_ID, clase: 'empleado' });
    expect(otra).toMatchObject({ sub: 9, empresaId: 2147483647 });
  });

  it('rechaza un token antiguo sin empresa sin consultar al usuario, aunque sea de la empresa inicial', async function () {
    repositorio.buscarUsuarioVigente.mockResolvedValue(usuarioVigente(7, EMPRESA_INICIAL_ID));

    await expect(
      servicio.validarSesion(await firmar({ sub: 7, nombre: 'Usuario 7', rol: 'encargada' })),
    ).resolves.toBeNull();
    await expect(
      servicio.validarSesion(await firmar({ sub: 7, nombre: 'Usuario 7' })),
    ).resolves.toBeNull();
    expect(repositorio.buscarUsuarioVigente).not.toHaveBeenCalled();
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
    ['fuera de rango', 2147483648],
    ['no finito', Number.POSITIVE_INFINITY],
    ['booleano', true],
    ['arreglo', [1]],
    ['objeto', { id: 1 }],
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

  it.each([
    ['ausente', undefined],
    ['texto', '7'],
    ['cero', 0],
    ['negativo', -7],
    ['decimal', 7.5],
    ['nulo', null],
    ['fuera de rango', 2147483648],
    ['objeto', { id: 7 }],
  ])(
    'rechaza un token con sub inválido (%s) sin consultar al usuario',
    async function (_caso, sub) {
      await expect(
        servicio.validarSesion(await firmar({ sub, nombre: 'Usuario', empresaId: 1 })),
      ).resolves.toBeNull();
      expect(repositorio.buscarUsuarioVigente).not.toHaveBeenCalled();
    },
  );

  it('rechaza un token cuya carga no es un objeto', async function () {
    const sinOpciones = new JwtService({ secret: SECRETO });

    await expect(servicio.validarSesion(await sinOpciones.signAsync('7'))).resolves.toBeNull();
    expect(repositorio.buscarUsuarioVigente).not.toHaveBeenCalled();
  });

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

  it('sesionDeLaCarga exige sub y empresaId válidos y nunca deduce la empresa', function () {
    expect(sesionDeLaCarga({ sub: 1, nombre: 'x', empresaId: 4 })).toEqual({
      sub: 1,
      empresaId: 4,
    });
    expect(sesionDeLaCarga({ sub: 1, nombre: 'x' })).toBeNull();
    expect(sesionDeLaCarga({ sub: 1, nombre: 'x', empresaId: '4' })).toBeNull();
    expect(sesionDeLaCarga({ nombre: 'x', empresaId: 4 })).toBeNull();
    expect(sesionDeLaCarga(null)).toBeNull();
    expect(sesionDeLaCarga('texto')).toBeNull();
  });
});
