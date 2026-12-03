export function secretoEnGrupos(secreto: string): string {
  return (secreto.match(/.{1,4}/g) ?? []).join(' ');
}
