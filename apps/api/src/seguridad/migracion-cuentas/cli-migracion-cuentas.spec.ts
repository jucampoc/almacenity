import { ServiceUnavailableException } from '@nestjs/common';
import { ejecutarMigracion, leerOpciones } from './cli-migracion-cuentas';
import {
  MigracionDetenida,
  type EstadoMigracion,
  type MigracionCuentasService,
} from './migracion-cuentas.service';

const COMUNES = ['--base', 'ensayo', '--empresa', 'bodega'];
const ESTADO: EstadoMigracion = {
  correcta: true,
  tablasDistintas: [],
  perfilesCambiados: [],
  situaciones: {
    invitable: 1,
    sin_correo: 1,
    correo_no_valido: 0,
    verificada: 0,
    inactiva: 0,
    pendiente_activacion: 0,
  },
  enRevision: [7],
  verificadasSinAceptaciones: [],
  invitacionesVigentes: 0,
};

describe('Consola de la migración de cuentas', function () {
  it.each([
    [[]],
    [['borrar', ...COMUNES]],
    [['invitar', '--empresa', 'bodega']],
    [['invitar', '--base', 'ensayo']],
    [['invitar', 'revertir', ...COMUNES]],
    [['invitar', ...COMUNES, '--todas']],
    [['preparar', ...COMUNES]],
    [['revertir', ...COMUNES, '--datos-ficticios']],
  ])('rechaza %j', function (argumentos) {
    expect(leerOpciones(argumentos)).toBeNull();
  });

  it('preparar lee el origen de los datos (D214)', function () {
    expect(leerOpciones(['preparar', ...COMUNES, '--copia', ' copia-12 '])).toEqual({
      orden: 'preparar',
      base: 'ensayo',
      empresa: 'bodega',
      datosFicticios: false,
      copiaReferencia: 'copia-12',
    });
    expect(leerOpciones(['preparar', ...COMUNES, '--datos-ficticios'])).toMatchObject({
      datosFicticios: true,
      copiaReferencia: null,
    });
  });

  describe('ejecutar', function () {
    const servicio = {
      baseActual: jest.fn(),
      preparar: jest.fn(),
      invitar: jest.fn(),
      comprobar: jest.fn(),
      revertir: jest.fn(),
    };
    let lineas: string[];

    function ejecutar(...argumentos: string[]) {
      const opciones = leerOpciones([...argumentos, ...COMUNES]);
      if (!opciones) {
        throw new Error('Opciones no válidas en la prueba');
      }
      return ejecutarMigracion(
        servicio as unknown as MigracionCuentasService,
        opciones,
        function (linea) {
          lineas.push(linea);
        },
      );
    }

    beforeEach(function () {
      jest.resetAllMocks();
      lineas = [];
      servicio.baseActual.mockResolvedValue('ensayo');
    });

    it('con otra base conectada no hace nada', async function () {
      servicio.baseActual.mockResolvedValue('otra');
      expect(await ejecutar('revertir')).toBe(1);
      expect(servicio.revertir).not.toHaveBeenCalled();
    });

    it('comprobar responde 0 si todo coincide y 2 si hay diferencias', async function () {
      servicio.comprobar.mockResolvedValueOnce(ESTADO);
      expect(await ejecutar('comprobar')).toBe(0);
      servicio.comprobar.mockResolvedValueOnce({
        ...ESTADO,
        correcta: false,
        tablasDistintas: ['pedidos'],
        perfilesCambiados: [4],
      });
      expect(await ejecutar('comprobar')).toBe(2);
      expect(lineas.join('\n')).toContain('Tablas con diferencias: pedidos');
      expect(lineas.join('\n')).toContain('Perfiles con otra cuenta: 4');
    });

    it.each([
      ['completo', 0],
      ['capacidad', 2],
      ['envio_fallido', 2],
    ])('invitar con resultado %s responde %d', async function (motivo, codigo) {
      servicio.invitar.mockResolvedValue({ enviadas: 1, yaInvitadas: 0, restantes: 0, motivo });
      expect(await ejecutar('invitar')).toBe(codigo);
    });

    it('revertir informa cuántas invitaciones anuló', async function () {
      servicio.revertir.mockResolvedValue({ invitacionesAnuladas: 3, estado: ESTADO });
      expect(await ejecutar('revertir')).toBe(0);
      expect(lineas[0]).toBe('Invitaciones anuladas: 3');
    });

    it('explica por qué se detuvo y deja pasar un error inesperado', async function () {
      servicio.invitar.mockRejectedValueOnce(new MigracionDetenida('Falta algo.'));
      expect(await ejecutar('invitar')).toBe(1);
      servicio.invitar.mockRejectedValueOnce(new ServiceUnavailableException('En pausa.'));
      expect(await ejecutar('invitar')).toBe(1);
      expect(lineas).toEqual([
        'Detenida sin cambios: Falta algo.',
        'Detenida: En pausa. Comprueba el estado antes de repetir.',
      ]);
      servicio.invitar.mockRejectedValueOnce(new Error('interno'));
      await expect(ejecutar('invitar')).rejects.toThrow('interno');
    });
  });
});
