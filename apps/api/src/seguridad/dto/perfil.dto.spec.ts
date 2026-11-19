import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ActualizarPerfilDto } from './actualizar-perfil.dto';
import { CambiarContrasenaDto } from './cambiar-contrasena.dto';
import { MENSAJES_USUARIO } from './mensajes-usuario';

async function errores(clase: new () => object, datos: object): Promise<string[]> {
  const resultado = await validate(plainToInstance(clase, datos), {
    stopAtFirstError: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return resultado.flatMap(function (error) {
    return Object.values(error.constraints ?? {});
  });
}

describe('ActualizarPerfilDto', function () {
  it.each([
    [{}],
    [{ telefono: '3001234' }],
    [{ telefono: '123456789012345' }],
    [{ correo: 'a@b.co' }],
    [{ correo: null }],
  ])('acepta %j', async function (datos) {
    await expect(errores(ActualizarPerfilDto, datos)).resolves.toEqual([]);
  });

  it.each([
    [{ telefono: '123456' }, MENSAJES_USUARIO.telefonoLongitud],
    [{ telefono: '1234567890123456' }, MENSAJES_USUARIO.telefonoLongitud],
    [{ telefono: '300 111 22' }, MENSAJES_USUARIO.telefonoDigitos],
    [{ telefono: null }, MENSAJES_USUARIO.telefonoObligatorio],
    [{ telefono: '' }, MENSAJES_USUARIO.telefonoObligatorio],
    [{ correo: 'no-es-correo' }, MENSAJES_USUARIO.correoFormato],
    [{ correo: '' }, MENSAJES_USUARIO.correoFormato],
  ])('rechaza %j', async function (datos, mensaje) {
    await expect(errores(ActualizarPerfilDto, datos)).resolves.toEqual([mensaje]);
  });

  it('no acepta un id de usuario ni otros campos', async function () {
    const resultado = await errores(ActualizarPerfilDto, {
      usuarioId: 2,
      rol: 'dueno',
      nombre: 'X',
    });

    expect(resultado).toHaveLength(3);
  });
});

describe('CambiarContrasenaDto', function () {
  it('exige la actual y una nueva de 8 a 72 caracteres', async function () {
    await expect(
      errores(CambiarContrasenaDto, { contrasenaActual: 'a', contrasenaNueva: '12345678' }),
    ).resolves.toEqual([]);
    await expect(errores(CambiarContrasenaDto, {})).resolves.toEqual([
      MENSAJES_USUARIO.contrasenaActualObligatoria,
      MENSAJES_USUARIO.contrasenaNuevaObligatoria,
    ]);
    await expect(
      errores(CambiarContrasenaDto, { contrasenaActual: 'a', contrasenaNueva: '1234567' }),
    ).resolves.toEqual([MENSAJES_USUARIO.contrasenaNuevaLongitud]);
    await expect(
      errores(CambiarContrasenaDto, { contrasenaActual: 'a', contrasenaNueva: 'x'.repeat(73) }),
    ).resolves.toEqual([MENSAJES_USUARIO.contrasenaNuevaLongitud]);
  });
});
