import { Injectable } from '@nestjs/common';
import { disponible } from '../disponibilidad';
import {
  EmpresasPlataformaRepository,
  type EmpresaPlataforma,
} from './empresas-plataforma.repository';

@Injectable()
export class EmpresasPlataformaService {
  constructor(private readonly repositorio: EmpresasPlataformaRepository) {}

  listar(): Promise<EmpresaPlataforma[]> {
    const repositorio = this.repositorio;
    return disponible(function () {
      return repositorio.listar();
    });
  }
}
