import type { TipoAvisoSuscripcion } from '@almacenity/tipos';
import type { MensajeTransaccional } from '../../comun/correo/correo-transaccional';
import type { AvisoSuscripcionTomado } from './avisos-suscripcion.repository';

const PESOS = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

type DatosAviso = Pick<
  AvisoSuscripcionTomado,
  'empresa' | 'periodoDesde' | 'periodoHasta' | 'graciaHasta' | 'montoCop'
>;

function dia(fecha: string): string {
  const [anio, mes, numero] = fecha.split('-').map(Number);
  return `${numero}/${mes}/${anio}`;
}

const PLANTILLAS: Record<
  TipoAvisoSuscripcion,
  { asunto: string; texto: (aviso: DatosAviso) => string }
> = {
  vencimiento: {
    asunto: 'Hoy vence el pago de tu suscripción a Almacenity',
    texto: function (aviso) {
      return `Hoy, ${dia(aviso.periodoDesde)}, vence el pago del periodo que empieza hoy en la suscripción de ${aviso.empresa}. Si no se registra, empieza un plazo de gracia que termina el ${dia(aviso.graciaHasta)}.`;
    },
  },
  inicio_gracia: {
    asunto: 'La suscripción de tu empresa a Almacenity está en plazo de gracia',
    texto: function (aviso) {
      return `El pago de la suscripción de ${aviso.empresa} venció el ${dia(aviso.periodoDesde)} y no está registrado. La empresa sigue funcionando durante el plazo de gracia, que termina el ${dia(aviso.graciaHasta)}. Si para entonces no se registra el pago, el servicio se suspende.`;
    },
  },
  fin_gracia: {
    asunto: 'Hoy termina el plazo de gracia de tu suscripción a Almacenity',
    texto: function (aviso) {
      return `Hoy, ${dia(aviso.graciaHasta)}, es el último día de gracia para el pago de la suscripción de ${aviso.empresa}, que venció el ${dia(aviso.periodoDesde)}. Si no se registra hoy, el servicio se suspende.`;
    },
  },
  suspension: {
    asunto: 'El servicio de tu empresa en Almacenity se suspendió por falta de pago',
    texto: function (aviso) {
      return `El servicio de ${aviso.empresa} se suspendió porque no está registrado el pago que venció el ${dia(aviso.periodoDesde)}. No se borró ningún dato. Como Administrador puedes entrar a consultar, sin hacer cambios. El catálogo sigue visible, pero no recibe pedidos. El servicio se reactiva cuando se registre el pago.`;
    },
  },
  pago_confirmado: {
    asunto: 'Se registró el pago de tu suscripción a Almacenity',
    texto: function (aviso) {
      return `Se registró el pago de ${PESOS.format(aviso.montoCop ?? 0)} de la suscripción de ${aviso.empresa}. Cubre del ${dia(aviso.periodoDesde)} al ${dia(aviso.periodoHasta ?? aviso.periodoDesde)}.`;
    },
  },
};

export function componerAvisoSuscripcion(
  aviso: DatosAviso & Pick<AvisoSuscripcionTomado, 'tipo' | 'correo' | 'identificador'>,
): MensajeTransaccional {
  const plantilla = PLANTILLAS[aviso.tipo];
  return {
    destinatario: aviso.correo,
    asunto: plantilla.asunto,
    texto: ['Hola:', '', plantilla.texto(aviso)].join('\n'),
    claveIdempotencia: aviso.identificador,
  };
}
