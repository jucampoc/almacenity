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
import { hashearContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import { CodigosCuentaRepository } from '../codigos-cuenta/codigos-cuenta.repository';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { MENSAJE_ENVIO_NO_DISPONIBLE } from '../enlaces/mensajes-enlaces';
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
    private readonly codigos: CodigosCuentaRepository,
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
    if (!this.envio.disponible()) {
      throw new ServiceUnavailableException(MENSAJE_ENVIO_NO_DISPONIBLE);
    }
    return { textos };
  }

  async registrar(
    solicitud: SolicitudRegistroCuentaCliente,
    contexto: ContextoCentral,
  ): Promise<RespuestaSolicitudEnviada> {
    this.condiciones(contexto);
    await this.envio.exigirSinPausa();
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
      this.tareas.lanzar('registro de cliente', function () {
        return emitir(empresa.id, correo);
      });
    }
    return { mensaje: MENSAJE_REGISTRO_SOLICITADO };
  }

  private async emitir(empresaId: number, correo: string): Promise<void> {
    const repositorio = this.repositorio;
    const codigos = this.codigos;
    const venceEn = new Date(Date.now() + VIGENCIA_CODIGO_REGISTRO_MS);
    const envio = await repositorio.enEmpresa<Envio>(empresaId, async function (tx) {
      const existente = await repositorio.bloquearCuentaPorCorreo(tx, empresaId, correo);
      if (existente && (existente.activadaEn !== null || existente.clase !== 'cliente')) {
        return { tipo: 'aviso' };
      }
      let usuarioId: number;
      if (existente) {
        usuarioId = existente.id;
      } else {
        const rolId = await repositorio.rolCliente(tx, empresaId);
        if (rolId === null) {
          return null;
        }
        usuarioId = await repositorio.crearPendiente(tx, empresaId, rolId, correo);
      }
      const codigo = generarCodigoRegistro();
      await codigos.emitir(
        tx,
        empresaId,
        usuarioId,
        'registro_cliente',
        hashCodigoRegistro(empresaId, usuarioId, codigo),
        VIGENCIA_CODIGO_REGISTRO_MS,
      );
      return { tipo: 'codigo', codigo };
    });
    if (envio?.tipo === 'codigo') {
      await this.envio.enviarCodigoRegistro(correo, envio.codigo, venceEn);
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
    const codigos = this.codigos;
    const cuentas = this.cuentas;
    const verificada = await repositorio.enEmpresa<Verificacion>(empresa.id, async function (tx) {
      const cuenta = await repositorio.bloquearCuentaPorCorreo(tx, empresa.id, correo);
      if (!cuenta || cuenta.activadaEn !== null || cuenta.clase !== 'cliente') {
        return null;
      }
      const pendiente = await codigos.bloquearPendiente(
        tx,
        empresa.id,
        cuenta.id,
        'registro_cliente',
      );
      if (!pendiente) {
        return null;
      }
      const coincide = hashesCoinciden(
        pendiente.codigoHash,
        hashCodigoRegistro(empresa.id, cuenta.id, solicitud.codigo),
      );
      if (!pendiente.vigente || !coincide) {
        await codigos.registrarIntentoFallido(
          tx,
          pendiente.id,
          !pendiente.vigente || pendiente.intentos + 1 >= MAXIMO_INTENTOS_CODIGO,
        );
        return null;
      }
      const contrasenaHash = await hashearContrasenaCuenta(solicitud.contrasena);
      await codigos.usar(tx, pendiente.id);
      await repositorio.verificarCorreo(tx, empresa.id, cuenta.id);
      await cuentas.fijarDatosActivacion(
        tx,
        empresa.id,
        cuenta.id,
        solicitud.nombre.trim(),
        contrasenaHash,
      );
      await cuentas.registrarAceptaciones(tx, empresa.id, cuenta.id, [
        { finalidad: 'terminos', version: versiones.terminos },
        { finalidad: 'aviso_tratamiento', version: versiones.aviso },
      ]);
      if (!(await cuentas.activar(tx, empresa.id, cuenta.id))) {
        throw new Error('No se pudo activar la cuenta de cliente registrada.');
      }
      return { usuarioId: cuenta.id, hash: contrasenaHash };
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
