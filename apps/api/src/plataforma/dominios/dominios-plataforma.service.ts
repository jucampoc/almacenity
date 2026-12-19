import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CASOS_POR_PAGINA_SOPORTE,
  type DominioEmpresa,
  type DominiosDeEmpresa,
  type PaginaEmpresasDominios,
  type ResultadoDominioEmpresa,
} from '@almacenity/tipos';
import { OrigenCentralService } from '../../seguridad/sesiones/origen-central.service';
import { MENSAJE_PERMISO_PLATAFORMA } from '../autenticacion/mensajes-plataforma';
import { OrigenPlataformaService } from '../autenticacion/origen-plataforma.service';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import { MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE } from '../empresas/empresas-plataforma.service';
import { reautenticacionPendiente } from '../reclamos/respuestas-soporte';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import { generarTokenVerificacion } from '../verificacion-correo/token-verificacion';
import { ConsultaDnsService } from './consulta-dns.service';
import { DominiosPlataformaRepository, type FilaDominio } from './dominios-plataforma.repository';
import { normalizarDominio, perteneceADominio } from './normalizar-dominio';

const PREFIJO_REGISTRO_DNS = '_almacenity-verificacion';
const PREFIJO_VALOR_DNS = 'almacenity-verificacion=';

export const MENSAJE_DOMINIO_INVALIDO =
  'Escribe solo el dominio, por ejemplo empresa.com, sin https://, @ ni rutas.';
export const MENSAJE_DOMINIO_ALMACENITY =
  'Ese dominio es de Almacenity y no puede ser el dominio corporativo de una empresa.';
export const MENSAJE_DOMINIO_YA_VERIFICADO = 'Ese dominio ya está verificado para la empresa.';
export const MENSAJE_DOMINIO_INEXISTENTE = 'El dominio no existe.';
export const MENSAJE_DOMINIO_CAMBIADO =
  'El dominio cambió o su desafío venció. Vuelve a consultarlo.';
export const MENSAJE_DOMINIO_SIN_COINCIDENCIA =
  'El valor todavía no aparece en el DNS. Los cambios pueden tardar en publicarse: revisa el registro TXT e inténtalo más tarde.';
export const MENSAJE_DNS_NO_DISPONIBLE =
  'No se pudo consultar el DNS. El dominio no cambió: inténtalo más tarde.';
export const MENSAJE_DNS_SIN_CONFIGURAR =
  'La consulta al DNS no está configurada, así que no se puede verificar ningún dominio.';
export const MENSAJE_MOTIVO_DOMINIO_INVALIDO = 'Revisa el motivo.';

function fechaIso(fecha: Date | null): string | null {
  return fecha?.toISOString() ?? null;
}

function aDominio(fila: FilaDominio): DominioEmpresa {
  return {
    id: fila.id,
    dominio: fila.dominio,
    estado: fila.estado,
    registroDns: fila.desafio
      ? {
          nombre: `${PREFIJO_REGISTRO_DNS}.${fila.dominio}`,
          valor: `${PREFIJO_VALOR_DNS}${fila.desafio}`,
        }
      : null,
    iniciadoPor: fila.iniciadoPor,
    iniciadoEn: fila.iniciadoEn.toISOString(),
    venceEn: fila.venceEn.toISOString(),
    verificadoPor: fila.verificadoPor,
    verificadoEn: fechaIso(fila.verificadoEn),
    retiradoPor: fila.retiradoPor,
    retiradoEn: fechaIso(fila.retiradoEn),
    motivoRetiro: fila.motivoRetiro,
  };
}

@Injectable()
export class DominiosPlataformaService {
  private readonly propios: string[];

  constructor(
    private readonly repositorio: DominiosPlataformaRepository,
    private readonly dns: ConsultaDnsService,
    configuracion: ConfigService,
    central: OrigenCentralService,
    plataforma: OrigenPlataformaService,
  ) {
    this.propios = [
      configuracion.get<string>('DOMINIO_PUBLICO'),
      ...[central.origen, plataforma.origen].map(function (origen) {
        return origen ? new URL(origen.origen).hostname : undefined;
      }),
    ].flatMap(function (dominio) {
      return normalizarDominio(dominio ?? '') ?? [];
    });
  }

  async empresas(
    sesion: SesionPlataformaActual,
    nombre: string,
    pagina: number,
  ): Promise<PaginaEmpresasDominios> {
    const repositorio = this.repositorio;
    const porPagina = CASOS_POR_PAGINA_SOPORTE;
    const filas = await disponible(function () {
      return repositorio.empresas(
        hashDeIdentificadorSesion(sesion.identificador),
        nombre.normalize('NFC').trim(),
        porPagina,
        (pagina - 1) * porPagina,
      );
    });
    return {
      empresas: filas.map(function ({ id, nombre: empresa, verificados }) {
        return { id, nombre: empresa, verificados };
      }),
      total: filas[0]?.total ?? 0,
      pagina,
      porPagina,
    };
  }

