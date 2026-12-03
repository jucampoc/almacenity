import './mfa-automatico-e2e';
import { cerrarPropietario } from './propietario';

afterAll(async function () {
  await cerrarPropietario();
});
