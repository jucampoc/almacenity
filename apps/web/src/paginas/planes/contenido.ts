import type { EnlaceSeccion } from '../portada/contenido';
import { ALMACENAMIENTO_EXIGIDO } from './planes';

export const DESCRIPCION_PLANES =
  'Planes de Almacenity para bodegas: pago mensual o anual, límites de cada plan y cómo solicitar información.';

export const ENLACES_PLANES: EnlaceSeccion[] = [
  { destino: '#planes', etiqueta: 'Planes' },
  { destino: '#modalidades', etiqueta: 'Mensual o anual' },
  { destino: '#limites', etiqueta: 'Límites' },
  { destino: '#solicitar', etiqueta: 'Solicitar información' },
];

export interface Condicion {
  pregunta: string;
  respuesta: string;
}

const CONDICION_FOTOS = ALMACENAMIENTO_EXIGIDO
  ? 'No podrás subir más fotos hasta liberar espacio o cambiar de plan. Las que ya tienes se conservan.'
  : 'Todas las fotos de tu empresa comparten el mismo espacio y se comprimen al subirlas. El límite es una propuesta: el sistema todavía no lo aplica.';

export const CONDICIONES: Condicion[] = [
  {
    pregunta: 'Qué cuenta como cuenta del personal',
    respuesta:
      'Cada cuenta activa de tu equipo, incluida la del Administrador. Tus clientes y las invitaciones sin aceptar no cuentan.',
  },
  {
    pregunta: 'Si llegas al límite de cuentas o de productos',
    respuesta:
      'Lo que ya tienes sigue funcionando, pero no podrás agregar ni activar más. Puedes desactivar lo que ya no uses o pedir un cambio de plan.',
  },
  {
    pregunta: 'Si llegas al límite de fotos',
    respuesta: CONDICION_FOTOS,
  },
  {
    pregunta: 'Si superas un límite, ¿hay un cobro adicional?',
    respuesta: 'No. Almacenity no suma cobros automáticos por excedentes.',
  },
  {
    pregunta: 'Cuándo se paga',
    respuesta:
      'Siempre por adelantado: el mensual, al comenzar cada mes; el anual, completo al comenzar el año.',
  },
  {
    pregunta: 'Si pagas el año y quieres terminar antes',
    respuesta: 'Esta condición todavía no está definida. Pregúntala antes de contratar.',
  },
];
