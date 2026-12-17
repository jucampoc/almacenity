import { componerAvisoCuenta, componerMensajeEnlace, enlaceConToken } from './mensajes-enlaces';
import { VIGENCIA_ENLACE_MS } from './vigencias-enlaces';

const HORA = 60 * 60_000;
const CENTRAL = 'https://app.almacenity.com';

describe('Mensajes y vigencias de los enlaces de cuenta', function () {
  it('las vigencias son las aprobadas (D124, D130, D131, D145, D147) y el registro dura 30 minutos (D231)', function () {
    expect(VIGENCIA_ENLACE_MS).toEqual({
      invitacion_primer_administrador: 24 * HORA,
      invitacion_empleado: 72 * HORA,
      restablecimiento_contrasena: HORA,
      registro_cliente: HORA / 2,
      cambio_correo: HORA,
      migracion_cuenta: 72 * HORA,
    });
  });

  it('pone el token en el fragmento para que no llegue al servidor ni a sus registros', function () {
    expect(enlaceConToken('https://app.almacenity.com/cuenta/enlace', 'abc_-1', CENTRAL)).toBe(
      'https://app.almacenity.com/cuenta/enlace#abc_-1',
    );
    expect(enlaceConToken('http://localhost:5173/x?y=1', 't', 'http://localhost:5173')).toBe(
      'http://localhost:5173/x?y=1#t',
    );
  });

  it.each([
    ['https://app.almacenity.com/x#otro', CENTRAL],
    ['ftp://app.almacenity.com/x', 'ftp://app.almacenity.com'],
    ['no es url', CENTRAL],
    ['http://app.almacenity.com/x', 'http://app.almacenity.com'],
    ['http://192.168.1.20:5173/x', 'http://192.168.1.20:5173'],
    ['https://otro.ejemplo.test/x', CENTRAL],
    ['https://app.almacenity.com.ejemplo.test/x', CENTRAL],
    ['https://app.almacenity.com@ejemplo.test/x', CENTRAL],
    ['https://app.almacenity.com:8443/x', CENTRAL],
    ['https://app.almacenity.com/x', null],
  ])('rechaza la base %j si solo se permite %j (D233)', function (base, permitido) {
    expect(function () {
      return enlaceConToken(base, 't', permitido);
    }).toThrow();
  });

  it.each([
    ['invitacion_primer_administrador', '24 horas'],
    ['invitacion_empleado', '72 horas'],
    ['restablecimiento_contrasena', 'una hora'],
    ['cambio_correo', 'una hora'],
    ['migracion_cuenta', '72 horas'],
  ] as const)('el mensaje de %s incluye el enlace y su vigencia', function (proposito, vigencia) {
    const mensaje = componerMensajeEnlace(proposito, 'ana@bodega.co', 'https://x.co/#t');
    expect(mensaje.destinatario).toBe('ana@bodega.co');
    expect(mensaje.texto).toContain('https://x.co/#t');
    expect(mensaje.texto).toContain(vigencia);
    expect(mensaje.texto).toContain('solo se puede usar una vez');
    expect(mensaje.texto).not.toMatch(/promoci/i);
  });

  it.each(['codigo_recuperacion_usado', 'codigos_recuperacion_regenerados'] as const)(
    'el aviso %s dice qué hacer si no fue la persona y no lleva códigos ni enlaces',
    function (aviso) {
      const mensaje = componerAvisoCuenta(aviso, 'ana@bodega.co');
      expect(mensaje.destinatario).toBe('ana@bodega.co');
      expect(mensaje.texto).toMatch(/Si no fuiste tú, cambia tu contraseña/);
      expect(mensaje.texto).not.toMatch(/[A-Z2-7]{4}-|https?:/);
    },
  );
});
