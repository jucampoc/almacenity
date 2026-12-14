import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CodigoResultadoEmitido,
  EstadoPerfilCompra,
  PerfilCompra,
  RespuestaSolicitudEnviada,
  ResultadoCompraTienda,
  SolicitudConsumirTraspaso,
  SolicitudPerfilCompra,
  SolicitudReclamoPerfil,
  SolicitudTraspasoCompra,
  TraspasoCompraConsumido,
  TraspasoCompraEmitido,
  VarianteCarrito,
} from '@almacenity/tipos';
import type { EmpresaPublica } from '../../comun/empresa-publica/empresa-publica.repository';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { CatalogoService } from '../../inventario/catalogo/catalogo.service';
import {
  calcularHashToken,
  esFormatoDeToken,
  generarTokenVerificacion,
} from '../../plataforma/verificacion-correo/token-verificacion';
import {
  CentralCuentasService,
  type ContextoCentral,
} from '../../seguridad/cuentas/central-cuentas.service';
import { MENSAJES_USUARIO } from '../../seguridad/dto/mensajes-usuario';
import { OrigenCentralService } from '../../seguridad/sesiones/origen-central.service';
import { ClientesRepository } from '../clientes/clientes.repository';
import { CompraRepository, type CandidatoReclamo, type PerfilDeCuenta } from './compra.repository';
import {
  MENSAJE_COMPRA_CENTRAL_NO_DISPONIBLE,
  MENSAJE_PEDIDO_INEXISTENTE,
  MENSAJE_PERFIL_INACTIVO,
  MENSAJE_RECLAMO_REGISTRADO,
  MENSAJE_RESULTADO_NO_VALIDO,
  MENSAJE_TELEFONO_EN_OTRO_PERFIL,
  MENSAJE_TRASPASO_NO_VALIDO,
  urlDeCompraCentral,
  urlDeResultado,
  urlDeTienda,
  VIGENCIA_CODIGO_RESULTADO_MS,
  VIGENCIA_TRASPASO_MS,
} from './reglas-compra';

export const MENSAJE_COMPRA_SOLO_CLIENTES = 'Esta función es solo para cuentas de clientes.';

function digitosDe(texto: string): string {
  return texto.replace(/\D/g, '');
}

function aPerfil(perfil: PerfilDeCuenta): PerfilCompra {
  return {
    nombre: perfil.nombre,
    telefono: perfil.telefono,
    direccion: perfil.direccion,
    activo: perfil.activo,
  };
}

export function motivoDeReclamo(
  candidatos: CandidatoReclamo[],
): 'contacto_no_verificable' | 'conflicto' | 'sin_coincidencia' {
  if (candidatos.length === 0) {
    return 'sin_coincidencia';
  }
  if (candidatos.length > 1 || candidatos[0].usuarioId !== null) {
    return 'conflicto';
  }
  return 'contacto_no_verificable';
}

@Injectable()
export class CompraService {
  private readonly dominio: string;

  constructor(
    private readonly repositorio: CompraRepository,
    private readonly clientes: ClientesRepository,
    private readonly central: CentralCuentasService,
    private readonly origenes: OrigenCentralService,
    private readonly catalogo: CatalogoService,
    configuracion: ConfigService,
  ) {
    this.dominio = (configuracion.get<string>('DOMINIO_PUBLICO') ?? '')
      .trim()
      .toLowerCase()
      .replace(/\.$/, '');
  }

  private exigirCliente(usuario: UsuarioAutenticado): void {
    if (usuario.clase !== 'cliente') {
      throw new ForbiddenException(MENSAJE_COMPRA_SOLO_CLIENTES);
    }
  }

  async emitirTraspaso(
    empresa: EmpresaPublica,
    solicitud: SolicitudTraspasoCompra,
  ): Promise<TraspasoCompraEmitido> {
    const origen = this.origenes.origen;
    if (!origen || !empresa.codigoEmpresa || empresa.estadoOperativo !== 'activa') {
      throw new ServiceUnavailableException(MENSAJE_COMPRA_CENTRAL_NO_DISPONIBLE);
    }
    const token = generarTokenVerificacion();
    const lineas = solicitud.lineas.map(function (linea) {
      return { varianteId: linea.varianteId, cantidad: linea.cantidad };
    });
    const venceEn = await this.repositorio.crearTraspaso(
      empresa.id,
      calcularHashToken(token),
      lineas,
      VIGENCIA_TRASPASO_MS,
    );
    return {
      url: urlDeCompraCentral(origen.origen, empresa.codigoEmpresa, token),
      venceEn: venceEn.toISOString(),
    };
  }

  async consumirTraspaso(
    solicitud: SolicitudConsumirTraspaso,
    contexto: ContextoCentral,
  ): Promise<TraspasoCompraConsumido> {
    this.central.exigir(contexto);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    const lineas =
      empresa && esFormatoDeToken(solicitud.token)
        ? await this.repositorio.consumirTraspaso(empresa.id, calcularHashToken(solicitud.token))
        : null;
    if (!empresa || !lineas) {
      throw new BadRequestException(MENSAJE_TRASPASO_NO_VALIDO);
    }
    return { codigoEmpresa: empresa.codigoEmpresa, lineas };
  }

