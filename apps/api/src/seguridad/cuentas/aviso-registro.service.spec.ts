import type { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import type { LimitesEnlacesService } from '../enlaces/limites-enlaces.service';
import { AvisoRegistroService } from './aviso-registro.service';
import type { TareasCuentasService } from './tareas-cuentas';

describe('AvisoRegistroService (D248)', function () {
  const envio = { disponible: jest.fn(), exigirSinPausa: jest.fn(), avisar: jest.fn() };
  const limites = { registrarCapacidad: jest.fn() };
  const tareas = { lanzar: jest.fn() };
  const servicio = new AvisoRegistroService(
    envio as unknown as EnvioEnlacesService,
    limites as unknown as LimitesEnlacesService,
    tareas as unknown as TareasCuentasService,
  );

  beforeEach(function () {
    jest.resetAllMocks();
    envio.disponible.mockReturnValue(true);
  });

  function tarea(): () => Promise<void> {
    return (tareas.lanzar.mock.calls as [string, () => Promise<void>][])[0][1];
  }

  it('cuenta la capacidad y envía siempre el mismo aviso, sin consultar cuentas', async function () {
    servicio.lanzar(4, ' Ana@Tienda.test ');
    expect(limites.registrarCapacidad).not.toHaveBeenCalled();
    await tarea()();
    expect(limites.registrarCapacidad).toHaveBeenCalledWith({
      proposito: 'registro_cliente',
      empresaId: 4,
      correo: 'ana@tienda.test',
    });
    expect(envio.avisar).toHaveBeenCalledWith('correo_en_registro', 'ana@tienda.test');
  });

  it('sin canal de correo no lanza nada', function () {
    envio.disponible.mockReturnValue(false);
    servicio.lanzar(4, 'ana@tienda.test');
    expect(tareas.lanzar).not.toHaveBeenCalled();
  });

  it('sin capacidad no envía', async function () {
    limites.registrarCapacidad.mockRejectedValue(new Error('agotada'));
    servicio.lanzar(4, 'ana@tienda.test');
    await expect(tarea()()).rejects.toThrow('agotada');
    expect(envio.avisar).not.toHaveBeenCalled();
  });
});
