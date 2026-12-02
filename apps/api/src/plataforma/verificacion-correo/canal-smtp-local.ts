import { randomUUID } from 'node:crypto';
import net from 'node:net';
import {
  CanalNoConfigurado,
  ErrorCanalCorreo,
  esDestinatarioValido,
  MENSAJE_CONFIGURACION_INVALIDA,
  MENSAJE_ENVIO_FALLIDO,
  validarDestinatario,
  type CanalCorreoOperadores,
  type MensajeVerificacion,
} from './canal-correo';

export const VARIABLE_CANAL = 'CORREO_OPERADORES_CANAL';
export const VARIABLE_SERVIDOR = 'CORREO_OPERADORES_SMTP_SERVIDOR';
export const VARIABLE_PUERTO = 'CORREO_OPERADORES_SMTP_PUERTO';
export const VARIABLE_REMITENTE = 'CORREO_OPERADORES_REMITENTE';
export const CANAL_BUZON_LOCAL = 'buzon_local';
export const SERVIDORES_LOCALES = ['localhost', '127.0.0.1', '::1'];
export const TIEMPO_MAXIMO_SMTP_MS = 10000;
export const ASUNTO_VERIFICACION = 'Verifica tu correo de operador de Almacenity';

export interface ConfiguracionSmtpLocal {
  servidor: string;
  puerto: number;
  remitente: string;
  tiempoMaximoMs?: number;
}

interface Respuesta {
  codigo: number;
}

function codificarBase64(texto: string): string {
  const base64 = Buffer.from(texto, 'utf8').toString('base64');
  return (base64.match(/.{1,76}/g) ?? []).join('\r\n');
}

function cuerpoDe(enlace: string): string {
  return [
    'Hola:',
    '',
    'Para verificar tu correo de operador de Almacenity, abre este enlace:',
    '',
    enlace,
    '',
    'El enlace vence a las 24 horas y solo se puede usar una vez. Si no esperabas este correo, ignóralo.',
  ].join('\n');
}

