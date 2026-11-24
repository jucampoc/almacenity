import { cerrarPropietario } from './propietario';

afterAll(async function () {
  await cerrarPropietario();
});
