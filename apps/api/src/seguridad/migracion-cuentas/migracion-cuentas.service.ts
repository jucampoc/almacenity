import { Injectable } from '@nestjs/common';
import { RUTA_ACTIVAR_CUENTA } from '@almacenity/tipos';
import type {
  MomentoComprobacionMigracion,
  SituacionCuentaMigracion,
} from '../../generated/prisma/client';
import { CentralCuentasService } from '../cuentas/central-cuentas.service';
import { TextosLegalesService } from '../cuentas/textos-legales';
import { EnlaceNoEmitido, EnlacesCuentaService } from '../enlaces/enlaces-cuenta.service';
import { EnvioEnlacesService } from '../enlaces/envio-enlaces.service';
import {
  DemasiadosIntentosEnlace,
  LimitesEnlacesService,
} from '../enlaces/limites-enlaces.service';
import { normalizarCorreoCuenta, PROPOSITO_MIGRACION } from '../enlaces/vigencias-enlaces';
import type { Transaccion } from '../seguridad.repository';
import {
  MigracionCuentasRepository,
  type EmpresaPorMigrar,
  type MigracionRegistrada,
  type OrigenDatos,
} from './migracion-cuentas.repository';
import {
  contarSituaciones,
  SITUACIONES_EN_REVISION,
  situacionDe,
  tablasDistintas,
} from './reglas-migracion-cuentas';

export class MigracionDetenida extends Error {}

export const MENSAJE_EMPRESA_NO_MIGRABLE =
  'No hay una empresa con ese código. Si la empresa no tiene código, un operador debe asignarlo antes (D153).';
export const MENSAJE_EMPRESA_SUSPENDIDA =
  'La empresa está suspendida o inactiva: sus cuentas no pueden entrar por el acceso central.';
export const MENSAJE_MIGRACION_EN_CURSO = 'Esta empresa ya tiene una migración en curso.';
export const MENSAJE_SIN_MIGRACION = 'Esta empresa no tiene una migración en curso.';
export const MENSAJE_ORIGEN_DATOS =
  'Indica la referencia de una copia restaurable y probada, o declara que los datos son ficticios (D214).';
export const MENSAJE_CENTRAL_SIN_CONFIGURAR = 'Falta configurar CENTRAL_ORIGEN.';
export const MENSAJE_TEXTOS_SIN_CONFIGURAR =
  'Faltan los textos legales: nadie podría aceptar la invitación (D138, D140, D150).';
export const MENSAJE_CORREO_SIN_CONFIGURAR = 'No hay un canal de correo configurado.';

export interface EstadoMigracion {
  correcta: boolean;
  tablasDistintas: string[];
  perfilesCambiados: number[];
  situaciones: Record<SituacionCuentaMigracion, number>;
  enRevision: number[];
  verificadasSinAceptaciones: number[];
  invitacionesVigentes: number;
}

export interface ResultadoInvitaciones {
  enviadas: number;
  yaInvitadas: number;
  restantes: number;
  motivo: 'completo' | 'capacidad' | 'envio_fallido';
}

export interface ResultadoReversion {
  invitacionesAnuladas: number;
  estado: EstadoMigracion;
}

@Injectable()
export class MigracionCuentasService {
  constructor(
    private readonly repositorio: MigracionCuentasRepository,
    private readonly enlaces: EnlacesCuentaService,
    private readonly envio: EnvioEnlacesService,
    private readonly limites: LimitesEnlacesService,
    private readonly central: CentralCuentasService,
    private readonly textos: TextosLegalesService,
  ) {}

  baseActual(): Promise<string> {
    return this.repositorio.baseActual();
  }

  private async empresa(codigo: string): Promise<EmpresaPorMigrar> {
    const empresa = await this.repositorio.empresa(codigo.trim().toLowerCase());
    if (!empresa) {
      throw new MigracionDetenida(MENSAJE_EMPRESA_NO_MIGRABLE);
    }
    return empresa;
  }

  private async exigirEnCurso(tx: Transaccion, empresaId: number): Promise<MigracionRegistrada> {
    const migracion = await this.repositorio.ultima(tx, empresaId);
    if (migracion?.estado !== 'en_curso') {
      throw new MigracionDetenida(MENSAJE_SIN_MIGRACION);
    }
    return migracion;
  }

