import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';
import {build} from 'esbuild';
export function compile(extra={}) {
 const input={language:'Solidity',sources:{'AgoraVault.sol':{content:fs.readFileSync('contracts/AgoraVault.sol','utf8')},...extra},settings:{optimizer:{enabled:true,runs:200},evmVersion:'shanghai',outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}};
 const result=JSON.parse(solc.compile(JSON.stringify(input),{import:p=>{try{return {contents:fs.readFileSync(path.join('node_modules',p),'utf8')}}catch{return {error:'Import not found: '+p}}}}));
 const errors=(result.errors||[]).filter(e=>e.severity==='error');if(errors.length)throw Error(errors.map(e=>e.formattedMessage).join('\n'));
 return result.contracts;
}
if(process.argv[1]===new URL(import.meta.url).pathname){
 fs.mkdirSync('artifacts',{recursive:true});
 const all=compile();for(const [name,c] of Object.entries(all['AgoraVault.sol']))fs.writeFileSync(`artifacts/${name}.json`,JSON.stringify({abi:c.abi,bytecode:'0x'+c.evm.bytecode.object},null,2));
 if(fs.existsSync('src/browser.mjs'))await build({entryPoints:['src/browser.mjs'],bundle:true,format:'esm',minify:true,outfile:'public/app.js'});
 console.log('Contracts compiled and browser bundle built.');
}
