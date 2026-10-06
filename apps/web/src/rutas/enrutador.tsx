import { createBrowserRouter } from 'react-router';
import { PaginaIniciarSesion } from '../paginas/PaginaIniciarSesion';
import { PaginaInicio } from '../paginas/PaginaInicio';
import { PaginaNoEncontrada } from '../paginas/PaginaNoEncontrada';
import { PaginaSinPermiso } from '../paginas/PaginaSinPermiso';
import { RutaProtegida } from './RutaProtegida';

export const enrutador = createBrowserRouter([
  { path: '/iniciar-sesion', Component: PaginaIniciarSesion },
  {
    Component: RutaProtegida,
    children: [
      { path: '/', Component: PaginaInicio },
      { path: '/sin-permiso', Component: PaginaSinPermiso },
    ],
  },
  { path: '*', Component: PaginaNoEncontrada },
]);
