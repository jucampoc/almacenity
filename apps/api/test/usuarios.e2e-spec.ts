import 'dotenv/config';
import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { RespuestaInicioSesion, UsuarioResumen } from '@almacenity/tipos';
import { SoloSesion } from './../src/comun/decoradores/solo-sesion.decorator';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { Permiso } from './../src/comun/decoradores/permiso.decorator';
import type { PrismaClient } from './../src/generated/prisma/client';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { asignacionDeRol, clientePropietario } from './propietario';

const PREFIJO_TELEFONO = '3990001';
const TELEFONO_EMPACADOR = `${PREFIJO_TELEFONO}001`;
const TELEFONO_CLIENTE = `${PREFIJO_TELEFONO}002`;
const CONTRASENA_INICIAL = 'clave-inicial-1';
const CONTRASENA_NUEVA = 'clave-nueva-22';
const TELEFONO_DUENO = process.env.SEMILLA_DUENO_TELEFONO as string;
const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const MENSAJE_SESION_INVALIDA = 'La sesión no es válida o expiró';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';

@Controller('prueba-vigencia')
class ControladorPruebaVigencia {
  @SoloSesion()
  @Get('libre')
  libre() {
    return { ruta: 'libre' };
  }

  @Get('encargada')
  @Permiso('categorias.gestionar')
  encargada() {
    return { ruta: 'encargada' };
  }
}

