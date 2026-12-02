import net from 'node:net';
import {
  CanalNoConfigurado,
  CanalSimulado,
  ErrorCanalCorreo,
  MENSAJE_CANAL_NO_CONFIGURADO,
  MENSAJE_CONFIGURACION_INVALIDA,
  MENSAJE_DESTINATARIO_INVALIDO,
  type CanalCorreoOperadores,
} from './canal-correo';
import {
  ASUNTO_VERIFICACION,
  CanalSmtpLocal,
  crearCanalCorreoOperadores,
  type ConfiguracionSmtpLocal,
} from './canal-smtp-local';
import { calcularHashToken, generarTokenVerificacion } from './token-verificacion';

const TOKEN = generarTokenVerificacion();
const HASH = calcularHashToken(TOKEN);
const ENLACE = `https://admin.almacenity.test/verificar-correo#${TOKEN}`;
const DESTINATARIO = 'operadora@prueba.co';
const REMITENTE = 'plataforma@almacenity.local';

type Respondedor = (comando: string, socket: net.Socket) => string | null | undefined;

interface ServidorFalso {
  puerto: number;
  comandos: string[];
  datos: string[];
  conexiones: number;
  cerrar(): Promise<void>;
}

function servidorSmtpFalso(
  opciones: { saludo?: string | null; responder?: Respondedor } = {},
): Promise<ServidorFalso> {
  const estado = {
    comandos: [] as string[],
    datos: [] as string[],
    conexiones: 0,
  };
  const sockets = new Set<net.Socket>();
  const servidor = net.createServer(function (socket) {
    estado.conexiones += 1;
    sockets.add(socket);
    socket.on('close', function () {
      sockets.delete(socket);
    });
    socket.setEncoding('utf8');
    let pendiente = '';
    let enDatos = false;
    let cuerpo: string[] = [];
    const saludo = opciones.saludo === undefined ? '220 buzon.local ESMTP' : opciones.saludo;
    if (saludo !== null) {
      socket.write(`${saludo}\r\n`);
    }
    socket.on('data', function (dato: string) {
      pendiente += dato;
      let salto = pendiente.indexOf('\r\n');
      while (salto >= 0) {
        const linea = pendiente.slice(0, salto);
        pendiente = pendiente.slice(salto + 2);
        if (enDatos) {
          if (linea === '.') {
            enDatos = false;
            estado.datos.push(cuerpo.join('\r\n'));
            cuerpo = [];
            responder('<fin de datos>', '250 recibido');
          } else {
            cuerpo.push(linea);
          }
        } else {
          estado.comandos.push(linea);
          const comando = linea.split(':')[0].split(' ')[0].toUpperCase();
          const normal: Record<string, string> = {
            EHLO: '250-buzon.local\r\n250 SMTPUTF8',
            MAIL: '250 OK',
            RCPT: '250 OK',
            DATA: '354 adelante',
            QUIT: '221 adiós',
          };
          responder(linea, normal[comando] ?? '500 desconocido');
          if (comando === 'DATA') {
            enDatos = true;
          }
          if (comando === 'QUIT') {
            socket.end();
          }
        }
        salto = pendiente.indexOf('\r\n');
      }
    });

    function responder(linea: string, porOmision: string) {
      const personalizada = opciones.responder?.(linea, socket);
      if (personalizada === null) {
        return;
      }
      socket.write(`${personalizada ?? porOmision}\r\n`);
    }
  });
  return new Promise(function (resolver) {
    servidor.listen(0, '127.0.0.1', function () {
      resolver({
        puerto: (servidor.address() as net.AddressInfo).port,
        get comandos() {
          return estado.comandos;
        },
        get datos() {
          return estado.datos;
        },
        get conexiones() {
          return estado.conexiones;
        },
        cerrar: function () {
          for (const socket of sockets) {
            socket.destroy();
          }
          return new Promise<void>(function (cerrado) {
            servidor.close(function () {
              cerrado();
            });
          });
        },
      });
    });
  });
}

function configuracion(puerto: number, extra: Partial<ConfiguracionSmtpLocal> = {}) {
  return { servidor: '127.0.0.1', puerto, remitente: REMITENTE, ...extra };
}

async function errorDe(promesa: Promise<unknown>): Promise<ErrorCanalCorreo> {
  try {
    await promesa;
  } catch (error) {
    expect(error).toBeInstanceOf(ErrorCanalCorreo);
    return error as ErrorCanalCorreo;
  }
  throw new Error('Debía fallar');
}

function sinSecretos(error: Error) {
  const texto = `${error.message} ${JSON.stringify(error)} ${String(error.stack)}`;
  expect(texto).not.toContain(TOKEN);
  expect(texto).not.toContain(HASH);
  expect(texto).not.toContain(ENLACE);
  expect(texto).not.toContain('verificar-correo');
  expect(error.cause).toBeUndefined();
}