  async deEmpresa(sesion: SesionPlataformaActual, empresaId: number): Promise<DominiosDeEmpresa> {
    const repositorio = this.repositorio;
    const nombre = await disponible(function () {
      return repositorio.nombreEmpresa(empresaId);
    });
    if (nombre === null) {
      throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
    }
    const filas = await disponible(function () {
      return repositorio.dominios(hashDeIdentificadorSesion(sesion.identificador), empresaId);
    });
    return {
      id: empresaId,
      nombre,
      consultaDisponible: this.dns.disponible(),
      dominios: filas.map(aDominio),
    };
  }

  async iniciar(
    sesion: SesionPlataformaActual,
    empresaId: number,
    texto: string,
  ): Promise<ResultadoDominioEmpresa> {
    const dominio = normalizarDominio(texto);
    if (!dominio) {
      throw new BadRequestException(MENSAJE_DOMINIO_INVALIDO);
    }
    const esPropio = this.propios.some(function (propio) {
      return perteneceADominio(dominio, propio);
    });
    if (esPropio) {
      throw new BadRequestException(MENSAJE_DOMINIO_ALMACENITY);
    }
    const repositorio = this.repositorio;
    const iniciado = await disponible(function () {
      return repositorio.iniciar(
        hashDeIdentificadorSesion(sesion.identificador),
        empresaId,
        dominio,
        generarTokenVerificacion(),
      );
    });
    switch (iniciado?.resultado) {
      case 'iniciado':
        return { id: iniciado.id as number, estado: 'pendiente' };
      case 'invalido':
        throw new BadRequestException(MENSAJE_DOMINIO_INVALIDO);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE);
      case 'ya_verificado':
        throw new ConflictException(MENSAJE_DOMINIO_YA_VERIFICADO);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  async verificar(sesion: SesionPlataformaActual, id: number): Promise<ResultadoDominioEmpresa> {
    if (!this.dns.disponible()) {
      throw new ServiceUnavailableException(MENSAJE_DNS_SIN_CONFIGURAR);
    }
    const repositorio = this.repositorio;
    const hash = hashDeIdentificadorSesion(sesion.identificador);
    const registro = await disponible(function () {
      return repositorio.porVerificar(hash, id);
    });
    if (!registro) {
      throw new NotFoundException(MENSAJE_DOMINIO_INEXISTENTE);
    }
    if (registro.estado !== 'pendiente') {
      throw new ConflictException(MENSAJE_DOMINIO_CAMBIADO);
    }
    const publicados = await this.publicados(registro.dominio);
    const resultado = await disponible(function () {
      return repositorio.verificar(hash, id, publicados);
    });
    switch (resultado) {
      case 'verificado':
        return { id, estado: 'verificado' };
      case 'sin_coincidencia':
        throw new ConflictException(MENSAJE_DOMINIO_SIN_COINCIDENCIA);
      case 'estado':
        throw new ConflictException(MENSAJE_DOMINIO_CAMBIADO);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_DOMINIO_INEXISTENTE);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }

  private async publicados(dominio: string): Promise<string[]> {
    try {
      const textos = await this.dns.textosEnTodos(`${PREFIJO_REGISTRO_DNS}.${dominio}`);
      return textos.filter(function (texto) {
        return texto.startsWith(PREFIJO_VALOR_DNS);
      });
    } catch {
      throw new ServiceUnavailableException(MENSAJE_DNS_NO_DISPONIBLE);
    }
  }

  async retirar(
    sesion: SesionPlataformaActual,
    id: number,
    motivo: string,
  ): Promise<ResultadoDominioEmpresa> {
    const repositorio = this.repositorio;
    const resultado = await disponible(function () {
      return repositorio.retirar(
        hashDeIdentificadorSesion(sesion.identificador),
        id,
        motivo.normalize('NFC').trim(),
      );
    });
    switch (resultado) {
      case 'retirado':
        return { id, estado: 'retirado' };
      case 'reautenticacion':
        throw reautenticacionPendiente();
      case 'invalido':
        throw new BadRequestException(MENSAJE_MOTIVO_DOMINIO_INVALIDO);
      case 'inexistente':
        throw new NotFoundException(MENSAJE_DOMINIO_INEXISTENTE);
      case 'estado':
        throw new ConflictException(MENSAJE_DOMINIO_CAMBIADO);
      default:
        throw new ForbiddenException(MENSAJE_PERMISO_PLATAFORMA);
    }
  }
}
