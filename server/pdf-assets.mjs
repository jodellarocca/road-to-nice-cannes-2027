import {statSync} from 'node:fs';
import {resolve} from 'node:path';
export const pdfAssets=['pdf.mjs','pdf.worker.mjs'];
export function pdfAssetsReady(root){try{return pdfAssets.every(file=>{const s=statSync(resolve(root,'node_modules/pdfjs-dist/build',file));return s.isFile()&&s.size>0})}catch{return false}}
