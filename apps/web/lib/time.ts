/** Instante de N dias atrás (ISO). Fora dos componentes: a regra do React Compiler não aceita Date.now() no render. */
export function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}
