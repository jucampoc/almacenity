import { Injectable } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';

export interface CambioPedidos {
  empresaId: number;
  creadoPorId: number;
}

@Injectable()
export class EventosPedidos {
  private readonly sujeto = new Subject<CambioPedidos>();

  publicar(cambio: CambioPedidos): void {
    this.sujeto.next(cambio);
  }

  cambios(): Observable<CambioPedidos> {
    return this.sujeto.asObservable();
  }
}
