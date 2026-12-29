import {
  BadRequestException,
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
  ResultadoCompraTienda,
  SolicitudConsumirTraspaso,
  SolicitudPerfilCompra,
  SolicitudTraspasoCompra,
  TraspasoCompraConsumido,
  TraspasoCompraEmitido,
  VarianteCarrito,
} from '@almacenity/tipos';
import { conRechazoRegistrado } from '../../comun/clientes/telefono-cliente';
import { estadoCompraCentral } from '../../comun/configuracion/compra-central';
import type { EmpresaPublica } from '../../comun/empresa-publica/empresa-publica.repository';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { CatalogoService } from '../../inventario/catalogo/catalogo.service';
import { MayoristaService } from '../../inventario/mayorista/mayorista.service';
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
import { normalizarCorreoCuenta } from '../../seguridad/enlaces/vigencias-enlaces';
import { PromocionesService } from '../../seguridad/promociones/promociones.service';
import { ClientesRepository } from '../clientes/clientes.repository';
import { exigirTelefonoDisponible } from '../clientes/clientes.service';
import { CompraRepository, type PerfilDeCuenta } from './compra.repository';
import {
  MENSAJE_COMPRA_CENTRAL_NO_DISPONIBLE,
  MENSAJE_PEDIDO_INEXISTENTE,
  MENSAJE_PERFIL_INACTIVO,
  MENSAJE_RESULTADO_NO_VALIDO,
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
    correoContacto: perfil.correoContacto,
    correoContactoVerificado: perfil.correoContactoVerificadoEn !== null,
    activo: perfil.activo,
  };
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
    private readonly promociones: PromocionesService,
    private readonly configuracion: ConfigService,
    private readonly mayorista: MayoristaService,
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
    if (
      !origen ||
      !empresa.codigoEmpresa ||
      estadoCompraCentral(this.configuracion, empresa) !== 'disponible'
    ) {
      throw new ServiceUnavailableException(MENSAJE_COMPRA_CENTRAL_NO_DISPONIBLE);
    }
    if (solicitud.codigoMayorista) {
      await this.mayorista.exigir(empresa.id, solicitud.codigoMayorista);
    }
    const token = generarTokenVerificacion();
    const lineas = solicitud.lineas.map(function (linea) {
      return { varianteId: linea.varianteId, cantidad: linea.cantidad };
    });
    const venceEn = await this.repositorio.crearTraspaso(
      empresa.id,
      calcularHashToken(token),
      lineas,
      solicitud.codigoMayorista ?? null,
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
    const traspaso =
      empresa && esFormatoDeToken(solicitud.token)
        ? await this.repositorio.consumirTraspaso(empresa.id, calcularHashToken(solicitud.token))
        : null;
    if (!empresa || !traspaso) {
      throw new BadRequestException(MENSAJE_TRASPASO_NO_VALIDO);
    }
    return {
      codigoEmpresa: empresa.codigoEmpresa,
      lineas: traspaso.lineas,
      codigoMayorista: traspaso.codigoMayorista,
    };
  }

  async variantes(
    codigoEmpresa: string,
    ids: number[],
    codigoMayorista: string | undefined,
    contexto: ContextoCentral,
  ): Promise<VarianteCarrito[]> {
    this.central.exigir(contexto);
    const empresa = await this.central.empresa(codigoEmpresa);
    if (!empresa) {
      throw new NotFoundException(MENSAJE_COMPRA_CENTRAL_NO_DISPONIBLE);
    }
    const regla = codigoMayorista
      ? await this.mayorista.exigir(empresa.id, codigoMayorista)
      : undefined;
    return this.catalogo.listarVariantes(empresa.id, ids, regla);
  }

  private estadoPerfil(perfil: PerfilDeCuenta | null): EstadoPerfilCompra {
    return {
      perfil: perfil ? aPerfil(perfil) : null,
      promociones: this.promociones.texto(),
    };
  }

  async perfil(usuario: UsuarioAutenticado): Promise<EstadoPerfilCompra> {
    this.exigirCliente(usuario);
    const repositorio = this.repositorio;
    return this.estadoPerfil(
      await repositorio.enEmpresa(function (tx) {
        return repositorio.perfilDeCuenta(tx, usuario.sub, false);
      }),
    );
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
    if (solicitud.promociones !== undefined) {
      this.promociones.exigirVersion(solicitud.promociones);
    }
    const datos = {
      nombre,
      direccion,
      telefono: solicitud.telefono ? digitosDe(solicitud.telefono) : null,
      correoContacto: solicitud.correoContacto
        ? normalizarCorreoCuenta(solicitud.correoContacto)
        : solicitud.correoContacto,
    };
    const repositorio = this.repositorio;
    const clientes = this.clientes;
    const promociones = this.promociones;
    const perfil = await conRechazoRegistrado(
      'compra',
      usuario.sub,
      function (rechazo) {
        return clientes.registrarRechazoTelefono(rechazo);
      },
      function () {
        return repositorio.enEmpresa(async function (tx) {
          if (!(await repositorio.bloquearCuentaCliente(tx, usuario.sub))) {
            throw new ForbiddenException(MENSAJE_COMPRA_SOLO_CLIENTES);
          }
          const actual = await repositorio.perfilDeCuenta(tx, usuario.sub, true);
          if (actual && !actual.activo) {
            throw new ForbiddenException(MENSAJE_PERFIL_INACTIVO);
          }
          if (datos.telefono && datos.telefono !== digitosDe(actual?.telefono ?? '')) {
            await exigirTelefonoDisponible(clientes, tx, datos.telefono, actual?.id ?? null);
          }
          const guardado = actual
            ? await repositorio.actualizarPerfil(
                tx,
                usuario.empresaId,
                actual.id,
                usuario.sub,
                datos,
              )
            : await repositorio.crearPerfil(tx, usuario.empresaId, usuario.sub, datos);
          if (solicitud.promociones !== undefined) {
            await promociones.autorizarPerfil(tx, usuario, guardado.id, solicitud.promociones);
          }
          return guardado;
        });
      },
    );
    return this.estadoPerfil(perfil);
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
      mayorista: pedido.mayorista,
    };
  }
}
