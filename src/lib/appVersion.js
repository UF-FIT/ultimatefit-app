// Compara os ficheiros do index.html publicado com os que esta página carregou.
// O nome de cada ficheiro em /assets/ muda sempre que o seu conteúdo muda.
export function assetPaths(html = '') {
  const paths = new Set();
  for (const [tag] of String(html).matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    if (/^<link/i.test(tag) && !/\brel=["']?stylesheet/i.test(tag)) continue;
    const path = tag.match(/\b(?:src|href)=["']([^"']*\/assets\/[^"'?#]+\.(?:js|css))/i)?.[1];
    if (path) paths.add(path.replace(/^https?:\/\/[^/]+/i, ''));
  }
  return [...paths];
}

// Só há versão nova se o HTML publicado pedir um ficheiro que esta página não carregou.
// Sem ficheiros reconhecíveis (página de erro, modo de desenvolvimento) não se avisa.
export function hasNewVersion(publishedHtml, loadedPaths) {
  const loaded = new Set(loadedPaths);
  if (!loaded.size) return false;
  return assetPaths(publishedHtml).some(path => !loaded.has(path));
}
