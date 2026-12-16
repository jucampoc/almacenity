import { createHash } from 'node:crypto';

export const CORREO_TRANSACCIONAL = Symbol('CORREO_TRANSACCIONAL');

export interface MensajeTransaccional {
  destinatario: string;
  asunto: string;
  texto: string;
  claveIdempotencia?: string;
}

export type TipoAmbitoCorreo = 'cuenta' | 'credencial' | 'instancia';

export interface AmbitoCorreo {
  tipo: TipoAmbitoCorreo;
  identificador: string;
}

export type ResultadoConsultaCorreo = 'entregado' | 'aceptado' | 'no_enviado' | 'desconocido';

export interface CorreoTransaccional {
  readonly ambito: AmbitoCorreo;
  enviar(mensaje: MensajeTransaccional): Promise<void>;
  consultar?(claveIdempotencia: string): Promise<ResultadoConsultaCorreo>;
}

export interface AmbitoPlazo {
  tipo: TipoAmbitoCorreo;
  huella: string;
}

export function ambitoDePlazo(ambito: AmbitoCorreo): AmbitoPlazo {
  return {
    tipo: ambito.tipo,
    huella: createHash('sha256').update(`${ambito.tipo}:${ambito.identificador}`).digest('hex'),
  };
}

export const MENSAJE_CORREO_NO_CONFIGURADO =
  'No hay un proveedor de correo transaccional configurado. El proveedor real sigue pendiente (D84, D144).';
export const MENSAJE_DESTINATARIO_NO_VALIDO = 'El destinatario del correo no es válido.';
export const MENSAJE_BUZON_SOLO_LOCAL =
  'El buzón local de correo solo se puede usar con NODE_ENV en "development" o "test".';
export const MENSAJE_CANAL_DESCONOCIDO =
  'CORREO_CUENTAS_CANAL solo admite "buzon_local" o quedar vacío mientras no haya proveedor real.';

export const RETRY_AFTER_REPRESENTABLE_S = 250_000_000_000;

export class ErrorCorreoTransaccional extends Error {
  constructor(
    mensaje: string,
    readonly reintentarEnSegundos?: number,
  ) {
    super(mensaje);
    this.name = 'ErrorCorreoTransaccional';
  }
}

export const MENSAJE_CORREO_EN_PAUSA =
  'El proveedor de correo pidió esperar: no se envía nada en su ámbito hasta que pase el plazo.';
export const MENSAJE_PLAZO_SIN_COMPROBAR =
  'No se pudo comprobar el plazo del proveedor de correo: no se envió el mensaje.';
export const MENSAJE_CORREO_VENCIDO = 'El código o el enlace venció antes de enviarse.';

export class CorreoEnPausa extends ErrorCorreoTransaccional {
  constructor(segundos: number) {
    super(MENSAJE_CORREO_EN_PAUSA, segundos);
    this.name = 'CorreoEnPausa';
  }
}

export class CorreoVencido extends ErrorCorreoTransaccional {
  constructor() {
    super(MENSAJE_CORREO_VENCIDO);
    this.name = 'CorreoVencido';
  }
}

const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HORA_HTTP = '(?<hora>[01]\\d|2[0-3]):(?<minuto>[0-5]\\d):(?<segundo>[0-5]\\d|60)';
const MES_HTTP = `(?<mes>${MESES.join('|')})`;
const FECHAS_HTTP = [
  `^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), (?<dia>\\d{2}) ${MES_HTTP} (?<anio>\\d{4}) ${HORA_HTTP} GMT$`,
  `^(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, (?<dia>\\d{2})-${MES_HTTP}-(?<anio>\\d{2}) ${HORA_HTTP} GMT$`,
  `^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) ${MES_HTTP} (?<dia>[ \\d]\\d) ${HORA_HTTP} (?<anio>\\d{4})$`,
].map(function (patron) {
  return new RegExp(patron);
});

function anioCompleto(texto: string, ahora: number): number {
  if (texto.length === 4) {
    return Number(texto);
  }
  const actual = new Date(ahora).getUTCFullYear();
  const anio = actual - (actual % 100) + Number(texto);
  return anio > actual + 50 ? anio - 100 : anio;
}

function instanteHttp(texto: string, ahora: number): number | undefined {
  for (const patron of FECHAS_HTTP) {
    const partes = patron.exec(texto)?.groups;
    if (partes) {
      const anio = anioCompleto(partes.anio, ahora);
      const mes = MESES.indexOf(partes.mes);
      const dia = Number(partes.dia);
      const fecha = new Date(0);
      fecha.setUTCFullYear(anio, mes, dia);
      if (fecha.getUTCMonth() !== mes || fecha.getUTCDate() !== dia) {
        return undefined;
      }
      return fecha.setUTCHours(
        Number(partes.hora),
        Number(partes.minuto),
        Number(partes.segundo),
        0,
      );
    }
  }
  return undefined;
}

export function segundosDeRetryAfter(
  valor: string | null | undefined,
  ahora = Date.now(),
): number | undefined {
  const texto = (valor ?? '').trim();
  if (/^\d+$/.test(texto)) {
    return Math.min(Number(texto), RETRY_AFTER_REPRESENTABLE_S);
  }
  const instante = instanteHttp(texto, ahora);
  return instante === undefined ? undefined : Math.max(0, Math.ceil((instante - ahora) / 1000));
}

export function plazoDelProveedorMs(segundos: number | undefined): number | null {
  return segundos !== undefined && segundos > 0
    ? Math.ceil(Math.min(segundos, RETRY_AFTER_REPRESENTABLE_S) * 1000)
    : null;
}

const PATRON_DESTINATARIO = /^[^@\s<>"',;]+@[^@\s<>"',;]+$/;

export function esDestinatarioValido(destinatario: string): boolean {
  return (
    destinatario.length >= 3 && destinatario.length <= 254 && PATRON_DESTINATARIO.test(destinatario)
  );
}

export class CorreoNoConfigurado implements CorreoTransaccional {
  readonly ambito: AmbitoCorreo = { tipo: 'instancia', identificador: 'sin_configurar' };

  enviar(): Promise<void> {
    return Promise.reject(new ErrorCorreoTransaccional(MENSAJE_CORREO_NO_CONFIGURADO));
  }
}
