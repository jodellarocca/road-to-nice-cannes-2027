// Startup fallback only for missing assets. Normal deployment installs dependencies during build.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {pdfAssetsReady} from './pdf-assets.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
if(!pdfAssetsReady(root)){
 console.info('ROAD PDF: dépendance absente ; tentative bornée d’installation.');
 // Do not pass OAuth, service-account, or application secrets to the subprocess.
 const env=Object.fromEntries(['PATH','HOME','USERPROFILE','SystemRoot','TEMP','TMP','TMPDIR'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
 const result=spawnSync(process.platform==='win32'?'npm.cmd':'npm',['install','--ignore-scripts','--no-audit','--no-fund','--package-lock=false','--omit=optional','--registry=https://registry.npmjs.org'],{cwd:root,env,timeout:75000,stdio:'ignore',windowsHide:true});
 if(result.status!==0||!pdfAssetsReady(root))console.warn('ROAD PDF: installation non confirmée. L’application reste disponible ; vérifier la commande de build Render.');
 else console.info('ROAD PDF: lecteur local disponible.');
}
