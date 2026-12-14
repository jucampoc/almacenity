import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  CondicionesRegistroCliente,
  RespuestaSolicitudEnviada,
  SolicitudRegistroCuentaCliente,
  SolicitudVerificarRegistroCliente,
} from '@almacenity/tipos';
import { hashesCoinciden } from '../../plataforma/verificacion-correo/token-verificacion';
import { ActivacionService, type ActivacionRealizada } from '../cuentas/activacion.service';
import { CentralCuentasService, type ContextoCentral } from '../cuentas/central-cuentas.service';
import { CuentasRepository } from '../cuentas/cuentas.repository';
import {
  MENSAJE_TEXTOS_CAMBIARON,
  MENSAJE_TEXTOS_NO_CONFIGURADOS,
} from '../cuentas/mensajes-cuentas';
import { TareasCuentasService } from '../cuentas/tareas-cuentas';
import { TextosLegalesService } from '../cuentas/textos-legales';
import {
  hashearContrasenaCuenta,
  verificarContrasenaCuenta,
} from '../contrasenas/contrasena-cuenta';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import { normalizarCodigoEmpresa } from '../entrada/entrada-central.service';
import {
  LimitesCuentasService,
  type IntentoCuenta,
} from '../limites-cuentas/limites-cuentas.service';
import { RegistroClientesRepository } from './registro-clientes.repository';
import {
  esFormatoCodigoRegistro,
  generarCodigoRegistro,
  hashCodigoRegistro,
  MAXIMO_INTENTOS_CODIGO,
  MENSAJE_CODIGO_NO_VALIDO,
  MENSAJE_PROMOCIONES_CAMBIARON,
  MENSAJE_REGISTRO_SOLICITADO,
  VIGENCIA_CODIGO_REGISTRO_MS,
} from './reglas-registro-clientes';

type Envio = { tipo: 'codigo'; codigo: string } | { tipo: 'aviso' } | null;

type Verificacion = { usuarioId: number; hash: string } | null;

function codigoNoValido(): BadRequestException {
  return new BadRequestException(MENSAJE_CODIGO_NO_VALIDO);
}

@Injectable()
export class RegistroClientesService {
  constructor(
    private readonly central: CentralCuentasService,
    private readonly textosLegales: TextosLegalesService,
    private readonly repositorio: RegistroClientesRepository,
    private readonly cuentas: CuentasRepository,
    private readonly activacion: ActivacionService,
    private readonly limites: LimitesCuentasService,
    private readonly tareas: TareasCuentasService,
    private readonly envio: EnvioEnlacesService,
  ) {}

  condiciones(contexto: ContextoCentral): CondicionesRegistroCliente {
    this.central.exigir(contexto);
    const textos = this.textosLegales.textos;
    if (!textos) {
      throw new ServiceUnavailableException(MENSAJE_TEXTOS_NO_CONFIGURADOS);
    }
    return { textos, promociones: this.textosLegales.promociones };
  }

  async registrar(
    solicitud: SolicitudRegistroCuentaCliente,
    contexto: ContextoCentral,
  ): Promise<RespuestaSolicitudEnviada> {
    this.condiciones(contexto);
    const correo = normalizarCorreoCuenta(solicitud.correo);
    const intento: IntentoCuenta = {
      operacion: 'registro_cliente',
      ip: contexto.ip,
      empresa: normalizarCodigoEmpresa(solicitud.codigoEmpresa),
      correo,
    };
    await this.limites.exigir(intento);
    await this.limites.registrarFallo(intento);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    if (empresa) {
      const emitir = this.emitir.bind(this);
      const nombre = solicitud.nombre.trim();
      const contrasena = solicitud.contrasena;
      this.tareas.lanzar('registro de cliente', function () {
        return emitir(empresa.id, nombre, correo, contrasena);
      });
    }
    return { mensaje: MENSAJE_REGISTRO_SOLICITADO };
  }

  private async emitir(
    empresaId: number,
    nombre: string,
    correo: string,
    contrasena: string,
  ): Promise<void> {
    const contrasenaHash = await hashearContrasenaCuenta(contrasena);
    const repositorio = this.repositorio;
    const envio = await repositorio.enEmpresa<Envio>(empresaId, async function (tx) {
      const existente = await repositorio.bloquearCuentaPorCorreo(tx, empresaId, correo);
      if (existente && (existente.activadaEn !== null || existente.clase !== 'cliente')) {
        return { tipo: 'aviso' };
      }
      let usuarioId: number;
      if (existente) {
        usuarioId = existente.id;
        await repositorio.actualizarPendiente(tx, empresaId, usuarioId, {
          nombre,
          correo,
          contrasenaHash,
        });
        await repositorio.invalidarCodigos(tx, empresaId, usuarioId);
      } else {
        const rolId = await repositorio.rolCliente(tx, empresaId);
        if (rolId === null) {
          return null;
        }
        usuarioId = await repositorio.crearPendiente(tx, empresaId, rolId, {
          nombre,
          correo,
          contrasenaHash,
        });
      }
      const codigo = generarCodigoRegistro();
      await repositorio.crearCodigo(
        tx,
        empresaId,
        usuarioId,
        hashCodigoRegistro(empresaId, usuarioId, codigo),
        VIGENCIA_CODIGO_REGISTRO_MS,
      );
      return { tipo: 'codigo', codigo };
    });
    if (envio?.tipo === 'codigo') {
      await this.envio.enviarCodigoRegistro(correo, envio.codigo);
    } else if (envio?.tipo === 'aviso') {
      await this.envio.avisar('registro_existente', correo);
    }
  }

