import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { enrutador } from './rutas/enrutador';
import { ProveedorSesion } from './sesion/ProveedorSesion';
import './estilos/global.css';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ProveedorSesion>
      <RouterProvider router={enrutador} />
    </ProveedorSesion>
  </StrictMode>,
);
