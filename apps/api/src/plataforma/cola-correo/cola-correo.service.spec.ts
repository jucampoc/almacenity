import type { ConfigService } from '@nestjs/config';
import type { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import type { RechazosSoporteService } from '../rechazos-soporte/rechazos-soporte.service';
import type { ColaCorreoRepository } from './cola-correo.repository';
import { ColaCorreoService } from './cola-correo.service';

const SESION = { identificador: 'sesion-de-prueba', operadorId: 3 } as SesionPlataformaActual;
const COLA = '7d4c1c0e-0b0f-4a55-9f7e-3f6f0a1b2c3d';
const MOTIVO = 'El proveedor volvió a funcionar';

describe('ColaCorreoService (D204, D209)', function () {
  const repositorio = { reanudar: jest.fn() };
  const rechazos = { registrar: jest.fn() };
  const servicio = new ColaCorreoService(
    repositorio as unknown as ColaCorreoRepository,
    {} as EnvioEnlacesService,
    rechazos as unknown as RechazosSoporteService,
    {
      get: function () {
        return undefined;
      },
    } as unknown as ConfigService,
  );

  beforeEach(function () {
    repositorio.reanudar.mockReset();
    rechazos.registrar.mockReset().mockResolvedValue(undefined);
  });

  it('una reanudación aceptada no deja rechazos', async function () {
    repositorio.reanudar.mockResolvedValue({ resultado: 'registrada', afectados: 4 });
    await expect(servicio.reanudar(SESION, COLA, MOTIVO)).resolves.toEqual({
      id: COLA,
      avisosAfectados: 4,
    });
    expect(rechazos.registrar).not.toHaveBeenCalled();
  });

  it.each([
    ['reautenticacion', 403, 'sin_reautenticacion'],
    ['invalida', 400, 'motivo_no_admitido'],
    ['inexistente', 404, 'objeto_inexistente'],
    ['plazo', 409, 'plazo_proveedor'],
    ['vacia', 409, 'estado_no_admitido'],
    [null, 403, 'sin_permiso'],
  ])('%s responde %i y se audita como %s', async function (resultado, status, codigo) {
    repositorio.reanudar.mockResolvedValue(resultado && { resultado, afectados: null });
    await expect(servicio.reanudar(SESION, COLA, MOTIVO)).rejects.toMatchObject({ status });
    expect(rechazos.registrar.mock.calls).toEqual([[SESION, 'reanudacion_cola', COLA, codigo]]);
  });
});
