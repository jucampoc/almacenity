import type { SolicitudRenombrarCategoria } from '@almacenity/tipos';
import { CrearCategoriaDto } from './crear-categoria.dto';

export class RenombrarCategoriaDto
  extends CrearCategoriaDto
  implements SolicitudRenombrarCategoria {}
