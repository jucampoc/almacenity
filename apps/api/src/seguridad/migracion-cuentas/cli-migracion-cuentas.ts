import { parseArgs } from 'node:util';
import { HttpException } from '@nestjs/common';
import {
  MigracionDetenida,
  type EstadoMigracion,
  type MigracionCuentasService,
} from './migracion-cuentas.service';

export const AYUDA_MIGRACION = `Uso: npm run cuentas:migrar -- <orden> --base <nombre> --empresa <código>

Órdenes:
  preparar   registra la situación de las cuentas y los conteos iniciales; exige --copia <referencia> o --datos-ficticios
  invitar    envía la invitación de 72 horas a las cuentas con correo sin verificar
  comprobar  compara conteos y relaciones con los iniciales
  revertir   anula las invitaciones pendientes y cierra la migración de la empresa

--base debe ser el nombre de la base conectada. Nunca se muestran correos, teléfonos ni enlaces.`;

export const ORDENES = ['preparar', 'invitar', 'comprobar', 'revertir'] as const;
type Orden = (typeof ORDENES)[number];

export interface OpcionesMigracion {
  orden: Orden;
  base: string;
  empresa: string;
  datosFicticios: boolean;
  copiaReferencia: string | null;
}

export function leerOpciones(argumentos: string[]): OpcionesMigracion | null {
  let leidos;
  try {
    leidos = parseArgs({
      args: argumentos,
      allowPositionals: true,
      options: {
        base: { type: 'string' },
        empresa: { type: 'string' },
        copia: { type: 'string' },
        'datos-ficticios': { type: 'boolean' },
      },
    });
  } catch {
    return null;
  }
  const { values, positionals } = leidos;
  const orden = ORDENES.find(function (una) {
    return una === positionals[0];
  });
  if (!orden || positionals.length !== 1 || !values.base || !values.empresa) {
    return null;
  }
  const origen = values.copia !== undefined || values['datos-ficticios'] !== undefined;
  if (origen !== (orden === 'preparar')) {
    return null;
  }
  return {
    orden,
    base: values.base,
    empresa: values.empresa,
    datosFicticios: values['datos-ficticios'] ?? false,
    copiaReferencia: values.copia?.trim() || null,
  };
}

function describir(estado: EstadoMigracion): string[] {
  return [
    `Comprobación: ${estado.correcta ? 'correcta' : 'CON DIFERENCIAS'}`,
    ...(estado.tablasDistintas.length > 0
      ? [`Tablas con diferencias: ${estado.tablasDistintas.join(', ')}`]
      : []),
    ...(estado.perfilesCambiados.length > 0
      ? [`Perfiles con otra cuenta: ${estado.perfilesCambiados.join(', ')}`]
      : []),
    ...Object.entries(estado.situaciones).map(function ([situacion, total]) {
      return `  ${situacion}: ${total}`;
    }),
    `Invitaciones vigentes: ${estado.invitacionesVigentes}`,
    `Cuentas bloqueadas para revisión (id): ${estado.enRevision.join(', ') || 'ninguna'}`,
    `Verificadas sin aceptaciones registradas (id): ${estado.verificadasSinAceptaciones.join(', ') || 'ninguna'}`,
  ];
}

async function ejecutar(
  servicio: MigracionCuentasService,
  opciones: OpcionesMigracion,
): Promise<{ lineas: string[]; correcta: boolean }> {
  if (opciones.orden === 'invitar') {
    const resultado = await servicio.invitar(opciones.empresa);
    return {
      lineas: [
        `Enviadas: ${resultado.enviadas}. Ya invitadas: ${resultado.yaInvitadas}. Restantes: ${resultado.restantes}.`,
        ...(resultado.motivo === 'capacidad'
          ? ['Se alcanzó la capacidad de correos: repite la orden cuando pase la ventana.']
          : []),
        ...(resultado.motivo === 'envio_fallido'
          ? ['Un envío falló y su invitación quedó anulada: revisa el correo y repite la orden.']
          : []),
      ],
      correcta: resultado.motivo === 'completo',
    };
  }
  if (opciones.orden === 'revertir') {
    const { invitacionesAnuladas, estado } = await servicio.revertir(opciones.empresa);
    return {
      lineas: [`Invitaciones anuladas: ${invitacionesAnuladas}`, ...describir(estado)],
      correcta: estado.correcta,
    };
  }
  const estado =
    opciones.orden === 'preparar'
      ? await servicio.preparar(opciones.empresa, {
          datosFicticios: opciones.datosFicticios,
          copiaReferencia: opciones.copiaReferencia,
        })
      : await servicio.comprobar(opciones.empresa);
  return { lineas: describir(estado), correcta: estado.correcta };
}

export async function ejecutarMigracion(
  servicio: MigracionCuentasService,
  opciones: OpcionesMigracion,
  escribir: (linea: string) => void,
): Promise<number> {
  const base = await servicio.baseActual();
  if (base !== opciones.base) {
    escribir('La base conectada no es la indicada en --base: no se hizo nada.');
    return 1;
  }
  try {
    const { lineas, correcta } = await ejecutar(servicio, opciones);
    lineas.forEach(escribir);
    return correcta ? 0 : 2;
  } catch (error) {
    if (error instanceof MigracionDetenida) {
      escribir(`Detenida sin cambios: ${error.message}`);
      return 1;
    }
    if (error instanceof HttpException) {
      escribir(`Detenida: ${error.message} Comprueba el estado antes de repetir.`);
      return 1;
    }
    throw error;
  }
}