export function componerMensaje(
  remitente: string,
  mensaje: MensajeVerificacion,
  fecha = new Date(),
): string {
  return [
    `From: <${remitente}>`,
    `To: <${mensaje.destinatario}>`,
    `Subject: =?UTF-8?B?${Buffer.from(ASUNTO_VERIFICACION, 'utf8').toString('base64')}?=`,
    `Date: ${fecha.toUTCString()}`,
    `Message-ID: <${randomUUID()}@${remitente.split('@')[1]}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    codificarBase64(cuerpoDe(mensaje.enlace)),
  ].join('\r\n');
}

export function validarConfiguracionSmtp(configuracion: ConfiguracionSmtpLocal): void {
  const { servidor, puerto, remitente } = configuracion;
  if (
    !SERVIDORES_LOCALES.includes(servidor) ||
    !Number.isInteger(puerto) ||
    puerto < 1 ||
    puerto > 65535
  ) {
    throw new ErrorCanalCorreo(MENSAJE_CONFIGURACION_INVALIDA);
  }
  if (!esDestinatarioValido(remitente)) {
    throw new ErrorCanalCorreo(MENSAJE_CONFIGURACION_INVALIDA);
  }
}

interface SesionSmtp {
  esperar(codigosValidos: number[]): Promise<void>;
  comando(texto: string, codigosValidos: number[]): Promise<void>;
}

function abrirSesionSmtp(socket: net.Socket): SesionSmtp {
  let pendiente = '';
  let esperando: ((respuesta: Respuesta) => void) | undefined;
  let rechazarActual: ((error: ErrorCanalCorreo) => void) | undefined;
  let fallo: ErrorCanalCorreo | undefined;

  function fallar(error: ErrorCanalCorreo) {
    if (fallo) {
      return;
    }
    fallo = error;
    const rechazar = rechazarActual;
    esperando = undefined;
    rechazarActual = undefined;
    rechazar?.(error);
  }

  function recibir(dato: string) {
    pendiente += dato;
    let salto = pendiente.indexOf('\r\n');
    while (salto >= 0) {
      const linea = pendiente.slice(0, salto);
      pendiente = pendiente.slice(salto + 2);
      if (/^\d{3}( |$)/.test(linea)) {
        const atender = esperando;
        esperando = undefined;
        rechazarActual = undefined;
        atender?.({ codigo: Number(linea.slice(0, 3)) });
      }
      salto = pendiente.indexOf('\r\n');
    }
  }

  socket.setEncoding('utf8');
  socket.on('data', recibir);
  socket.on('error', function () {
    fallar(new ErrorCanalCorreo(MENSAJE_ENVIO_FALLIDO));
  });
  socket.on('timeout', function () {
    fallar(new ErrorCanalCorreo(MENSAJE_ENVIO_FALLIDO, 'tiempo agotado'));
    socket.destroy();
  });
  socket.on('close', function () {
    fallar(new ErrorCanalCorreo(MENSAJE_ENVIO_FALLIDO, 'conexión cerrada'));
  });

  function esperar(codigosValidos: number[]): Promise<void> {
    return new Promise(function (resolver, rechazar) {
      if (fallo) {
        rechazar(fallo);
        return;
      }
      rechazarActual = rechazar;
      esperando = function (respuesta) {
        if (codigosValidos.includes(respuesta.codigo)) {
          resolver();
          return;
        }
        rechazar(new ErrorCanalCorreo(MENSAJE_ENVIO_FALLIDO, String(respuesta.codigo)));
      };
    });
  }

  async function comando(texto: string, codigosValidos: number[]): Promise<void> {
    const respuesta = esperar(codigosValidos);
    socket.write(`${texto}\r\n`);
    await respuesta;
  }

  return { esperar, comando };
}

export class CanalSmtpLocal implements CanalCorreoOperadores {
  constructor(private readonly configuracion: ConfiguracionSmtpLocal) {
    validarConfiguracionSmtp(configuracion);
  }

  async enviarVerificacion(mensaje: MensajeVerificacion): Promise<void> {
    validarDestinatario(mensaje.destinatario);
    const { servidor, puerto, remitente } = this.configuracion;
    const socket = net.createConnection({ host: servidor, port: puerto });
    socket.setTimeout(this.configuracion.tiempoMaximoMs ?? TIEMPO_MAXIMO_SMTP_MS);
    const sesion = abrirSesionSmtp(socket);
    try {
      await sesion.esperar([220]);
      await sesion.comando('EHLO almacenity.local', [250]);
      await sesion.comando(`MAIL FROM:<${remitente}>`, [250]);
      await sesion.comando(`RCPT TO:<${mensaje.destinatario}>`, [250, 251]);
      await sesion.comando('DATA', [354]);
      await sesion.comando(`${componerMensaje(remitente, mensaje)}\r\n.`, [250]);
      await sesion.comando('QUIT', [221]).catch(function () {
        return undefined;
      });
    } catch (error) {
      throw error instanceof ErrorCanalCorreo ? error : new ErrorCanalCorreo(MENSAJE_ENVIO_FALLIDO);
    } finally {
      socket.destroy();
    }
  }
}

export function crearCanalCorreoOperadores(
  variables: Record<string, string | undefined>,
): CanalCorreoOperadores {
  if (variables[VARIABLE_CANAL] !== CANAL_BUZON_LOCAL) {
    return new CanalNoConfigurado();
  }
  const puerto = variables[VARIABLE_PUERTO];
  return new CanalSmtpLocal({
    servidor: variables[VARIABLE_SERVIDOR] ?? '',
    puerto: puerto && /^\d+$/.test(puerto) ? Number(puerto) : Number.NaN,
    remitente: variables[VARIABLE_REMITENTE] ?? '',
  });
}
