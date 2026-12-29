import { createBrowserRouter, type RouteObject } from 'react-router';
import {
  RUTA_ACTIVAR_CUENTA,
  RUTA_BIENVENIDA,
  RUTA_MAYORISTA,
  RUTA_COMPRA_CENTRAL,
  RUTA_CONFIRMAR_REGISTRO,
  RUTA_COMPLETAR_RECUPERACION,
  RUTA_CONFIRMAR_CORREO,
  RUTA_RESTABLECER_CONTRASENA,
  RUTA_RESULTADO_TIENDA,
  RUTA_RETORNO_GOOGLE_WEB,
} from '@almacenity/tipos';
import { DisenoSegunRol } from '../componentes/DisenoSegunRol';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { DisenoCatalogo } from '../componentes/catalogo/DisenoCatalogo';
import { DisenoMayorista } from '../componentes/catalogo/DisenoMayorista';
import { PaginaCarrito } from '../paginas/catalogo/PaginaCarrito';
import { PaginaCatalogo } from '../paginas/catalogo/PaginaCatalogo';
import { PaginaConfirmarPedido } from '../paginas/catalogo/PaginaConfirmarPedido';
import { PaginaPedidoRecibido } from '../paginas/catalogo/PaginaPedidoRecibido';
import { PaginaProductoCatalogo } from '../paginas/catalogo/PaginaProductoCatalogo';
import { PaginaResultadoCompra } from '../paginas/catalogo/PaginaResultadoCompra';
import { PaginaComprar } from '../paginas/compra/PaginaComprar';
import { PaginaConfirmarRegistro } from '../paginas/compra/PaginaConfirmarRegistro';
import { PaginaEnConstruccion } from '../paginas/PaginaEnConstruccion';
import { PaginaIniciarSesion } from '../paginas/PaginaIniciarSesion';
import { PaginaInicioSegunRol } from '../paginas/PaginaInicioSegunRol';
import { PaginaActivarCuenta } from '../paginas/cuentas/PaginaActivarCuenta';
import { PaginaConfirmarCorreo } from '../paginas/cuentas/PaginaConfirmarCorreo';
import { PaginaGoogle } from '../paginas/cuentas/PaginaGoogle';
import { PaginaOlvideContrasena } from '../paginas/cuentas/PaginaOlvideContrasena';
import { PaginaCompletarRecuperacion } from '../paginas/cuentas/PaginaCompletarRecuperacion';
import { PaginaRecuperarCuenta } from '../paginas/cuentas/PaginaRecuperarCuenta';
import { PaginaRestablecerContrasena } from '../paginas/cuentas/PaginaRestablecerContrasena';
import { PaginaMisSesiones } from '../paginas/PaginaMisSesiones';
import { DisenoPlataforma } from '../paginas/plataforma/DisenoPlataforma';
import { PaginaAlmacenamiento } from '../paginas/plataforma/PaginaAlmacenamiento';
import { PaginaAvisosRevision } from '../paginas/plataforma/PaginaAvisosRevision';
import { PaginaCorreccion } from '../paginas/plataforma/PaginaCorreccion';
import { PaginaCorrecciones } from '../paginas/plataforma/PaginaCorrecciones';
import { PaginaEmpresa } from '../paginas/plataforma/PaginaEmpresa';
import { PaginaDominios } from '../paginas/plataforma/PaginaDominios';
import { PaginaDominiosEmpresa } from '../paginas/plataforma/PaginaDominiosEmpresa';
import { PaginaEmpresas } from '../paginas/plataforma/PaginaEmpresas';
import { PaginaInicioPlataforma } from '../paginas/plataforma/PaginaInicioPlataforma';
import { PaginaNuevaEmpresa } from '../paginas/plataforma/PaginaNuevaEmpresa';
import { PaginaRechazosTelefono } from '../paginas/plataforma/PaginaRechazosTelefono';
import { PaginaReclamo } from '../paginas/plataforma/PaginaReclamo';
import { PaginaRecuperacion } from '../paginas/plataforma/PaginaRecuperacion';
import { PaginaRecuperaciones } from '../paginas/plataforma/PaginaRecuperaciones';
import { PaginaReclamos } from '../paginas/plataforma/PaginaReclamos';
import { PaginaRevincular } from '../paginas/plataforma/PaginaRevincular';
import { PaginaSolicitud } from '../paginas/plataforma/PaginaSolicitud';
import { PaginaSolicitudes } from '../paginas/plataforma/PaginaSolicitudes';
import {
  RUTA_ALMACENAMIENTO,
  RUTA_CORRECCIONES,
  RUTA_EMPRESAS,
  RUTA_NUEVA_EMPRESA,
  RUTA_PLATAFORMA,
  RUTA_AVISOS_REVISION,
  RUTA_RECHAZOS,
  RUTA_RECLAMOS,
  RUTA_DOMINIOS,
  RUTA_RECUPERACIONES,
  RUTA_REVINCULAR,
  RUTA_SOLICITUDES,
} from '../paginas/plataforma/textos';
import { RUTA_PLANES, RUTA_PORTADA } from '../paginas/portada/sitio';
import { PaginaVerificarCorreo } from '../paginas/PaginaVerificarCorreo';
import { PaginaNoEncontrada } from '../paginas/PaginaNoEncontrada';
import { PaginaPerfil } from '../paginas/PaginaPerfil';
import { PaginaMiCuenta } from '../paginas/cuentas/PaginaMiCuenta';
import { RedireccionMiCuenta } from '../paginas/cuentas/RedireccionMiCuenta';
import { PaginaRegistro } from '../paginas/PaginaRegistro';
import { PaginaRegistroGoogle } from '../paginas/PaginaRegistroGoogle';
import { PaginaSinPermiso } from '../paginas/PaginaSinPermiso';
import { RUTA_INICIAR_SESION } from '../sesion/almacenamiento';
import {
  RUTA_INICIO,
  RUTA_MI_CUENTA,
  RUTA_OLVIDE_CONTRASENA,
  RUTA_PERFIL,
  RUTA_RECUPERAR_CUENTA,
} from './navegacion';
import { RaizPublica } from './RaizPublica';
import { RutaProtegida } from './RutaProtegida';
import { SECCIONES, type PaginaSeccion, type Seccion } from './secciones';

