import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  RUTA_CONFIRMAR_REGISTRO,
  type CondicionesRegistroCliente,
  type RespuestaSolicitudEnviada,
  type SolicitudRegistroCuentaCliente,
  type SolicitudVerificarRegistroCliente,
} from '@almacenity/tipos';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import { ActivacionService, type ActivacionRealizada } from '../cuentas/activacion.service';
import { CentralCuentasService, type ContextoCentral } from '../cuentas/central-cuentas.service';
import { CuentasRepository, type EmpresaDeEnlace } from '../cuentas/cuentas.repository';
import {
  MENSAJE_TEXTOS_CAMBIARON,
  MENSAJE_TEXTOS_NO_CONFIGURADOS,
} from '../cuentas/mensajes-cuentas';
import { TareasCuentasService } from '../cuentas/tareas-cuentas';
import { TextosLegalesService } from '../cuentas/textos-legales';
import { hashearContrasenaCuenta } from '../contrasenas/contrasena-cuenta';
import { EnlacesCuentaService, type EnlaceEmitido } from '../enlaces/enlaces-cuenta.service';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import { MENSAJE_ENLACE_NO_VALIDO, MENSAJE_ENVIO_NO_DISPONIBLE } from '../enlaces/mensajes-enlaces';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import { normalizarCodigoEmpresa } from '../entrada/entrada-central.service';
import {
  LimitesCuentasService,
  type IntentoCuenta,
} from '../limites-cuentas/limites-cuentas.service';
import { RegistroClientesRepository } from './registro-clientes.repository';
import { MENSAJE_REGISTRO_SOLICITADO } from './reglas-registro-clientes';

const PROPOSITO: PropositoEnlaceCuenta = 'registro_cliente';

type AvisoRegistro = 'registro_existente' | 'direccion_no_disponible';
type Verificacion = { usuarioId: number; hash: string } | null;

function enlaceNoValido(): BadRequestException {
  return new BadRequestException(MENSAJE_ENLACE_NO_VALIDO);
}

@Injectable()
export class RegistroClientesService {
  constructor(
    private readonly central: CentralCuentasService,
    private readonly textosLegales: TextosLegalesService,
    private readonly repositorio: RegistroClientesRepository,
    private readonly enlaces: EnlacesCuentaService,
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
    await this.limites.registrarSolicitud(
      {
        operacion: 'registro_cliente',
        ip: contexto.ip,
        empresa: normalizarCodigoEmpresa(solicitud.codigoEmpresa),
        correo,
      },
      true,
    );
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    if (empresa) {
      const emitir = this.emitir.bind(this);
      this.tareas.lanzar('registro de cliente', function () {
        return emitir(empresa, correo);
      });
    }
    return { mensaje: MENSAJE_REGISTRO_SOLICITADO };
  }

  private async emitir(empresa: EmpresaDeEnlace, correo: string): Promise<void> {
    const repositorio = this.repositorio;
    const enlaces = this.enlaces;
    const empresaId = empresa.id;
    const emision = await repositorio.enEmpresa<EnlaceEmitido | AvisoRegistro | null>(
      empresaId,
      async function (tx) {
        const existente = await repositorio.bloquearCuentaPorCorreo(tx, empresaId, correo);
        if (existente && (existente.activadaEn !== null || existente.clase !== 'cliente')) {
          return 'registro_existente';
        }
        let usuarioId: number;
        if (existente) {
          usuarioId = existente.id;
        } else if (await repositorio.correoOcupado(tx, empresaId, correo)) {
          return 'direccion_no_disponible';
        } else {
          const rolId = await repositorio.rolCliente(tx, empresaId);
          if (rolId === null) {
            return null;
          }
          usuarioId = await repositorio.crearPendiente(tx, empresaId, rolId, correo);
        }
        return enlaces.emitir({ empresaId, usuarioId, proposito: PROPOSITO }, tx);
      },
    );
    if (typeof emision === 'string') {
      await this.envio.avisar(emision, correo);
    } else if (emision) {
      await this.envio.enviar({
        proposito: PROPOSITO,
        destinatario: emision.correo,
        base: this.central.baseEnlace(RUTA_CONFIRMAR_REGISTRO, empresa.codigoEmpresa),
        token: emision.token,
        venceEn: emision.venceEn,
      });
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
    const anonimo: IntentoCuenta = {
      operacion: 'verificacion_correo',
      ip: contexto.ip,
      empresa: normalizarCodigoEmpresa(solicitud.codigoEmpresa),
      correo: null,
    };
    await this.limites.exigir(anonimo);
    const empresa = await this.central.empresa(solicitud.codigoEmpresa);
    const correo = empresa
      ? await this.enlaces.destinatario(empresa.id, PROPOSITO, solicitud.token)
      : null;
    if (!empresa || correo === null) {
      await this.limites.registrarFallo(anonimo);
      throw enlaceNoValido();
    }
    const intento: IntentoCuenta = { ...anonimo, correo };
    await this.limites.exigir(intento);
    const contrasenaHash = await hashearContrasenaCuenta(solicitud.contrasena);
    const enlaces = this.enlaces;
    const cuentas = this.cuentas;
    const verificada = await this.repositorio.enEmpresa<Verificacion>(
      empresa.id,
      async function (tx) {
        const consumido = await enlaces.consumir(
          { empresaId: empresa.id, proposito: PROPOSITO, token: solicitud.token },
          tx,
        );
        if (!consumido) {
          return null;
        }
        const { usuarioId } = consumido;
        await cuentas.fijarDatosActivacion(
          tx,
          empresa.id,
          usuarioId,
          solicitud.nombre.trim(),
          contrasenaHash,
          false,
        );
        await cuentas.registrarAceptaciones(tx, empresa.id, usuarioId, [
          { finalidad: 'terminos', version: versiones.terminos },
          { finalidad: 'aviso_tratamiento', version: versiones.aviso },
        ]);
        if (!(await cuentas.activar(tx, empresa.id, usuarioId))) {
          throw new Error('No se pudo activar la cuenta de cliente registrada.');
        }
        return { usuarioId, hash: contrasenaHash };
      },
    );
    if (!verificada) {
      await this.limites.registrarFallo(intento);
      throw enlaceNoValido();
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
