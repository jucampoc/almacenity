import { componerMensajeEnlace, enlaceConToken } from './mensajes-enlaces';
import { VIGENCIA_ENLACE_MS } from './vigencias-enlaces';

const HORA = 60 * 60_000;

describe('Mensajes y vigencias de los enlaces de cuenta', function () {
  it('las vigencias son las aprobadas (D124, D130, D131, D145) y el registro conserva 10 minutos (D228)', function () {
    expect(VIGENCIA_ENLACE_MS).toEqual({
      invitacion_primer_administrador: 24 * HORA,
      invitacion_empleado: 72 * HORA,
      restablecimiento_contrasena: HORA,
      registro_cliente: HORA / 6,
      cambio_correo: HORA,
    });
  });

  it('pone el token en el fragmento para que no llegue al servidor ni a sus registros', function () {
    expect(enlaceConToken('https://app.almacenity.com/cuenta/enlace', 'abc_-1')).toBe(
      'https://app.almacenity.com/cuenta/enlace#abc_-1',
    );
    expect(enlaceConToken('http://localhost:5173/x?y=1', 't')).toBe(
      'http://localhost:5173/x?y=1#t',
    );
  });

  it.each(['https://app.almacenity.com/x#otro', 'ftp://app.almacenity.com/x', 'no es url'])(
    'rechaza la base %j',
    function (base) {
      expect(function () {
        return enlaceConToken(base, 't');
      }).toThrow();
    },
  );

  it.each([
    ['invitacion_primer_administrador', '24 horas'],
    ['invitacion_empleado', '72 horas'],
    ['restablecimiento_contrasena', 'una hora'],
    ['cambio_correo', 'una hora'],
  ] as const)('el mensaje de %s incluye el enlace y su vigencia', function (proposito, vigencia) {
    const mensaje = componerMensajeEnlace(proposito, 'ana@bodega.co', 'https://x.co/#t');
    expect(mensaje.destinatario).toBe('ana@bodega.co');
    expect(mensaje.texto).toContain('https://x.co/#t');
    expect(mensaje.texto).toContain(vigencia);
    expect(mensaje.texto).toContain('solo se puede usar una vez');
    expect(mensaje.texto).not.toMatch(/promoci/i);
  });
});
