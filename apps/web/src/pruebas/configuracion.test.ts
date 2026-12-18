import { tomarPeticionesExternas } from './configuracion';

describe('bloqueo de conexiones externas en las pruebas de la web', function () {
  it('rechaza toda petición y registra las externas para hacer fallar la prueba', async function () {
    await expect(fetch('https://accounts.google.com/')).rejects.toThrow(/peticiones de red/);
    await expect(fetch('/api/seguridad/perfil')).rejects.toThrow(/peticiones de red/);
    expect(tomarPeticionesExternas()).toEqual(['accounts.google.com']);
  });
});
