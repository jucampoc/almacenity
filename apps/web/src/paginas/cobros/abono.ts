export function claveMutacionAbono(numero: number) {
  return ['registrar-abono', numero] as const;
}
