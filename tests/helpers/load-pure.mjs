// Carrega funções "puras" de um ficheiro da app sem depender do Supabase nem do Vite:
// remove as linhas de import e as palavras "export", e corre o resto num contexto isolado.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

export function loadPure(relativePath, names) {
  const source = readFileSync(new URL(`../../${relativePath}`, import.meta.url), 'utf8')
    .split('\n')
    .filter(line => !/^\s*import\s/.test(line))
    .join('\n')
    .replace(/^export\s+(async\s+)?(function|const|let|class)\s/gm, '$1$2 ');
  const context = {Intl, Date, Math, Number, String, Error, console, supabase: null};
  vm.createContext(context);
  vm.runInContext(`${source}\n;globalThis.__exports={${names.join(',')}};`, context);
  return context.__exports;
}
