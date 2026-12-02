import { ReglasTelefono } from '../../../seguridad/dto/reglas-datos';

export class InvitarDuenoDto {
  @ReglasTelefono()
  telefono: string;
}
