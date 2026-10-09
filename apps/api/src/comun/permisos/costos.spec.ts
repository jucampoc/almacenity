import { ROLES, type Rol } from '@almacenity/tipos';
import { puedeVerCostos, ROLES_CON_COSTOS } from './costos';

describe('puedeVerCostos', function () {
  it('solo el dueño y la encargada ven costos', function () {
    expect(ROLES_CON_COSTOS).toEqual(['dueno', 'encargada']);
    expect(
      ROLES.filter(function (rol: Rol) {
        return puedeVerCostos(rol);
      }),
    ).toEqual(['dueno', 'encargada']);
  });

  it.each(['empacador', 'distribuidor', 'cliente'] as Rol[])(
    '%s no ve costos',
    function (rol: Rol) {
      expect(puedeVerCostos(rol)).toBe(false);
    },
  );
});
