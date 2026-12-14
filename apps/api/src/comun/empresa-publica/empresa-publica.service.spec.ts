import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EmpresaPublica, EmpresaPublicaRepository } from './empresa-publica.repository';
import {
  EmpresaPublicaService,
  subdominioDelHost,
  MENSAJE_EMPRESA_INEXISTENTE,
  MENSAJE_EMPRESA_LOCAL_EN_PRODUCCION,
  SIN_SUBDOMINIO,
} from './empresa-publica.service';

const DOMINIO = 'almacenity.co';
const EMPRESAS: Record<string, EmpresaPublica> = {
  bodega: { id: 1, activa: true, estadoOperativo: 'activa', whatsapp: null, codigoEmpresa: null },
  tienda: {
    id: 2,
    activa: true,
    estadoOperativo: 'activa',
    whatsapp: '3001112233',
    codigoEmpresa: null,
  },
  cerrada: { id: 3, activa: false, estadoOperativo: 'activa', whatsapp: null, codigoEmpresa: null },
};

describe('subdominioDelHost', function () {
  it.each([
    ['bodega.almacenity.co', 'bodega'],
    ['Bodega.Almacenity.CO', 'bodega'],
    ['bodega.almacenity.co.', 'bodega'],
  ])('%s es el subdominio %s', function (host, esperado) {
    expect(subdominioDelHost(host, DOMINIO)).toBe(esperado);
  });

  it.each(['almacenity.co', 'a.b.almacenity.co', '.almacenity.co'])(
    '%s está bajo el dominio pero no es un subdominio de empresa',
    function (host) {
      expect(subdominioDelHost(host, DOMINIO)).toBeNull();
    },
  );

  it.each(['localhost', '192.168.1.20', 'bodega.otro.co', 'almacenity.co.otro.co', undefined])(
    '%s no está bajo el dominio público',
    function (host) {
      expect(subdominioDelHost(host, DOMINIO)).toBe(SIN_SUBDOMINIO);
    },
  );

  it('sin dominio configurado ningún host tiene subdominio', function () {
    expect(subdominioDelHost('bodega.almacenity.co', '')).toBe(SIN_SUBDOMINIO);
  });
});

describe('EmpresaPublicaService', function () {
  const repositorio = {
    buscarPorSubdominio: jest.fn(function (identificador: string) {
      return Promise.resolve(EMPRESAS[identificador] ?? null);
    }),
  };

  function crear(variables: Record<string, string>) {
    return new EmpresaPublicaService(
      repositorio as unknown as EmpresaPublicaRepository,
      new ConfigService(variables),
    );
  }

  beforeEach(function () {
    repositorio.buscarPorSubdominio.mockClear();
  });

  it('resuelve la empresa activa del subdominio', async function () {
    await expect(
      crear({ DOMINIO_PUBLICO: DOMINIO }).exigirPublica('tienda.almacenity.co'),
    ).resolves.toEqual(EMPRESAS.tienda);
  });

  it.each([
    'desconocida.almacenity.co',
    'cerrada.almacenity.co',
    'almacenity.co',
    'a.b.almacenity.co',
    'localhost',
  ])('%s responde 404 sin empresa local', async function (host) {
    await expect(crear({ DOMINIO_PUBLICO: DOMINIO }).exigirPublica(host)).rejects.toThrow(
      new NotFoundException(MENSAJE_EMPRESA_INEXISTENTE),
    );
  });

  it('la empresa local solo aplica a hosts fuera del dominio público', async function () {
    const servicio = crear({ DOMINIO_PUBLICO: DOMINIO, EMPRESA_PUBLICA_LOCAL: 'bodega' });

    await expect(servicio.exigirPublica('localhost')).resolves.toEqual(EMPRESAS.bodega);
    await expect(servicio.exigirPublica('tienda.almacenity.co')).resolves.toEqual(EMPRESAS.tienda);
    await expect(servicio.exigirPublica('desconocida.almacenity.co')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('la empresa local también exige una empresa activa', async function () {
    await expect(
      crear({ EMPRESA_PUBLICA_LOCAL: 'cerrada' }).exigirPublica('localhost'),
    ).rejects.toThrow(NotFoundException);
  });

  it('no arranca en producción con una empresa local configurada', function () {
    expect(function () {
      crear({ NODE_ENV: 'production', EMPRESA_PUBLICA_LOCAL: 'bodega' });
    }).toThrow(MENSAJE_EMPRESA_LOCAL_EN_PRODUCCION);
    expect(crear({ NODE_ENV: 'production', DOMINIO_PUBLICO: DOMINIO })).toBeInstanceOf(
      EmpresaPublicaService,
    );
  });

  it('en rutas privadas devuelve la empresa del subdominio, null si no existe y nunca usa la empresa local', async function () {
    const servicio = crear({ DOMINIO_PUBLICO: DOMINIO, EMPRESA_PUBLICA_LOCAL: 'bodega' });

    await expect(servicio.empresaDelHostPrivado('tienda.almacenity.co')).resolves.toBe(2);
    await expect(servicio.empresaDelHostPrivado('cerrada.almacenity.co')).resolves.toBe(3);
    await expect(servicio.empresaDelHostPrivado('desconocida.almacenity.co')).resolves.toBeNull();
    await expect(servicio.empresaDelHostPrivado('almacenity.co')).resolves.toBeNull();
    await expect(servicio.empresaDelHostPrivado('localhost')).resolves.toBe(SIN_SUBDOMINIO);
    expect(repositorio.buscarPorSubdominio).not.toHaveBeenCalledWith('bodega');
  });
});
