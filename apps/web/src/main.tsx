import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { clienteConsultas } from './api/consultas';
import { ProveedorCarrito } from './carrito/ProveedorCarrito';
import { registrarTrabajadorServicio } from './pwa/registrar';
import { enrutador } from './rutas/enrutador';
import { ProveedorSesion } from './sesion/ProveedorSesion';
import { ProveedorTema } from './tema/ProveedorTema';
import './estilos/global.css';

registrarTrabajadorServicio();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ProveedorTema>
      <QueryClientProvider client={clienteConsultas}>
        <ProveedorSesion>
          <ProveedorCarrito>
            <RouterProvider router={enrutador} />
          </ProveedorCarrito>
        </ProveedorSesion>
      </QueryClientProvider>
    </ProveedorTema>
  </StrictMode>,
);
