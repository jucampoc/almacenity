import { createBrowserRouter, type RouteObject } from 'react-router';
import { DisenoAplicacion } from '../componentes/DisenoAplicacion';
import { PaginaEnConstruccion } from '../paginas/PaginaEnConstruccion';
import { PaginaIniciarSesion } from '../paginas/PaginaIniciarSesion';
import { PaginaInicio } from '../paginas/PaginaInicio';
import { PaginaNoEncontrada } from '../paginas/PaginaNoEncontrada';
import { PaginaSinPermiso } from '../paginas/PaginaSinPermiso';
import { RutaProtegida } from './RutaProtegida';
import { SECCIONES } from './secciones';

const rutasDeSecciones: RouteObject[] = SECCIONES.map(function (seccion) {
  return {
    element: <RutaProtegida roles={seccion.roles} />,
    children: [{ path: seccion.ruta, element: <PaginaEnConstruccion titulo={seccion.etiqueta} /> }],
  };
});

export const rutas: RouteObject[] = [
  { path: '/iniciar-sesion', Component: PaginaIniciarSesion },
  {
    Component: RutaProtegida,
    children: [
      {
        Component: DisenoAplicacion,
        children: [
          { path: '/', Component: PaginaInicio },
          { path: '/sin-permiso', Component: PaginaSinPermiso },
          ...rutasDeSecciones,
        ],
      },
    ],
  },
  { path: '*', Component: PaginaNoEncontrada },
];

export const enrutador = createBrowserRouter(rutas);