  async variantes(
    codigoEmpresa: string,
    ids: number[],
    contexto: ContextoCentral,
  ): Promise<VarianteCarrito[]> {
    this.central.exigir(contexto);
    const empresa = await this.central.empresa(codigoEmpresa);
    if (!empresa) {
      throw new NotFoundException(MENSAJE_COMPRA_CENTRAL_NO_DISPONIBLE);
    }
    return this.catalogo.listarVariantes(empresa.id, ids);
  }

  async perfil(usuario: UsuarioAutenticado): Promise<EstadoPerfilCompra> {
    this.exigirCliente(usuario);
    const repositorio = this.repositorio;
    const perfil = await repositorio.enEmpresa(function (tx) {
      return repositorio.perfilDeCuenta(tx, usuario.sub, false);
    });
    return { perfil: perfil ? aPerfil(perfil) : null };
  }

  async guardarPerfil(
    usuario: UsuarioAutenticado,
    solicitud: SolicitudPerfilCompra,
  ): Promise<EstadoPerfilCompra> {
    this.exigirCliente(usuario);
    const nombre = solicitud.nombre.trim();
    const direccion = solicitud.direccion.trim();
    if (!nombre) {
      throw new BadRequestException([MENSAJES_USUARIO.nombreObligatorio]);
    }
    if (!direccion) {
      throw new BadRequestException([MENSAJES_USUARIO.direccionObligatoria]);
    }
    const telefono = solicitud.telefono ? digitosDe(solicitud.telefono) : null;
    const repositorio = this.repositorio;
    const clientes = this.clientes;
    const perfil = await repositorio.enEmpresa(async function (tx) {
      const actual = await repositorio.perfilDeCuenta(tx, usuario.sub, true);
      if (actual && !actual.activo) {
        throw new ForbiddenException(MENSAJE_PERFIL_INACTIVO);
      }
      if (telefono && telefono !== digitosDe(actual?.telefono ?? '')) {
        await clientes.bloquearTelefono(tx, telefono);
        const otro = await clientes.buscarActivoPorTelefono(tx, telefono);
        const clase = await clientes.buscarClasePorTelefono(tx, telefono);
        if ((otro && otro.id !== actual?.id) || (clase !== null && clase !== 'cliente')) {
          throw new ConflictException(MENSAJE_TELEFONO_EN_OTRO_PERFIL);
        }
      }
      const datos = { nombre, direccion, telefono };
      return actual
        ? repositorio.actualizarPerfil(tx, actual.id, datos)
        : repositorio.crearPerfil(tx, usuario.empresaId, usuario.sub, datos);
    });
    return { perfil: aPerfil(perfil) };
  }

  async reclamar(
    usuario: UsuarioAutenticado,
    solicitud: SolicitudReclamoPerfil,
  ): Promise<RespuestaSolicitudEnviada> {
    this.exigirCliente(usuario);
    const telefono = digitosDe(solicitud.telefono);
    const repositorio = this.repositorio;
    await repositorio.enEmpresa(async function (tx) {
      const candidatos = await repositorio.candidatosDeReclamo(tx, usuario.sub, telefono);
      await repositorio.registrarReclamo(tx, usuario.empresaId, {
        usuarioId: usuario.sub,
        clienteId: candidatos[0]?.id ?? null,
        telefono,
        motivo: motivoDeReclamo(candidatos),
      });
    });
    return { mensaje: MENSAJE_RECLAMO_REGISTRADO };
  }

  async emitirResultado(
    usuario: UsuarioAutenticado,
    numero: number,
  ): Promise<CodigoResultadoEmitido> {
    this.exigirCliente(usuario);
    const origen = this.origenes.origen;
    const tienda = await this.repositorio.tiendaDeEmpresa(usuario.empresaId);
    const destino =
      origen && tienda && tienda.activa && tienda.estadoOperativo === 'activa'
        ? urlDeTienda(origen.origen, this.dominio, tienda.subdominio)
        : null;
    const repositorio = this.repositorio;
    const emitido = await repositorio.enEmpresa(async function (tx) {
      const pedido = await repositorio.pedidoDelCliente(tx, usuario.sub, numero);
      if (!pedido) {
        throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
      }
      if (!destino) {
        return null;
      }
      const codigo = generarTokenVerificacion();
      const venceEn = await repositorio.emitirCodigoResultado(
        tx,
        usuario.empresaId,
        pedido.id,
        usuario.sub,
        calcularHashToken(codigo),
        VIGENCIA_CODIGO_RESULTADO_MS,
      );
      return { url: urlDeResultado(destino, codigo), venceEn: venceEn.toISOString() };
    });
    return emitido ?? { url: null, venceEn: null };
  }

  async consumirResultado(empresa: EmpresaPublica, codigo: string): Promise<ResultadoCompraTienda> {
    const pedido = esFormatoDeToken(codigo)
      ? await this.repositorio.consumirCodigoResultado(empresa.id, calcularHashToken(codigo))
      : null;
    if (!pedido) {
      throw new BadRequestException(MENSAJE_RESULTADO_NO_VALIDO);
    }
    return {
      numero: pedido.numero,
      estado: pedido.estado,
      total: Number(pedido.total),
      lineas: pedido.lineas,
    };
  }
}
