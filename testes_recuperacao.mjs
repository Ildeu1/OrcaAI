import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, readdirSync, copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {scryptSync} from 'node:crypto';

const dir=mkdtempSync(join(tmpdir(),'orca-restauro-'));
process.env.ORCA_DB_PATH=join(dir,'piloto.sqlite');
try {
 const {db, register, createSession, putSnapshot}=await import('./src/db.mjs');
 assert.throws(()=>register('teste@example.invalid','123456'),/15/);
 const user=register('teste@example.invalid','Frase longa para teste');
 const token=createSession(user.id);
 putSnapshot(user.id,{business:{name:'Teste'},quotes:[{id:'orcamento-ficticio'}],nextNumber:2});
 // Reconstitui uma conta anterior à migração com uma sessão aberta.
 const salt=db.prepare('SELECT salt FROM users WHERE id=?').get(user.id).salt;
 db.prepare('UPDATE users SET passhash=? WHERE id=?').run(scryptSync('123456',Buffer.from(salt,'hex'),64).toString('hex'),user.id);
 db.exec('DELETE FROM migrations');
 const backupDir=join(dir,'copias');
 const copied=spawnSync(process.execPath,['backup.mjs'],{env:{...process.env,ORCA_BACKUP_DIR:backupDir}});
 assert.equal(copied.status,0);
 db.close();
 const target=join(dir,'restaurado.sqlite');
 copyFileSync(join(backupDir,readdirSync(backupDir)[0]),target);
 const restored=new DatabaseSync(target,{readOnly:true});
 assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 restored.close();
 const check=spawnSync(process.execPath,['--input-type=module','-e',`
  import assert from 'node:assert/strict';
  import {verifyCredentials,sessionUser,changePassword,readSnapshot,db} from './src/db.mjs';
  const legacy=verifyCredentials('teste@example.invalid','123456');
  assert.equal(legacy.must_change_password,1);
  assert.equal(sessionUser(process.env.TEST_TOKEN),null);
  assert.equal(readSnapshot(legacy.id).quotes[0].id,'orcamento-ficticio');
  assert.throws(()=>changePassword(legacy.id,'123456','curta'),/15/);
  changePassword(legacy.id,'123456','Frase de teste para renovação');
  assert.equal(verifyCredentials(legacy.email,'Frase de teste para renovação').must_change_password,0);
  db.close();
 `],{env:{...process.env,ORCA_DB_PATH:target,TEST_TOKEN:token},encoding:'utf8'});
 assert.equal(check.status,0,check.stderr);
 console.log('Backup SQLite, restauração isolada, migração de senha antiga e revogação da sessão: OK');
}finally{rmSync(dir,{recursive:true,force:true})}