  private exigirVersiones(solicitud: SolicitudVerificarRegistroCliente): {
    terminos: string;
    aviso: string;
  } {
    const terminos = this.textosLegales.version('terminos');
    const aviso = this.textosLegales.version('aviso_tratamiento');
    if (
      terminos === null ||
      aviso === null ||
      solicitud.aceptaciones.terminos !== terminos ||
      solicitud.aceptaciones.avisoTratamiento !== aviso
    ) {
      throw new ConflictException(MENSAJE_TEXTOS_CAMBIARON);
    }
    if (
      solicitud.promociones !== undefined &&
      solicitud.promociones !== this.textosLegales.promociones?.version
    ) {
      throw new ConflictException(MENSAJE_PROMOCIONES_CAMBIARON);
    }
    return { terminos, aviso };
  }

  async verificar(
    solicitud: SolicitudVerificarRegistroCliente,
    contexto: ContextoCentral,
  ): Promise<ActivacionRealizada> {
    const seguro = this.central.exigir(contexto);
    this.condiciones(contexto);
    const versiones = this.exigirVersiones(solicitud);
    const correo = normalizarCorreoCuenta(solicitud.correo);
    const intento: IntentoCuenta = {
      operacion: 'verificacion_correo',
      ip: contexto.ip,
      empresa: normalizarCodigoEmpresa(solicitud.codigoEmpresa),
      correo,
    };
    await this.limites.exigir(intento);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    if (!empresa || !esFormatoCodigoRegistro(solicitud.codigo)) {
      await this.limites.registrarFallo(intento);
      throw codigoNoValido();
    }
    const repositorio = this.repositorio;
    const cuentas = this.cuentas;
    const verificada = await repositorio.enEmpresa<Verificacion>(empresa.id, async function (tx) {
      const cuenta = await repositorio.bloquearCuentaPorCorreo(tx, empresa.id, correo);
      if (!cuenta || cuenta.activadaEn !== null || cuenta.clase !== 'cliente') {
        return null;
      }
      const pendiente = await repositorio.bloquearCodigoPendiente(tx, empresa.id, cuenta.id);
      if (!pendiente) {
        return null;
      }
      const contrasena = await verificarContrasenaCuenta(
        solicitud.contrasena,
        cuenta.contrasenaHash,
      );
      const coincide = hashesCoinciden(
        pendiente.codigoHash,
        hashCodigoRegistro(empresa.id, cuenta.id, solicitud.codigo),
      );
      if (!pendiente.vigente || !coincide || !contrasena.valida || !cuenta.contrasenaHash) {
        await repositorio.registrarIntentoFallido(
          tx,
          pendiente.id,
          !pendiente.vigente || pendiente.intentos + 1 >= MAXIMO_INTENTOS_CODIGO,
        );
        return null;
      }
      await repositorio.usarCodigo(tx, pendiente.id);
      await repositorio.verificarCorreo(tx, empresa.id, cuenta.id);
      await cuentas.registrarAceptaciones(tx, empresa.id, cuenta.id, [
        { finalidad: 'terminos', version: versiones.terminos },
        { finalidad: 'aviso_tratamiento', version: versiones.aviso },
      ]);
      if (solicitud.promociones !== undefined) {
        await repositorio.autorizarPromociones(tx, empresa.id, cuenta.id, solicitud.promociones);
      }
      if (!(await cuentas.activar(tx, empresa.id, cuenta.id))) {
        throw new Error('No se pudo activar la cuenta de cliente registrada.');
      }
      return { usuarioId: cuenta.id, hash: cuenta.contrasenaHash };
    });
    if (!verificada) {
      await this.limites.registrarFallo(intento);
      throw codigoNoValido();
    }
    await this.limites.registrarExito(intento);
    return this.activacion.continuar(
      { id: empresa.id, codigoEmpresa: empresa.codigoEmpresa },
      verificada.usuarioId,
      false,
      verificada.hash,
      contexto,
      seguro,
    );
  }
}