describe('Usuarios (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let idDueno: number;
  let idEmpacador: number;
  const idsRol = {} as Record<Exclude<RolDeSemilla, 'desarrollador'>, number>;

  async function limpiar() {
    await prisma.cliente.deleteMany({
      where: { usuario: { telefono: { startsWith: PREFIJO_TELEFONO } } },
    });
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
  }

  function iniciarSesion(telefono: string, contrasena: string) {
    return request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena });
  }

  function comoDueno(metodo: 'get' | 'post' | 'patch' | 'put', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${tokenDueno}`);
  }

  function mensajes(cuerpo: unknown): string[] {
    return (cuerpo as { message: string[] }).message;
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ControladorPruebaVigencia],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiar();
    for (const rol of ['dueno', 'encargada', 'empacador', 'distribuidor', 'cliente'] as const) {
      idsRol[rol] = (await asignacionDeRol(rol)).rolId as number;
    }

    const sesionDueno = await iniciarSesion(TELEFONO_DUENO, CONTRASENA_SEMILLA).expect(200);
    tokenDueno = (sesionDueno.body as RespuestaInicioSesion).tokenAcceso;
    idDueno = (sesionDueno.body as RespuestaInicioSesion).usuario.id;
    const sesionEncargada = await iniciarSesion('3000000001', CONTRASENA_SEMILLA).expect(200);
    tokenEncargada = (sesionEncargada.body as RespuestaInicioSesion).tokenAcceso;
  });

  afterAll(async function () {
    await limpiar();
    await app.close();
  });

  describe('listado', function () {
    it('lista los usuarios ordenados por nombre sin contrasenaHash', async function () {
      const respuesta = await comoDueno('get', '/api/seguridad/usuarios').expect(200);
      const usuarios = respuesta.body as UsuarioResumen[];
      const nombres = usuarios.map(function (usuario) {
        return usuario.nombre;
      });

      expect(usuarios.length).toBeGreaterThanOrEqual(5);
      expect(nombres).toEqual(
        [...nombres].sort(function (a, b) {
          return a.localeCompare(b, 'es');
        }),
      );
      expect(respuesta.text).not.toContain('contrasena');
    });

    it('busca por nombre sin distinguir mayúsculas y por teléfono', async function () {
      const porNombre = await comoDueno('get', '/api/seguridad/usuarios?busqueda=ENCARGADA').expect(
        200,
      );
      const porTelefono = await comoDueno(
        'get',
        '/api/seguridad/usuarios?busqueda=3000000002',
      ).expect(200);

      expect((porNombre.body as UsuarioResumen[])[0]).toMatchObject({
        nombre: 'Encargada de prueba',
      });
      expect(porTelefono.body as UsuarioResumen[]).toEqual([
        expect.objectContaining({
          telefono: '3000000002',
          clase: 'empleado',
          rolAsignado: { id: idsRol.empacador, nombre: 'Empacador', clase: 'empleado' },
        }),
      ]);
    });

    it('obtiene un usuario por id y responde 404 si no existe', async function () {
      const respuesta = await comoDueno('get', `/api/seguridad/usuarios/${idDueno}`).expect(200);

      expect(respuesta.body).toMatchObject({
        id: idDueno,
        clase: 'dueno',
        rolAsignado: { id: idsRol.dueno, nombre: 'Dueño' },
        telefono: TELEFONO_DUENO,
      });
      expect(respuesta.body).not.toHaveProperty('rol');
      expect(respuesta.text).not.toContain('contrasena');
      await comoDueno('get', '/api/seguridad/usuarios/999999').expect(404);
    });

    it('filtra por el rol asignado', async function () {
      const respuesta = await comoDueno(
        'get',
        `/api/seguridad/usuarios?rolId=${idsRol.cliente}`,
      ).expect(200);
      const usuarios = respuesta.body as UsuarioResumen[];

      expect(usuarios.length).toBeGreaterThan(0);
      expect(
        usuarios.every(function (usuario) {
          return usuario.rolAsignado?.id === idsRol.cliente;
        }),
      ).toBe(true);
    });

    it('el filtro sigue al rol asignado actual, también con un rol nuevo, y no al rol antiguo', async function () {
      const creado = await comoDueno('post', '/api/seguridad/roles')
        .send({ nombre: 'Filtro usuarios e2e', permisos: ['productos.ver'] })
        .expect(201);
      const rolNuevo = (creado.body as { id: number }).id;
      const usuario = await comoDueno('post', '/api/seguridad/usuarios')
        .send({
          nombre: 'Filtro rol nuevo e2e',
          telefono: `${PREFIJO_TELEFONO}050`,
          contrasena: CONTRASENA_INICIAL,
          rolId: idsRol.encargada,
        })
        .expect(201);
      const id = (usuario.body as UsuarioResumen).id;
      try {
        await comoDueno('patch', `/api/seguridad/usuarios/${id}`)
          .send({ rolId: rolNuevo })
          .expect(200);

        const delNuevo = await comoDueno('get', `/api/seguridad/usuarios?rolId=${rolNuevo}`).expect(
          200,
        );
        const deEncargada = await comoDueno(
          'get',
          `/api/seguridad/usuarios?rolId=${idsRol.encargada}`,
        ).expect(200);
        expect(delNuevo.body).toEqual([
          expect.objectContaining({
            id,
            rolAsignado: { id: rolNuevo, nombre: 'Filtro usuarios e2e', clase: 'empleado' },
          }),
        ]);
        expect(
          (deEncargada.body as UsuarioResumen[]).some(function (otro) {
            return otro.id === id;
          }),
        ).toBe(false);
      } finally {
        await prisma.usuario.delete({ where: { id } });
        await prisma.rolEmpresa.delete({ where: { id: rolNuevo } });
      }
    });

    it('rechaza el filtro por el rol antiguo y un rolId inválido', async function () {
      const antiguo = await comoDueno('get', '/api/seguridad/usuarios?rol=cliente').expect(400);
      expect(mensajes(antiguo.body)).toEqual(['La propiedad rol no está permitida']);
      const invalido = await comoDueno('get', '/api/seguridad/usuarios?rolId=abc').expect(400);
      expect(mensajes(invalido.body)).toContain('rolId debe ser un número entero positivo');
    });
  });

  describe('creación, actualización y contraseña', function () {
    it('crea un empacador y este puede iniciar sesión', async function () {
      const respuesta = await comoDueno('post', '/api/seguridad/usuarios')
        .send({
          nombre: 'Empacador e2e',
          telefono: TELEFONO_EMPACADOR,
          contrasena: CONTRASENA_INICIAL,
          rolId: idsRol.empacador,
        })
        .expect(201);
      const usuario = respuesta.body as UsuarioResumen;
      idEmpacador = usuario.id;

      expect(usuario).toMatchObject({
        nombre: 'Empacador e2e',
        telefono: TELEFONO_EMPACADOR,
        correo: null,
        clase: 'empleado',
        rolAsignado: { id: idsRol.empacador, nombre: 'Empacador', clase: 'empleado' },
        activo: true,
      });
      expect(respuesta.text).not.toContain('contrasena');
      await iniciarSesion(TELEFONO_EMPACADOR, CONTRASENA_INICIAL).expect(200);
    });

    it('crea un cliente con su fila en clientes', async function () {
      const respuesta = await comoDueno('post', '/api/seguridad/usuarios')
        .send({
          nombre: 'Cliente e2e',
          telefono: TELEFONO_CLIENTE,
          correo: 'cliente.e2e@almacenity.co',
          contrasena: CONTRASENA_INICIAL,
          rolId: idsRol.cliente,
          direccion: 'Calle 99 # 1-01',
        })
        .expect(201);
      const usuario = respuesta.body as UsuarioResumen;

      const cliente = await prisma.cliente.findUnique({ where: { usuarioId: usuario.id } });
      expect(cliente).toMatchObject({
        nombre: 'Cliente e2e',
        telefono: TELEFONO_CLIENTE,
        direccion: 'Calle 99 # 1-01',
      });
    });

    it('actualiza nombre y correo', async function () {
      const respuesta = await comoDueno('patch', `/api/seguridad/usuarios/${idEmpacador}`)
        .send({ nombre: 'Empacador editado', correo: 'empacador.e2e@almacenity.co' })
        .expect(200);

      expect(respuesta.body).toMatchObject({
        id: idEmpacador,
        nombre: 'Empacador editado',
        correo: 'empacador.e2e@almacenity.co',
      });
    });

    it('restablece la contraseña con 204 y la nueva funciona', async function () {
      await comoDueno('put', `/api/seguridad/usuarios/${idEmpacador}/contrasena`)
        .send({ contrasena: CONTRASENA_NUEVA })
        .expect(204);

      await iniciarSesion(TELEFONO_EMPACADOR, CONTRASENA_INICIAL).expect(401);
      await iniciarSesion(TELEFONO_EMPACADOR, CONTRASENA_NUEVA).expect(200);
    });

    it('desactiva al usuario y este ya no puede iniciar sesión', async function () {
      await comoDueno('patch', `/api/seguridad/usuarios/${idEmpacador}`)
        .send({ activo: false })
        .expect(200);

      await iniciarSesion(TELEFONO_EMPACADOR, CONTRASENA_NUEVA).expect(401);
    });

    it('responde 409 con un teléfono repetido', async function () {
      const respuesta = await comoDueno('post', '/api/seguridad/usuarios')
        .send({
          nombre: 'Repetido',
          telefono: '3000000001',
          contrasena: CONTRASENA_INICIAL,
          rolId: idsRol.empacador,
        })
        .expect(409);

      expect((respuesta.body as { message: string }).message).toBe(
        'El teléfono ya está registrado',
      );
    });

    it('responde 400 cuando el dueño intenta desactivarse a sí mismo', async function () {
      const respuesta = await comoDueno('patch', `/api/seguridad/usuarios/${idDueno}`)
        .send({ activo: false })
        .expect(400);

      expect((respuesta.body as { message: string }).message).toBe(
        'No puedes desactivar tu propio usuario',
      );
    });

    it('responde 404 con un usuario inexistente', async function () {
      await comoDueno('patch', '/api/seguridad/usuarios/999999').send({ nombre: 'X' }).expect(404);
    });
  });

  describe('validaciones', function () {
    const base = {
      nombre: 'Validación e2e',
      telefono: `${PREFIJO_TELEFONO}099`,
      contrasena: CONTRASENA_INICIAL,
    };

    it.each([
      [
        'teléfono con letras',
        { ...base, telefono: '300abc4567' },
        'El teléfono solo puede contener dígitos',
      ],
      [
        'correo inválido',
        { ...base, correo: 'no-es-correo' },
        'El correo no tiene un formato válido',
      ],
      [
        'cliente sin dirección',
        { ...base, rolPredeterminado: 'cliente' },
        'La dirección es obligatoria para un cliente',
      ],
      [
        'contraseña corta',
        { ...base, contrasena: 'corta' },
        'La contraseña debe tener entre 8 y 72 caracteres',
      ],
    ])('responde 400 con %s', async function (_caso: string, cuerpo: object, mensaje: string) {
      const { rolPredeterminado, ...datos } = cuerpo as { rolPredeterminado?: 'cliente' };
      const respuesta = await comoDueno('post', '/api/seguridad/usuarios')
        .send({ ...datos, rolId: idsRol[rolPredeterminado ?? 'empacador'] })
        .expect(400);

      expect([mensajes(respuesta.body)].flat()).toEqual([mensaje]);
    });

    it('responde 400 con un id que no es número', async function () {
      const respuesta = await comoDueno('patch', '/api/seguridad/usuarios/abc')
        .send({ nombre: 'X' })
        .expect(400);

      expect(mensajes(respuesta.body)).toEqual(['El id debe ser un número entero']);
    });
  });

  describe('vigencia de la sesión', function () {
    async function crearYEntrar(telefono: string, rol: 'empacador' | 'encargada') {
      const creado = await comoDueno('post', '/api/seguridad/usuarios')
        .send({
          nombre: `Vigencia ${rol}`,
          telefono,
          contrasena: CONTRASENA_INICIAL,
          rolId: idsRol[rol],
        })
        .expect(201);
      const sesion = await iniciarSesion(telefono, CONTRASENA_INICIAL).expect(200);
      return {
        id: (creado.body as UsuarioResumen).id,
        token: (sesion.body as RespuestaInicioSesion).tokenAcceso,
      };
    }

    function conToken(ruta: string, token: string) {
      return request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${token}`);
    }

    it('un usuario desactivado pierde el acceso con su mismo token de inmediato', async function () {
      const { id, token } = await crearYEntrar(`${PREFIJO_TELEFONO}003`, 'empacador');
      await conToken('/api/prueba-vigencia/libre', token).expect(200);

      await comoDueno('patch', `/api/seguridad/usuarios/${id}`).send({ activo: false }).expect(200);

      const respuesta = await conToken('/api/prueba-vigencia/libre', token).expect(401);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SESION_INVALIDA);
    });

    it('un cambio de rol aplica en la siguiente petición con el mismo token', async function () {
      const { id, token } = await crearYEntrar(`${PREFIJO_TELEFONO}004`, 'encargada');
      await conToken('/api/prueba-vigencia/encargada', token).expect(200);

      await comoDueno('patch', `/api/seguridad/usuarios/${id}`)
        .send({ rolId: idsRol.empacador })
        .expect(200);

      const respuesta = await conToken('/api/prueba-vigencia/encargada', token).expect(403);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      const perfil = await conToken('/api/seguridad/perfil', token).expect(200);
      expect(perfil.body).toMatchObject({
        id,
        rolAsignado: { id: idsRol.empacador, nombre: 'Empacador', clase: 'empleado' },
      });
    });

    it('responde 401 en español sin token', async function () {
      const respuesta = await request(app.getHttpServer())
        .get('/api/seguridad/usuarios')
        .expect(401);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SESION_INVALIDA);
    });
  });

  describe('casos límite', function () {
    function cuerpoEmpacador(telefono: string, cambios: object = {}) {
      return {
        nombre: 'Caso límite',
        telefono,
        contrasena: CONTRASENA_INICIAL,
        rolId: idsRol.empacador,
        ...cambios,
      };
    }

    it('guarda el correo en minúsculas y rechaza la misma dirección con otras mayúsculas', async function () {
      const creado = await comoDueno('post', '/api/seguridad/usuarios')
        .send(cuerpoEmpacador(`${PREFIJO_TELEFONO}005`, { correo: 'Prueba@Correo.COM' }))
        .expect(201);
      const guardado = await prisma.usuario.findUnique({
        where: { id: (creado.body as UsuarioResumen).id },
      });

      expect((creado.body as UsuarioResumen).correo).toBe('prueba@correo.com');
      expect(guardado?.correo).toBe('prueba@correo.com');

      const repetido = await comoDueno('post', '/api/seguridad/usuarios')
        .send(cuerpoEmpacador(`${PREFIJO_TELEFONO}006`, { correo: 'prueba@correo.com' }))
        .expect(409);
      expect((repetido.body as { message: string }).message).toBe('El correo ya está registrado');
    });

    it('rechaza cambiar un cliente a encargada', async function () {
      const cliente = await comoDueno('post', '/api/seguridad/usuarios')
        .send(
          cuerpoEmpacador(`${PREFIJO_TELEFONO}007`, {
            rolId: idsRol.cliente,
            direccion: 'Calle 1 # 2-3',
          }),
        )
        .expect(201);

      const respuesta = await comoDueno(
        'patch',
        `/api/seguridad/usuarios/${(cliente.body as UsuarioResumen).id}`,
      )
        .send({ rolId: idsRol.encargada })
        .expect(400);

      expect((respuesta.body as { message: string }).message).toBe(
        'Un cliente no puede cambiar a un rol de empleado. Crea un usuario nuevo.',
      );
    });

    it('dos creaciones simultáneas con el mismo teléfono dan un 201 y un 409, nunca 500', async function () {
      const cuerpo = cuerpoEmpacador(`${PREFIJO_TELEFONO}008`);

      const respuestas = await Promise.all([
        comoDueno('post', '/api/seguridad/usuarios').send(cuerpo),
        comoDueno('post', '/api/seguridad/usuarios').send(cuerpo),
      ]);
      const estados = respuestas
        .map(function (respuesta) {
          return respuesta.status;
        })
        .sort();
      const conflicto = respuestas.find(function (respuesta) {
        return respuesta.status === 409;
      });

      expect(estados).toEqual([201, 409]);
      expect((conflicto?.body as { message: string }).message).toBe(
        'El teléfono ya está registrado',
      );
    });
  });

  describe('acceso de la encargada', function () {
    it.each([
      ['get', '/api/seguridad/usuarios'],
      ['get', '/api/seguridad/usuarios/1'],
      ['post', '/api/seguridad/usuarios'],
      ['patch', '/api/seguridad/usuarios/1'],
      ['put', '/api/seguridad/usuarios/1/contrasena'],
    ] as const)('%s %s responde 403', async function (metodo, ruta) {
      await request(app.getHttpServer())
        [metodo](ruta)
        .set('Authorization', `Bearer ${tokenEncargada}`)
        .send({})
        .expect(403);
    });
  });
});