function decodificarCuerpo(datos: string): { cabeceras: string; texto: string } {
  const [cabeceras, cuerpo] = datos.split('\r\n\r\n');
  return {
    cabeceras,
    texto: Buffer.from(cuerpo.replace(/\r\n/g, ''), 'base64').toString('utf8'),
  };
}

describe('canales de correo de verificación de operadores', function () {
  describe('canal simulado', function () {
    it('guarda el destinatario y el enlace de cada envío', async function () {
      const canal = new CanalSimulado();

      await canal.enviarVerificacion({ destinatario: DESTINATARIO, enlace: ENLACE });

      expect(canal.enviados).toEqual([{ destinatario: DESTINATARIO, enlace: ENLACE }]);
    });

    it('rechaza un destinatario inválido sin repetirlo ni guardar nada', async function () {
      const canal = new CanalSimulado();

      const error = await errorDe(
        canal.enviarVerificacion({ destinatario: 'a@b.co\r\nBcc: x@y.co', enlace: ENLACE }),
      );

      expect(error.message).toBe(MENSAJE_DESTINATARIO_INVALIDO);
      expect(error.message).not.toContain('Bcc');
      sinSecretos(error);
      expect(canal.enviados).toEqual([]);
    });
  });

  describe('canal no configurado', function () {
    it('falla de forma cerrada sin mostrar el token ni el enlace', async function () {
      const canal: CanalCorreoOperadores = new CanalNoConfigurado();

      const error = await errorDe(
        canal.enviarVerificacion({ destinatario: DESTINATARIO, enlace: ENLACE }),
      );

      expect(error.message).toBe(MENSAJE_CANAL_NO_CONFIGURADO);
      sinSecretos(error);
    });
  });

  describe('configuración desde el entorno', function () {
    it('sin CORREO_OPERADORES_CANAL o con otro valor devuelve el canal no configurado', function () {
      expect(crearCanalCorreoOperadores({})).toBeInstanceOf(CanalNoConfigurado);
      expect(
        crearCanalCorreoOperadores({
          CORREO_OPERADORES_CANAL: 'produccion',
          CORREO_OPERADORES_SMTP_SERVIDOR: 'localhost',
          CORREO_OPERADORES_SMTP_PUERTO: '1025',
          CORREO_OPERADORES_REMITENTE: REMITENTE,
        }),
      ).toBeInstanceOf(CanalNoConfigurado);
    });

    it('con buzon_local y una configuración local devuelve el canal SMTP', function () {
      expect(
        crearCanalCorreoOperadores({
          CORREO_OPERADORES_CANAL: 'buzon_local',
          CORREO_OPERADORES_SMTP_SERVIDOR: 'localhost',
          CORREO_OPERADORES_SMTP_PUERTO: '1025',
          CORREO_OPERADORES_REMITENTE: REMITENTE,
        }),
      ).toBeInstanceOf(CanalSmtpLocal);
    });

    it.each([
      ['un servidor que no es local', { CORREO_OPERADORES_SMTP_SERVIDOR: 'smtp.ejemplo.com' }],
      ['una IP de la red', { CORREO_OPERADORES_SMTP_SERVIDOR: '192.168.1.10' }],
      ['sin servidor', { CORREO_OPERADORES_SMTP_SERVIDOR: undefined }],
      ['un puerto no numérico', { CORREO_OPERADORES_SMTP_PUERTO: '10x' }],
      ['un puerto fuera de rango', { CORREO_OPERADORES_SMTP_PUERTO: '70000' }],
      ['sin puerto', { CORREO_OPERADORES_SMTP_PUERTO: undefined }],
      ['un remitente inválido', { CORREO_OPERADORES_REMITENTE: 'sin-arroba' }],
      ['un remitente con salto de línea', { CORREO_OPERADORES_REMITENTE: 'a@b.co\r\nX: y' }],
    ])('rechaza %s', function (_caso, cambio) {
      expect(function () {
        crearCanalCorreoOperadores({
          CORREO_OPERADORES_CANAL: 'buzon_local',
          CORREO_OPERADORES_SMTP_SERVIDOR: 'localhost',
          CORREO_OPERADORES_SMTP_PUERTO: '1025',
          CORREO_OPERADORES_REMITENTE: REMITENTE,
          ...cambio,
        });
      }).toThrow(new ErrorCanalCorreo(MENSAJE_CONFIGURACION_INVALIDA));
    });
  });

  describe('canal SMTP del buzón local', function () {
    let servidor: ServidorFalso | undefined;

    afterEach(async function () {
      await servidor?.cerrar();
      servidor = undefined;
    });

    it('entrega el mensaje al buzón con el destinatario, el asunto y el enlace', async function () {
      servidor = await servidorSmtpFalso();
      const canal = new CanalSmtpLocal(configuracion(servidor.puerto));

      await canal.enviarVerificacion({ destinatario: DESTINATARIO, enlace: ENLACE });

      expect(servidor.comandos).toEqual([
        'EHLO almacenity.local',
        `MAIL FROM:<${REMITENTE}>`,
        `RCPT TO:<${DESTINATARIO}>`,
        'DATA',
        'QUIT',
      ]);
      expect(servidor.datos).toHaveLength(1);
      const { cabeceras, texto } = decodificarCuerpo(servidor.datos[0]);
      expect(cabeceras).toContain(`From: <${REMITENTE}>`);
      expect(cabeceras).toContain(`To: <${DESTINATARIO}>`);
      expect(cabeceras).toContain(
        `Subject: =?UTF-8?B?${Buffer.from(ASUNTO_VERIFICACION).toString('base64')}?=`,
      );
      expect(cabeceras).toContain('Content-Transfer-Encoding: base64');
      expect(texto).toContain(ENLACE);
      expect(servidor.datos[0]).not.toContain(HASH);
    });

    it('un rechazo del servidor informa solo el código, sin la respuesta, el token ni el enlace', async function () {
      servidor = await servidorSmtpFalso({
        responder: function (linea) {
          return linea.startsWith('RCPT') ? `550 rechazado ${linea} ${ENLACE}` : undefined;
        },
      });
      const canal = new CanalSmtpLocal(configuracion(servidor.puerto));

      const error = await errorDe(
        canal.enviarVerificacion({ destinatario: DESTINATARIO, enlace: ENLACE }),
      );

      expect(error.message).toBe('No se pudo enviar el correo de verificación. Código: 550.');
      expect(error.message).not.toContain(DESTINATARIO);
      sinSecretos(error);
    });

    it('un rechazo tras los datos tampoco revela el enlace', async function () {
      servidor = await servidorSmtpFalso({
        responder: function (linea) {
          return linea === '<fin de datos>' ? `554 contenido no aceptado: ${ENLACE}` : undefined;
        },
      });
      const canal = new CanalSmtpLocal(configuracion(servidor.puerto));

      const error = await errorDe(
        canal.enviarVerificacion({ destinatario: DESTINATARIO, enlace: ENLACE }),
      );

      expect(error.codigo).toBe('554');
      sinSecretos(error);
    });

    it('si el servidor cierra la conexión falla con un error genérico', async function () {
      servidor = await servidorSmtpFalso({
        responder: function (linea, socket) {
          if (linea.startsWith('MAIL')) {
            socket.destroy();
            return null;
          }
          return undefined;
        },
      });
      const canal = new CanalSmtpLocal(configuracion(servidor.puerto));

      const error = await errorDe(
        canal.enviarVerificacion({ destinatario: DESTINATARIO, enlace: ENLACE }),
      );

      expect(error.codigo).toBe('conexión cerrada');
      sinSecretos(error);
    });

    it('si el servidor no responde agota el tiempo', async function () {
      servidor = await servidorSmtpFalso({ saludo: null });
      const canal = new CanalSmtpLocal(configuracion(servidor.puerto, { tiempoMaximoMs: 200 }));

      const error = await errorDe(
        canal.enviarVerificacion({ destinatario: DESTINATARIO, enlace: ENLACE }),
      );

      expect(error.codigo).toBe('tiempo agotado');
      sinSecretos(error);
    });

    it('si no hay buzón escuchando falla sin revelar secretos', async function () {
      const libre = await servidorSmtpFalso();
      const puerto = libre.puerto;
      await libre.cerrar();
      const canal = new CanalSmtpLocal(configuracion(puerto));

      const error = await errorDe(
        canal.enviarVerificacion({ destinatario: DESTINATARIO, enlace: ENLACE }),
      );

      sinSecretos(error);
    });

    it('rechaza un destinatario con salto de línea antes de conectarse', async function () {
      servidor = await servidorSmtpFalso();
      const canal = new CanalSmtpLocal(configuracion(servidor.puerto));

      const error = await errorDe(
        canal.enviarVerificacion({
          destinatario: `${DESTINATARIO}>\r\nRCPT TO:<otro@prueba.co`,
          enlace: ENLACE,
        }),
      );

      expect(error.message).toBe(MENSAJE_DESTINATARIO_INVALIDO);
      expect(servidor.conexiones).toBe(0);
      sinSecretos(error);
    });

    it('no acepta un servidor que no sea local', function () {
      expect(function () {
        return new CanalSmtpLocal(configuracion(25, { servidor: 'smtp.ejemplo.com' }));
      }).toThrow(MENSAJE_CONFIGURACION_INVALIDA);
    });
  });
});
