/**
 * Declarações mínimas dos módulos do Node usados pelo harness de testes do Code.gs.
 * O projeto não depende de @types/node; estas declarações cobrem apenas o necessário
 * para o `tsc --noEmit` do build. Se @types/node for instalado, elas se mesclam sem conflito.
 */
declare module 'node:fs' {
  export function readFileSync(path: string | URL, encoding: 'utf8' | 'utf-8'): string;
}

declare module 'node:vm' {
  export interface Context {
    [key: string]: unknown;
  }
  export function createContext(sandbox?: object): Context;
  export function runInContext(code: string, context: Context, options?: { filename?: string }): unknown;
}
