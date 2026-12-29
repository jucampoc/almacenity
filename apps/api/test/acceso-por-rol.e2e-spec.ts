import { encabezadosSesionE2e, respuestaSesionCuentaE2e } from './sesion-cuenta-e2e';
import 'dotenv/config';
import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import {
  PERMISOS_ROL_PREDETERMINADO,
  type PerfilUsuario,
  type UsuarioSesion,
} from '@almacenity/tipos';
import { Permiso } from './../src/comun/decoradores/permiso.decorator';
import { SoloSesion } from './../src/comun/decoradores/solo-sesion.decorator';
import { CLASE_POR_ROL, type RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';

@Controller('prueba-roles')
class ControladorPruebaRoles {
  @SoloSesion()
  @Get('libre')
  libre() {
    return { ruta: 'libre' };
  }

  @Get('sin-marca')
  sinMarca() {
    return { ruta: 'sin-marca' };
  }

  @Get('encargada')
  @Permiso('categorias.gestionar')
  encargada() {
    return { ruta: 'encargada' };
  }

  @Get('empaque-reparto')
  @Permiso('empaque.gestionar', 'entregas.gestionar')
  empaqueReparto() {
    return { ruta: 'empaque-reparto' };
  }
}

interface CasoAcceso {
  ruta: string;
  rol: RolSemilla;
  esperado: number;
}

type RolSemilla = Exclude<RolDeSemilla, 'desarrollador' | 'empleado' | 'administrador_tienda'>;

const ROLES: RolSemilla[] = ['dueno', 'encargada', 'empacador', 'distribuidor', 'cliente'];

const TELEFONOS: Record<RolSemilla, string> = {
  dueno: process.env.SEMILLA_DUENO_TELEFONO as string,
  encargada: '3000000001',
  empacador: '3000000002',
  distribuidor: '3000000003',
  cliente: '3000000004',
};

const PERMISOS: { ruta: string; permitidos: RolSemilla[] }[] = [
  { ruta: '/api/prueba-roles/libre', permitidos: ROLES },
  { ruta: '/api/prueba-roles/sin-marca', permitidos: [] },
  { ruta: '/api/prueba-roles/encargada', permitidos: ['encargada'] },
  { ruta: '/api/prueba-roles/empaque-reparto', permitidos: ['empacador', 'distribuidor'] },
];

const CASOS: CasoAcceso[] = [];
PERMISOS.forEach(function (permiso) {
  ROLES.forEach(function (rol) {
    CASOS.push({
      ruta: permiso.ruta,
      rol,
      esperado: permiso.permitidos.includes(rol) ? 200 : 403,
    });
  });
});

const RUTAS = PERMISOS.map(function (permiso) {
  return permiso.ruta;
});

function cookieManipulada(token: string): Record<string, string> {
  const encabezados = encabezadosSesionE2e(token);
  const [nombre, valor] = encabezados.Cookie.split('=');
  const posicion = Math.floor(valor.length / 2);
  const reemplazo = valor[posicion] === 'A' ? 'B' : 'A';
  return {
    ...encabezados,
    Cookie: `${nombre}=${valor.slice(0, posicion)}${reemplazo}${valor.slice(posicion + 1)}`,
  };
}

const NOMBRE_USUARIO: Record<string, string> = {
  dueno: 'administrador',
  encargada: 'encargada',
  empacador: 'empacador',
  distribuidor: 'distribuidor',
  cliente: 'cliente',
};

const NOMBRE_ROL: Record<string, string> = {
  dueno: 'Dueño',
  encargada: 'Encargada',
  empacador: 'Empacador',
  distribuidor: 'Distribuidor',
  cliente: 'Cliente',
};

describe('Acceso por rol (e2e)', function () {
  let app: NestExpressApplication;
  const tokens = {} as Record<RolSemilla, string>;
  const usuarios = {} as Record<RolSemilla, UsuarioSesion>;

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ControladorPruebaRoles],
    }).compile();

    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();

    for (const rol of ROLES) {
      const respuesta = await respuestaSesionCuentaE2e(app, TELEFONOS[rol]);
      const cuerpo = respuesta.body as { tokenAcceso: string; usuario: UsuarioSesion };
      tokens[rol] = cuerpo.tokenAcceso;
      usuarios[rol] = cuerpo.usuario;
    }
  });

  it.each(RUTAS)('%s responde 401 sin token', async function (ruta: string) {
    await request(app.getHttpServer()).get(ruta).expect(401);
  });

  it.each(RUTAS)('%s responde 401 con la cookie manipulada', async function (ruta: string) {
    const peticion = request(app.getHttpServer()).get(ruta);
    for (const [clave, valor] of Object.entries(cookieManipulada(tokens.dueno))) {
      void peticion.set(clave, valor);
    }
    await peticion.expect(401);
  });

  it.each(RUTAS)('%s responde 401 con un token inválido', async function (ruta: string) {
    await request(app.getHttpServer())
      .get(ruta)
      .set('Authorization', 'Bearer no.es.un-token')
      .expect(401);
  });

  it.each(CASOS)('$ruta con $rol responde $esperado', async function (caso: CasoAcceso) {
    await request(app.getHttpServer())
      .get(caso.ruta)
      .set('Authorization', `Bearer ${tokens[caso.rol]}`)
      .expect(caso.esperado);
  });

  it.each(ROLES)(
    '/api/seguridad/perfil devuelve el perfil de %s',
    async function (rol: RolSemilla) {
      const respuesta = await request(app.getHttpServer())
        .get('/api/seguridad/perfil')
        .set('Authorization', `Bearer ${tokens[rol]}`)
        .expect(200);

      expect(respuesta.body).toEqual({
        ...usuarios[rol],
        nombreUsuario: NOMBRE_USUARIO[rol],
        identificadorEmpresa: 'principal',
        permisos: [...PERMISOS_ROL_PREDETERMINADO[rol]],
        telefono: TELEFONOS[rol],
        correo: null,
        correoVerificado: false,
        clase: CLASE_POR_ROL[rol],
        empresaSuspendida: false,
        rolAsignado: {
          id: expect.any(Number) as number,
          nombre: NOMBRE_ROL[rol],
          clase: CLASE_POR_ROL[rol],
        },
      });
      expect((respuesta.body as PerfilUsuario).rolAsignado?.nombre).toBe(NOMBRE_ROL[rol]);
      expect(respuesta.body).not.toHaveProperty('rol');
      expect(respuesta.text).not.toContain('contrasena');
    },
  );

  it('/api/seguridad/perfil responde 401 sin token', async function () {
    await request(app.getHttpServer()).get('/api/seguridad/perfil').expect(401);
  });

  afterAll(async function () {
    await app.close();
  });
});