  private async comprobarEn(
    tx: Transaccion,
    empresaId: number,
    migracion: MigracionRegistrada,
    momento: MomentoComprobacionMigracion,
  ): Promise<EstadoMigracion> {
    const repositorio = this.repositorio;
    const iniciales =
      momento === 'inicial'
        ? null
        : await repositorio.huellasIniciales(tx, empresaId, migracion.id);
    const tablas = await repositorio.huellas(tx, empresaId, migracion.iniciadaEn, iniciales);
    const distintas = iniciales ? tablasDistintas(iniciales, tablas) : [];
    const perfilesCambiados = await repositorio.perfilesCambiados(tx, empresaId, migracion.id);
    const cuentas = await repositorio.cuentas(tx, empresaId);
    const estado: EstadoMigracion = {
      correcta: distintas.length === 0 && perfilesCambiados.length === 0,
      tablasDistintas: distintas,
      perfilesCambiados,
      situaciones: contarSituaciones(cuentas),
      enRevision: cuentas
        .filter(function (cuenta) {
          return SITUACIONES_EN_REVISION.includes(situacionDe(cuenta));
        })
        .map(function (cuenta) {
          return cuenta.id;
        }),
      verificadasSinAceptaciones: cuentas
        .filter(function (cuenta) {
          return situacionDe(cuenta) === 'verificada' && !cuenta.conAceptaciones;
        })
        .map(function (cuenta) {
          return cuenta.id;
        }),
      invitacionesVigentes: cuentas.filter(function (cuenta) {
        return cuenta.invitacionVigente;
      }).length,
    };
    await repositorio.registrarComprobacion(tx, empresaId, migracion.id, momento, estado.correcta, {
      tablas,
      ...estado,
    });
    return estado;
  }

  async preparar(codigo: string, origen: OrigenDatos): Promise<EstadoMigracion> {
    if (origen.datosFicticios === Boolean(origen.copiaReferencia?.trim())) {
      throw new MigracionDetenida(MENSAJE_ORIGEN_DATOS);
    }
    const empresa = await this.empresa(codigo);
    if (!empresa.operativa) {
      throw new MigracionDetenida(MENSAJE_EMPRESA_SUSPENDIDA);
    }
    const repositorio = this.repositorio;
    const comprobarEn = this.comprobarEn.bind(this);
    return repositorio.enEmpresa(empresa.id, async function (tx) {
      await repositorio.bloquearEmpresa(tx, empresa.id);
      if ((await repositorio.ultima(tx, empresa.id))?.estado === 'en_curso') {
        throw new MigracionDetenida(MENSAJE_MIGRACION_EN_CURSO);
      }
      const migracion = await repositorio.crear(tx, empresa.id, origen);
      await repositorio.registrarDetalle(
        tx,
        empresa.id,
        migracion.id,
        (await repositorio.cuentas(tx, empresa.id)).map(function (cuenta) {
          return {
            usuarioId: cuenta.id,
            clienteId: cuenta.clienteId,
            situacion: situacionDe(cuenta),
          };
        }),
      );
      return comprobarEn(tx, empresa.id, migracion, 'inicial');
    });
  }

  async comprobar(codigo: string): Promise<EstadoMigracion> {
    const empresa = await this.empresa(codigo);
    const exigirEnCurso = this.exigirEnCurso.bind(this);
    const comprobarEn = this.comprobarEn.bind(this);
    return this.repositorio.enEmpresa(empresa.id, async function (tx) {
      return comprobarEn(tx, empresa.id, await exigirEnCurso(tx, empresa.id), 'posterior');
    });
  }

  private async exigirInvitaciones(empresa: EmpresaPorMigrar): Promise<void> {
    if (!empresa.operativa) {
      throw new MigracionDetenida(MENSAJE_EMPRESA_SUSPENDIDA);
    }
    if (!this.central.disponible()) {
      throw new MigracionDetenida(MENSAJE_CENTRAL_SIN_CONFIGURAR);
    }
    if (!this.textos.textos) {
      throw new MigracionDetenida(MENSAJE_TEXTOS_SIN_CONFIGURAR);
    }
    if (!this.envio.disponible()) {
      throw new MigracionDetenida(MENSAJE_CORREO_SIN_CONFIGURAR);
    }
    await this.envio.exigirSinPausa();
  }

