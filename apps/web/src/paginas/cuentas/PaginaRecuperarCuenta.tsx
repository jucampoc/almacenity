import { useState, type FormEvent } from 'react';
import { CODIGO_GUARDADO_REQUERIDO } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { confirmarRecuperacion, solicitarRecuperacion } from '../../api/cuentas';
import { MarcoPublico } from '../../componentes/cuentas/MarcoPublico';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { CodigosRecuperacion } from '../../componentes/mfa/CodigosRecuperacion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

function pideCodigoGuardado(error: unknown): boolean {
  return (
    error instanceof ErrorApi &&
    (error.datos as { codigo?: unknown } | null | undefined)?.codigo === CODIGO_GUARDADO_REQUERIDO
  );
}

export function PaginaRecuperarCuenta() {
  useTituloDocumento('Recuperar mi cuenta');
  const [codigoEmpresa, asignarCodigoEmpresa] = useState('');
  const [correo, asignarCorreo] = useState('');
  const [codigo, asignarCodigo] = useState('');
  const [codigoGuardado, asignarCodigoGuardado] = useState('');
  const [conGuardado, asignarConGuardado] = useState(false);
  const [enviando, asignarEnviando] = useState(false);
  const [pedida, asignarPedida] = useState<string | null>(null);
  const [registrada, asignarRegistrada] = useState<string | null>(null);
  const [reemplazo, asignarReemplazo] = useState<string | null>(null);
  const [error, asignarError] = useState<unknown>(null);
  const datos = { codigoEmpresa: codigoEmpresa.trim(), correo: correo.trim() };

  async function ejecutar(operacion: () => Promise<void>) {
    asignarError(null);
    asignarEnviando(true);
    try {
      await operacion();
    } catch (motivo) {
      if (pideCodigoGuardado(motivo)) {
        asignarConGuardado(true);
      }
      asignarError(motivo);
    } finally {
      asignarEnviando(false);
    }
  }

  function pedir(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    void ejecutar(async function () {
      const respuesta = await solicitarRecuperacion(datos);
      asignarPedida(respuesta.mensaje);
    });
  }

  function confirmar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    void ejecutar(async function () {
      const guardado = codigoGuardado.trim();
      const respuesta = await confirmarRecuperacion({
        ...datos,
        codigo: codigo.trim(),
        ...(conGuardado && guardado ? { codigoGuardado: guardado } : {}),
      });
      asignarReemplazo(respuesta.codigoReemplazo ?? null);
      asignarRegistrada(respuesta.mensaje);
    });
  }

  let contenido;
  if (registrada && reemplazo) {
    contenido = (
      <CodigosRecuperacion
        codigos={[reemplazo]}
        textoBoton="Ya lo guardé"
        reemplazo
        alContinuar={function () {
          asignarReemplazo(null);
        }}
      />
    );
  } else if (registrada) {
    contenido = (
      <p role="status" className="text-cuerpo text-texto">
        {registrada}
      </p>
    );
  } else if (pedida) {
    contenido = (
      <form className="flex flex-col gap-4" onSubmit={confirmar}>
        <p role="status" className="text-cuerpo text-texto">
          {pedida}
        </p>
        <CampoTexto
          id="codigo"
          etiqueta="Código que te enviamos"
          name="codigo"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          maxLength={6}
          value={codigo}
          onChange={function (evento) {
            asignarCodigo(evento.target.value);
          }}
        />
        {conGuardado && (
          <CampoTexto
            id="codigo-guardado"
            etiqueta="Código de recuperación guardado"
            name="codigoGuardado"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={40}
            value={codigoGuardado}
            onChange={function (evento) {
              asignarCodigoGuardado(evento.target.value);
            }}
          />
        )}
        <ErroresApi error={error} />
        <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
          {enviando ? 'Enviando…' : 'Enviar a revisión'}
        </button>
        <button
          type="button"
          disabled={enviando}
          onClick={function () {
            asignarPedida(null);
            asignarCodigo('');
            asignarCodigoGuardado('');
            asignarError(null);
          }}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Pedir otro código
        </button>
      </form>
    );
  } else {
    contenido = (
      <form className="flex flex-col gap-4" onSubmit={pedir}>
        <p className="text-cuerpo text-texto">
          Necesitas un correo de recuperación que hayas verificado antes en tu cuenta y, si
          administras la empresa o la tienda, también uno de tus códigos guardados. Sin ellos no se
          puede recuperar el acceso por aquí y tu acceso actual no cambia.
        </p>
        <CampoTexto
          id="codigo-empresa"
          etiqueta="Código de empresa"
          name="codigoEmpresa"
          autoComplete="organization"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={60}
          value={codigoEmpresa}
          onChange={function (evento) {
            asignarCodigoEmpresa(evento.target.value);
          }}
        />
        <CampoTexto
          id="correo-recuperacion"
          etiqueta="Correo de recuperación"
          name="correo"
          type="email"
          autoComplete="email"
          required
          maxLength={150}
          value={correo}
          onChange={function (evento) {
            asignarCorreo(evento.target.value);
          }}
        />
        <ErroresApi error={error} />
        <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
          {enviando ? 'Enviando…' : 'Enviar código'}
        </button>
      </form>
    );
  }

  return (
    <MarcoPublico
      titulo="Recuperar mi cuenta"
      descripcion="Solo para el personal de una empresa. Si todavía tienes una sesión abierta u otra forma de verificarte, úsala primero."
    >
      {contenido}
    </MarcoPublico>
  );
}
