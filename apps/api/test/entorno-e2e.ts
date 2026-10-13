const LIMITES_DE_PRUEBA: Record<string, string> = {
  LIMITE_PETICIONES_POR_MINUTO: '100000',
  LIMITE_INTENTOS_POR_TELEFONO: '100000',
  LIMITE_FALLOS_POR_IP: '100000',
  LIMITE_PUBLICO_POR_MINUTO: '100000',
  LIMITE_REGISTROS_POR_HORA: '100000',
};

for (const [variable, valor] of Object.entries(LIMITES_DE_PRUEBA)) {
  process.env[variable] ??= valor;
}