function rutasDePaginas(seccion: Seccion): RouteObject[] {
  const paginas: PaginaSeccion[] = seccion.paginas ?? [
    { elemento: <PaginaEnConstruccion titulo={seccion.etiqueta} /> },
  ];
  return paginas.map(function (pagina) {
    const ruta: RouteObject = pagina.ruta
      ? { path: pagina.ruta, element: pagina.elemento }
      : { index: true, element: pagina.elemento };
    return pagina.permisos || pagina.soloClase
      ? {
          element: <RutaProtegida permisos={pagina.permisos} soloClase={pagina.soloClase} />,
          children: [ruta],
        }
      : ruta;
  });
}

const rutasDeSecciones: RouteObject[] = SECCIONES.filter(function (seccion) {
  return !seccion.publica;
}).map(function (seccion) {
  return {
    element: <RutaProtegida permisos={seccion.permisos} soloClase={seccion.soloClase} />,
    children: [{ path: seccion.ruta, children: rutasDePaginas(seccion) }],
  };
});

async function cargarPortada() {
  const { PaginaPortada } = await import('../paginas/portada/PaginaPortada');
  return { Component: PaginaPortada };
}

async function cargarPlanes() {
  const { PaginaPlanes } = await import('../paginas/planes/PaginaPlanes');
  return { Component: PaginaPlanes };
}

async function cargarBienvenida() {
  const { PaginaBienvenida } = await import('../paginas/enlaces/PaginaBienvenida');
  return { Component: PaginaBienvenida };
}

