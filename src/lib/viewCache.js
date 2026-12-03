// Guarda a última versão de um ecrã no dispositivo, para o mostrar de imediato
// na visita seguinte enquanto os dados se atualizam em segundo plano.
const PREFIX='uf-view:';
export function readViewCache(key){
 try{const raw=localStorage.getItem(PREFIX+key);return raw?JSON.parse(raw):null;}catch{return null;}
}
export function writeViewCache(key,value){
 try{localStorage.setItem(PREFIX+key,JSON.stringify(value));}catch{/* armazenamento cheio ou indisponível */}
}
export function clearViewCache(){
 try{Object.keys(localStorage).filter(k=>k.startsWith(PREFIX)).forEach(k=>localStorage.removeItem(k));}catch{/* ignorar */}
}
