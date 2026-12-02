import { crearPerfil } from '../pruebas/sesion';
import { PERMISOS_DE_LECTURA, enSoloLectura } from './soloLectura';

describe('enSoloLectura', function () {
  it('no cambia el perfil de una empresa activa', function () {
    const perfil = crearPerfil({ id: 1, nombre: 'Dueña', rolPredeterminado: 'dueno' });

    expect(enSoloLectura(perfil)).toBe(perfil);
    expect(enSoloLectura({ ...perfil, empresaSuspendida: false }).permisos).toEqual(
      perfil.permisos,
    );
  });

  it('con la empresa suspendida conserva solo los permisos de lectura', function () {
    const perfil = {
      ...crearPerfil({ id: 1, nombre: 'Dueña', rolPredeterminado: 'dueno' }),
      permisos: ['productos.ver', 'productos.gestionar', 'reportes.ver', 'usuarios.gestionar'],
      empresaSuspendida: true,
    };

    const resultado = enSoloLectura(perfil);

    expect(resultado.permisos).toEqual(['productos.ver', 'reportes.ver']);
    expect(resultado.empresaSuspendida).toBe(true);
    expect(perfil.permisos).toHaveLength(4);
  });

  it('la lista de lectura no incluye permisos de escritura', function () {
    for (const permiso of PERMISOS_DE_LECTURA) {
      expect(permiso).toMatch(/\.(ver|ver_propios|ver_todos|historial)$/);
    }
  });
});
