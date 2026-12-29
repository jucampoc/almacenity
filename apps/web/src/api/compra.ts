import type {
  CodigoResultadoEmitido,
  CondicionesRegistroCliente,
  EstadoPerfilCompra,
  EstadoPromociones,
  EstadoSeparacionPerfil,
  RespuestaSolicitudEnviada,
  ResultadoActivacion,
  ResultadoCompraTienda,
  ResultadoReclamoPerfil,
  SolicitudPerfilCompra,
  SolicitudRegistroCuentaCliente,
  SolicitudRetirarSeparacion,
  SolicitudTraspasoCompra,
  SolicitudVerificarRegistroCliente,
  TraspasoCompraConsumido,
  TraspasoCompraEmitido,
  VarianteCarrito,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

export function emitirTraspasoCompra(
  solicitud: SolicitudTraspasoCompra,
): Promise<TraspasoCompraEmitido> {
  return solicitar<TraspasoCompraEmitido>('/catalogo/compra/traspasos', {
    metodo: 'POST',
    cuerpo: solicitud,
    sinSesion: true,
  });
}

export function consumirResultadoCompra(codigo: string): Promise<ResultadoCompraTienda> {
  return solicitar<ResultadoCompraTienda>('/catalogo/compra/resultado', {
    metodo: 'POST',
    cuerpo: { codigo },
    sinSesion: true,
  });
}

export function consumirTraspasoCompra(
  codigoEmpresa: string,
  token: string,
): Promise<TraspasoCompraConsumido> {
  return solicitar<TraspasoCompraConsumido>('/ventas/compra/traspasos/consumir', {
    metodo: 'POST',
    cuerpo: { codigoEmpresa, token },
    sinSesion: true,
  });
}

export function variantesCompra(
  codigoEmpresa: string,
  ids: number[],
  codigoMayorista?: string,
): Promise<VarianteCarrito[]> {
  return solicitar<VarianteCarrito[]>('/ventas/compra/variantes', {
    metodo: 'POST',
    cuerpo: { codigoEmpresa, ids, ...(codigoMayorista ? { codigoMayorista } : {}) },
    sinSesion: true,
  });
}

export function condicionesRegistroCliente(): Promise<CondicionesRegistroCliente> {
  return solicitar<CondicionesRegistroCliente>('/seguridad/registro-cliente/condiciones', {
    metodo: 'POST',
    sinSesion: true,
  });
}

export function registrarCuentaCliente(
  solicitud: SolicitudRegistroCuentaCliente,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/registro-cliente', {
    metodo: 'POST',
    cuerpo: solicitud,
    sinSesion: true,
  });
}

export function verificarRegistroCliente(
  solicitud: SolicitudVerificarRegistroCliente,
): Promise<ResultadoActivacion> {
  return solicitar<ResultadoActivacion>('/seguridad/registro-cliente/verificar', {
    metodo: 'POST',
    cuerpo: solicitud,
    sinSesion: true,
  });
}

export function obtenerPerfilCompra(): Promise<EstadoPerfilCompra> {
  return solicitar<EstadoPerfilCompra>('/ventas/compra/perfil');
}

export function guardarPerfilCompra(solicitud: SolicitudPerfilCompra): Promise<EstadoPerfilCompra> {
  return solicitar<EstadoPerfilCompra>('/ventas/compra/perfil', {
    metodo: 'PUT',
    cuerpo: solicitud,
  });
}

export function reclamarPerfil(telefono: string): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/ventas/compra/reclamos', {
    metodo: 'POST',
    cuerpo: { telefono, confirmo: true },
  });
}

export function pedirCodigoReclamo(correo: string): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/ventas/compra/reclamos/correo', {
    metodo: 'POST',
    cuerpo: { correo, confirmo: true },
  });
}

export function confirmarReclamo(correo: string, codigo: string): Promise<ResultadoReclamoPerfil> {
  return solicitar<ResultadoReclamoPerfil>('/ventas/compra/reclamos/correo/confirmar', {
    metodo: 'POST',
    cuerpo: { correo, codigo },
  });
}

export const clavesSeparacion = {
  estado: ['separacion-perfil'] as const,
};

export function consultarSeparacion(): Promise<EstadoSeparacionPerfil> {
  return solicitar<EstadoSeparacionPerfil>('/ventas/compra/perfil/separacion');
}

export function solicitarSeparacion(
  credenciales: SolicitudRetirarSeparacion,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/ventas/compra/perfil/separacion', {
    metodo: 'POST',
    cuerpo: { ...credenciales, confirmo: true },
  });
}

export function retirarSeparacion(
  credenciales: SolicitudRetirarSeparacion,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/ventas/compra/perfil/separacion/retirar', {
    metodo: 'POST',
    cuerpo: credenciales,
  });
}

export function confirmarSeparacion(codigo: string): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/ventas/compra/perfil/separacion/confirmar', {
    metodo: 'POST',
    cuerpo: { codigo },
  });
}

export function emitirResultadoCompra(numero: number): Promise<CodigoResultadoEmitido> {
  return solicitar<CodigoResultadoEmitido>(`/ventas/compra/pedidos/${numero}/resultado`, {
    metodo: 'POST',
  });
}

export const clavesPromociones = {
  estado: ['promociones'] as const,
};

export function consultarPromociones(): Promise<EstadoPromociones> {
  return solicitar<EstadoPromociones>('/seguridad/promociones');
}

export function autorizarPromociones(version: string): Promise<EstadoPromociones> {
  return solicitar<EstadoPromociones>('/seguridad/promociones/autorizar', {
    metodo: 'POST',
    cuerpo: { version },
  });
}

export function retirarPromociones(): Promise<EstadoPromociones> {
  return solicitar<EstadoPromociones>('/seguridad/promociones/retirar', { metodo: 'POST' });
}
