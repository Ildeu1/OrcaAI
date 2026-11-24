/* Comandos administrativos LOCAIS apenas. Não expor pela web. */
import {loadEnvFile} from 'node:process';
import {existsSync} from 'node:fs';
import {resolve,join,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';
const base=resolve(fileURLToPath(new URL('.',import.meta.url)));
if(existsSync(join(base,'.env')))loadEnvFile(join(base,'.env'));
const dbPath=process.env.ORCA_DB_PATH||'./data/orcai.sqlite';process.env.ORCA_DB_PATH=isAbsolute(dbPath)?dbPath:resolve(base,dbPath);
const {adminPilot,adminVerify,listUsers,adminResetPassword}=await import('./src/db.mjs');
let [command,email,arg]=process.argv.slice(2);
try{
 if(command==='list')console.table(listUsers().map(({email,verified_at,paid_until,pilot_until,blocked})=>({email,verificado:!!verified_at,pagoAte:paid_until,testeAte:pilot_until,bloqueado:!!blocked})));
 else if(command==='pilot')console.log('Acesso PILOTO (não é pagamento):',adminPilot(email,Number(arg||7)));
 else if(command==='verify')console.log('E-mail marcado como conferido administrativamente:',adminVerify(email));
 else if(command==='reset-password'){
   if(!email){throw Error('Informe o e-mail da conta para redefinir a senha.')};
   const rl=createInterface({input:process.stdin,output:process.stdout});
   let answer;try{answer=await rl.question(`Redefinir a senha de ${email}? Digite CONFIRMAR: `)}finally{rl.close()}
   if(answer.trim()!=='CONFIRMAR')throw Error('Operação cancelada, nenhuma alteração realizada.');
   const temporary=adminResetPassword(email);
   console.log('SENHA PROVISÓRIA (exibida apenas aqui): '+temporary);
   console.log('Entre no aplicativo e escolha imediatamente uma nova senha. Sessões anteriores foram invalidadas.');
 }
 else console.log('Uso: node manage.mjs list | pilot EMAIL 7 | verify EMAIL | reset-password EMAIL');
}catch(e){console.error(e.message);process.exitCode=1}
