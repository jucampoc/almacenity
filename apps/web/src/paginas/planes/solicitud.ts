import type { ContactoComercial } from '../portada/contenido';
import type { Modalidad } from './calculos';
import type { PlanComercial } from './planes';

export const ASUNTO_SOLICITUD = 'Información sobre los planes de Almacenity';

export interface DatosSolicitud {
  bodega: string;
  nombre: string;
  personas: string;
  mensaje: string;
}

export const SOLICITUD_VACIA: DatosSolicitud = {
  bodega: '',
  nombre: '',
  personas: '',
  mensaje: '',
};

export function redactarSolicitud(
  datos: DatosSolicitud,
  plan: PlanComercial | null,
  modalidad: Modalidad,
): string {
  const personas = datos.personas.trim();
  const mensaje = datos.mensaje.trim();
  return [
    'Hola, quiero información sobre los planes de Almacenity.',
    `Bodega: ${datos.bodega.trim()}`,
    `Nombre: ${datos.nombre.trim()}`,
    `Plan de interés: ${plan ? plan.nombre : 'todavía no lo sé'}`,
    `Forma de pago de interés: ${modalidad}`,
    personas ? `Personas que usarían el sistema: ${personas}` : null,
    mensaje ? `Mensaje: ${mensaje}` : null,
  ]
    .filter(function (linea) {
      return linea !== null;
    })
    .join('\n');
}

export function enlaceDeEnvio(contacto: ContactoComercial, texto: string): string {
  const cuerpo = encodeURIComponent(texto);
  return contacto.canal === 'whatsapp'
    ? `https://wa.me/${contacto.destino.replace(/\D/g, '')}?text=${cuerpo}`
    : `mailto:${contacto.destino}?subject=${encodeURIComponent(ASUNTO_SOLICITUD)}&body=${cuerpo}`;
}