  async invitar(codigo: string): Promise<ResultadoInvitaciones> {
    const empresa = await this.empresa(codigo);
    await this.exigirInvitaciones(empresa);
    const repositorio = this.repositorio;
    const exigirEnCurso = this.exigirEnCurso.bind(this);
    const invitables = await repositorio.enEmpresa(empresa.id, async function (tx) {
      await exigirEnCurso(tx, empresa.id);
      return (await repositorio.cuentas(tx, empresa.id)).filter(function (cuenta) {
        return situacionDe(cuenta) === 'invitable';
      });
    });
    const porInvitar = invitables.filter(function (cuenta) {
      return !cuenta.invitacionVigente;
    });
    const resultado: ResultadoInvitaciones = {
      enviadas: 0,
      yaInvitadas: invitables.length - porInvitar.length,
      restantes: porInvitar.length,
      motivo: 'completo',
    };
    for (const cuenta of porInvitar) {
      const motivo = await this.invitarCuenta(empresa, cuenta.id, cuenta.correo as string);
      if (motivo === 'capacidad' || motivo === 'envio_fallido') {
        return { ...resultado, motivo };
      }
      resultado.enviadas += motivo === 'enviada' ? 1 : 0;
      resultado.restantes -= 1;
    }
    return resultado;
  }

  private async invitarCuenta(
    empresa: EmpresaPorMigrar,
    usuarioId: number,
    correo: string,
  ): Promise<'enviada' | 'omitida' | 'capacidad' | 'envio_fallido'> {
    const empresaId = empresa.id;
    try {
      await this.limites.registrarCapacidad({
        proposito: PROPOSITO_MIGRACION,
        empresaId,
        correo: normalizarCorreoCuenta(correo),
      });
    } catch (error) {
      if (error instanceof DemasiadosIntentosEnlace) {
        return 'capacidad';
      }
      throw error;
    }
    const repositorio = this.repositorio;
    const enlaces = this.enlaces;
    const exigirEnCurso = this.exigirEnCurso.bind(this);
    const enlace = await repositorio.enEmpresa(empresaId, async function (tx) {
      await repositorio.bloquearEmpresa(tx, empresaId);
      await exigirEnCurso(tx, empresaId);
      try {
        return await enlaces.emitir({ empresaId, usuarioId, proposito: PROPOSITO_MIGRACION }, tx);
      } catch (error) {
        if (error instanceof EnlaceNoEmitido) {
          return null;
        }
        throw error;
      }
    });
    if (!enlace) {
      return 'omitida';
    }
    try {
      await this.envio.enviar({
        proposito: PROPOSITO_MIGRACION,
        destinatario: enlace.correo,
        base: this.central.baseEnlace(RUTA_ACTIVAR_CUENTA, empresa.codigo),
        token: enlace.token,
        venceEn: enlace.venceEn,
      });
      return 'enviada';
    } catch {
      await repositorio.invalidarInvitacion(empresaId, usuarioId);
      return 'envio_fallido';
    }
  }

  async revertir(codigo: string): Promise<ResultadoReversion> {
    const empresa = await this.empresa(codigo);
    const repositorio = this.repositorio;
    const exigirEnCurso = this.exigirEnCurso.bind(this);
    const comprobarEn = this.comprobarEn.bind(this);
    return repositorio.enEmpresa(empresa.id, async function (tx) {
      await repositorio.bloquearEmpresa(tx, empresa.id);
      const migracion = await exigirEnCurso(tx, empresa.id);
      const invitacionesAnuladas = await repositorio.invalidarInvitaciones(tx, empresa.id);
      await repositorio.marcarRevertida(tx, empresa.id, migracion.id);
      return {
        invitacionesAnuladas,
        estado: await comprobarEn(tx, empresa.id, migracion, 'reversion'),
      };
    });
  }
}
