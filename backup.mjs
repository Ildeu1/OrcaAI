/** Backup local consistente do banco SQLite. Nunca envia dados para rede. */
import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync} from 'node:fs';
import {join,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadEnvFile} from 'node:process';
const base=resolve(fileURLToPath(new URL('.',import.meta.url)));
if(existsSync(join(base,'.env')))loadEnvFile(join(base,'.env'));
const configured=process.env.ORCA_DB_PATH||'./data/orcai.sqlite';
const path=isAbsolute(configured)?configured:resolve(base,configured);
if(!existsSync(path)){console.error('O banco de dados ainda não existe nesta instalação. Verifique a pasta.');process.exit(1)}
process.umask(0o077);
const target=process.env.ORCA_BACKUP_DIR || (process.env.ORCA_DEPLOY_MODE==='hosted_pilot'?join(process.env.ORCA_DATA_ROOT||'/data','backups'):join(base,'BACKUPS_PRIVADOS'));mkdirSync(target,{recursive:true});
const stamp=new Date().toISOString().replaceAll(':','-').replaceAll('.','-');
const destination=join(target,`orcai_backup_${stamp}.sqlite`);
const db=new DatabaseSync(path,{readOnly:true});
try{
 // O SQLite cria uma cópia consistente, inclusive se o banco original utiliza WAL.
 db.exec(`VACUUM INTO '${destination.replaceAll("'","''")}'`);
 const copy=new DatabaseSync(destination,{readOnly:true});
 try {if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Falha de integridade na cópia');} finally {copy.close()}
 console.log('BACKUP CONCLUIDO:');console.log(destination);
 console.log('ATENCAO: o backup contem dados pessoais e hashes de senha. Mantenha-o privado.');
}finally{db.close()}
