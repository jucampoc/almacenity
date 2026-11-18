import type { FiltroTransferenciasPendientes } from '@almacenity/tipos';
import { ListarFacturasPorCobrarDto } from './listar-facturas-por-cobrar.dto';

export class ListarTransferenciasPendientesDto
  extends ListarFacturasPorCobrarDto
  implements FiltroTransferenciasPendientes {}
