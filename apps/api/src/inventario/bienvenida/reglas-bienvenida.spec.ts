import type { RedBienvenida } from '@almacenity/tipos';
import { aEnlacePublico, mensajeEnlaceInvalido, normalizarEnlace } from './reglas-bienvenida';

function normalizar(red: RedBienvenida, destino: string, titulo: string | null = null) {
  return normalizarEnlace({ red, destino, titulo });
}

describe('Enlaces de la página de bienvenida', function () {
  it('guarda el WhatsApp solo con dígitos y lo publica como enlace de chat', function () {
    const enlace = normalizar('whatsapp', '+57 300 123 4567');
    expect(enlace).toEqual({ red: 'whatsapp', destino: '573001234567', titulo: null });
    expect(aEnlacePublico(enlace!)).toEqual({
      red: 'whatsapp',
      titulo: 'WhatsApp',
      url: 'https://wa.me/573001234567',
    });
  });

  it.each<[RedBienvenida, string, string]>([
    ['facebook', 'facebook.com/tienda', 'https://facebook.com/tienda'],
    ['instagram', 'https://www.instagram.com/tienda', 'https://www.instagram.com/tienda'],
    ['tiktok', ' https://www.tiktok.com/@tienda ', 'https://www.tiktok.com/@tienda'],
    ['youtube', 'https://youtu.be/abc', 'https://youtu.be/abc'],
  ])('admite direcciones de %s', function (red, destino, esperado) {
    expect(normalizar(red, destino)).toEqual({ red, destino: esperado, titulo: null });
  });

  it.each<[RedBienvenida, string]>([
    ['whatsapp', 'sin número'],
    ['facebook', 'https://facebook.com.ejemplo.test/tienda'],
    ['facebook', 'https://mifacebook.com/tienda'],
    ['tiktok', 'http://tiktok.com/@tienda'],
    ['youtube', 'https://usuario:clave@youtube.com/'],
    ['otro', 'javascript:alert(1)'],
    ['otro', 'data:text/html,hola'],
    ['otro', 'localhost/ruta'],
  ])('rechaza en %s la dirección %s', function (red, destino) {
    expect(normalizar(red, destino, 'Mi enlace')).toBeNull();
    expect(mensajeEnlaceInvalido(red)).not.toContain('undefined');
  });

  it('otro enlace exige un nombre y lo conserva', function () {
    expect(normalizar('otro', 'https://ejemplo.test', '  ')).toBeNull();
    expect(aEnlacePublico(normalizar('otro', 'https://ejemplo.test', ' Mapa ')!)).toEqual({
      red: 'otro',
      titulo: 'Mapa',
      url: 'https://ejemplo.test/',
    });
  });
});