export const rutas: RouteObject[] = [
  { path: '/', Component: RaizPublica },
  { path: RUTA_PORTADA, lazy: cargarPortada, HydrateFallback: IndicadorCarga },
  { path: RUTA_PLANES, lazy: cargarPlanes, HydrateFallback: IndicadorCarga },
  { path: RUTA_BIENVENIDA, lazy: cargarBienvenida, HydrateFallback: IndicadorCarga },
  { path: RUTA_INICIAR_SESION, Component: PaginaIniciarSesion },
  { path: RUTA_COMPRA_CENTRAL, Component: PaginaComprar },
  { path: RUTA_CONFIRMAR_REGISTRO, Component: PaginaConfirmarRegistro },
  { path: '/registro', Component: PaginaRegistro },
  { path: '/registro-google', Component: PaginaRegistroGoogle },
  { path: RUTA_ACTIVAR_CUENTA, Component: PaginaActivarCuenta },
  { path: RUTA_RESTABLECER_CONTRASENA, Component: PaginaRestablecerContrasena },
  { path: RUTA_CONFIRMAR_CORREO, Component: PaginaConfirmarCorreo },
  { path: RUTA_OLVIDE_CONTRASENA, Component: PaginaOlvideContrasena },
  { path: RUTA_RECUPERAR_CUENTA, Component: PaginaRecuperarCuenta },
  { path: RUTA_COMPLETAR_RECUPERACION, Component: PaginaCompletarRecuperacion },
  { path: RUTA_RETORNO_GOOGLE_WEB, Component: PaginaGoogle },
  { path: '/verificar-correo', Component: PaginaVerificarCorreo },
  {
    path: RUTA_PLATAFORMA,
    Component: DisenoPlataforma,
    children: [
      { index: true, Component: PaginaInicioPlataforma },
      { path: RUTA_EMPRESAS, Component: PaginaEmpresas },
      { path: RUTA_ALMACENAMIENTO, Component: PaginaAlmacenamiento },
      { path: RUTA_NUEVA_EMPRESA, Component: PaginaNuevaEmpresa },
      { path: `${RUTA_EMPRESAS}/:id`, Component: PaginaEmpresa },
      { path: RUTA_RECLAMOS, Component: PaginaReclamos },
      { path: `${RUTA_RECLAMOS}/:id`, Component: PaginaReclamo },
      { path: RUTA_DOMINIOS, Component: PaginaDominios },
      { path: `${RUTA_DOMINIOS}/:id`, Component: PaginaDominiosEmpresa },
      { path: RUTA_RECUPERACIONES, Component: PaginaRecuperaciones },
      { path: `${RUTA_RECUPERACIONES}/:id`, Component: PaginaRecuperacion },
      { path: RUTA_CORRECCIONES, Component: PaginaCorrecciones },
      { path: RUTA_SOLICITUDES, Component: PaginaSolicitudes },
      { path: `${RUTA_SOLICITUDES}/:id`, Component: PaginaSolicitud },
      { path: `${RUTA_REVINCULAR}/:id`, Component: PaginaRevincular },
      { path: `${RUTA_CORRECCIONES}/:id`, Component: PaginaCorreccion },
      { path: RUTA_AVISOS_REVISION, Component: PaginaAvisosRevision },
      { path: RUTA_RECHAZOS, Component: PaginaRechazosTelefono },
    ],
  },
  {
    Component: DisenoCatalogo,
    children: [
      { path: '/catalogo', Component: PaginaCatalogo },
      { path: '/catalogo/carrito', Component: PaginaCarrito },
      { path: '/catalogo/carrito/confirmar', Component: PaginaConfirmarPedido },
      { path: '/catalogo/pedido/:numero', Component: PaginaPedidoRecibido },
      { path: RUTA_RESULTADO_TIENDA, Component: PaginaResultadoCompra },
      { path: '/catalogo/:id', Component: PaginaProductoCatalogo },
    ],
  },
  {
    path: `${RUTA_MAYORISTA}/:codigo`,
    Component: DisenoMayorista,
    children: [
      { index: true, Component: PaginaCatalogo },
      { path: 'carrito', Component: PaginaCarrito },
      { path: ':id', Component: PaginaProductoCatalogo },
    ],
  },
  {
    Component: RutaProtegida,
    children: [
      {
        Component: DisenoSegunRol,
        children: [
          { path: RUTA_INICIO, Component: PaginaInicioSegunRol },
          { path: '/sin-permiso', Component: PaginaSinPermiso },
          { path: '/mis-sesiones', Component: PaginaMisSesiones },
          { path: RUTA_MI_CUENTA, Component: PaginaMiCuenta },
          { path: '/seguridad-de-la-cuenta', Component: RedireccionMiCuenta },
          { path: '/correo-de-acceso', Component: RedireccionMiCuenta },
          { path: '/cambiar-contrasena', Component: RedireccionMiCuenta },
          {
            element: <RutaProtegida soloClase="cliente" />,
            children: [{ path: RUTA_PERFIL, Component: PaginaPerfil }],
          },
          ...rutasDeSecciones,
        ],
      },
    ],
  },
  { path: '*', Component: PaginaNoEncontrada },
];

export const enrutador = createBrowserRouter(rutas);
