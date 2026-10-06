import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { PaginaProvisional } from './PaginaProvisional';
import { ProveedorSesion } from './sesion/ProveedorSesion';
import './estilos/global.css';

const enrutador = createBrowserRouter([{ path: '/', Component: PaginaProvisional }]);

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ProveedorSesion>
      <RouterProvider router={enrutador} />
    </ProveedorSesion>
  </StrictMode>,
);
