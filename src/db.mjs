import {DatabaseSync} from 'node:sqlite';
import {randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';

const path=resolve(process.env.ORCA_DB_PATH || './data/orcai.sqlite');
mkdirSync(dirname(path),{recursive:true});
export const db=new DatabaseSync(path);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, passhash TEXT NOT NULL,
 verified_at TEXT, paid_until TEXT, pilot_until TEXT, subscription_id TEXT, blocked INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL, must_change_password INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS snapshots (user_id TEXT PRIMARY KEY, contents TEXT NOT NULL, updated_at TEXT NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS payments (order_id TEXT PRIMARY KEY, user_id TEXT, subscription_id TEXT, paid_at TEXT, amount_cents INTEGER, FOREIGN KEY(user_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS webhook_events (event_key TEXT PRIMARY KEY, event_name TEXT NOT NULL, order_id TEXT, result TEXT NOT NULL, received_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ai_usage (user_id TEXT NOT NULL, ym TEXT NOT NULL, kind TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id,ym,kind));`);
// Migração compatível com bancos V1.2; preserva contas, orçamentos e pagamentos existentes.
if(!db.prepare('PRAGMA table_info(users)').all().some(x=>x.name==='must_change_password')){
 db.exec('ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0');
}
// O hash não informa o tamanho da senha antiga. Migração única e atômica.
db.exec('BEGIN IMMEDIATE');
try {
 db.exec('CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)');
 const migrated=db.prepare("INSERT OR IGNORE INTO migrations VALUES ('password_min15')").run();
 if(migrated.changes) db.exec('UPDATE users SET must_change_password=1; DELETE FROM sessions');
 db.exec('COMMIT');
} catch(error){db.exec('ROLLBACK');throw error}
const normalEmail = v => String(v||'').trim().toLowerCase();
export function safeEmail(v){let email=normalEmail(v);return /^(?=.{5,160}$)[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:null;}
function passHash(pass,salt){return scryptSync(pass,Buffer.from(salt,'hex'),64).toString('hex')}
export function register(email,password){email=safeEmail(email);if(!email||typeof password!=='string'||Array.from(password).length<15||password.length>128)throw Object.assign(Error('Informe e-mail válido e senha de 15 a 128 caracteres.'),{status:422});
 const salt=randomBytes(24).toString('hex'),id=randomUUID();try{db.prepare('INSERT INTO users(id,email,salt,passhash,created_at) VALUES(?,?,?,?,?)').run(id,email,salt,passHash(password,salt),new Date().toISOString());}
 catch(e){if(String(e.message).includes('UNIQUE'))throw Object.assign(Error('E-mail já cadastrado.'),{status:409});throw e}
 return getUser(id);}
export function getUser(id){return db.prepare('SELECT id,email,verified_at,paid_until,pilot_until,blocked,subscription_id,must_change_password FROM users WHERE id=?').get(id)||null}
export function getByEmail(email){return db.prepare('SELECT * FROM users WHERE email=?').get(normalEmail(email))||null}
export function verifyCredentials(email, password){let u=getByEmail(email);if(!u||typeof password!=='string')return null;let actual=Buffer.from(u.passhash,'hex'),expected=Buffer.from(passHash(password,u.salt),'hex');return actual.length===expected.length && timingSafeEqual(actual,expected)?getUser(u.id):null}
export function changePassword(userId,currentPassword,newPassword){
 if(typeof newPassword!=='string'||Array.from(newPassword).length<15||newPassword.length>128)throw Object.assign(Error('A nova senha deve ter entre 15 e 128 caracteres.'),{status:422});
 const old=db.prepare('SELECT * FROM users WHERE id=?').get(userId);
 if(!old||typeof currentPassword!=='string')throw Object.assign(Error('Senha atual incorreta.'),{status:401});
 const actual=Buffer.from(old.passhash,'hex'),expected=Buffer.from(passHash(currentPassword,old.salt),'hex');
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw Object.assign(Error('Senha atual incorreta.'),{status:401});
 if(currentPassword===newPassword)throw Object.assign(Error('A nova senha precisa ser diferente da atual.'),{status:422});
 const salt=randomBytes(24).toString('hex');db.exec('BEGIN IMMEDIATE');
 try{db.prepare('UPDATE users SET salt=?,passhash=?,must_change_password=0 WHERE id=?').run(salt,passHash(newPassword,salt),userId);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);db.exec('COMMIT');}
 catch(e){db.exec('ROLLBACK');throw e}
 return true;
}
export function adminResetPassword(email){
 const u=getByEmail(email);if(!u)throw Error('Conta inexistente');
 const temporary=randomBytes(24).toString('base64url'),salt=randomBytes(24).toString('hex');
 db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE users SET salt=?,passhash=?,must_change_password=1 WHERE id=?').run(salt,passHash(temporary,salt),u.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e}
 return temporary;
}
export function createSession(userId){let token=randomBytes(32).toString('base64url'),hash=sha(token);let expires=Date.now()+7*86400000;db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash,userId,expires);return token;}
export const sha=v=>createHash('sha256').update(v).digest('hex');
export function sessionUser(token){if(typeof token!=='string'||token.length<20)return null;let row=db.prepare('SELECT user_id,expires_at FROM sessions WHERE token_hash=?').get(sha(token));if(!row||row.expires_at<Date.now())return null;return getUser(row.user_id)}
export function destroySession(token){if(token)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token))}
export function entitled(u){return !!u && !!u.verified_at && !u.blocked && ([u.paid_until,u.pilot_until].some(d=>d&&Date.parse(d)>Date.now()))}
export function entitlementKind(u){if(!entitled(u))return 'pending';return u.paid_until&&Date.parse(u.paid_until)>Date.now()?'paid':'pilot'}
export function readSnapshot(id){const row=db.prepare('SELECT contents FROM snapshots WHERE user_id=?').get(id);return row?JSON.parse(row.contents):null}
export function putSnapshot(id, data){if(!data||!data.business||!Array.isArray(data.quotes)||!Number.isInteger(data.nextNumber)||data.quotes.length>3000)throw Object.assign(Error('Dados inválidos.'),{status:422});
 const contents=JSON.stringify({business:data.business,quotes:data.quotes,nextNumber:data.nextNumber});if(contents.length>1500000)throw Object.assign(Error('Arquivo maior que o limite (1,5 MB).'),{status:413});
 db.prepare('INSERT INTO snapshots(user_id,contents,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET contents=excluded.contents,updated_at=excluded.updated_at').run(id,contents,new Date().toISOString());}
export function useQuota(id,kind,limit=30){const ym=new Date().toISOString().slice(0,7);let row=db.prepare('SELECT count FROM ai_usage WHERE user_id=? AND ym=? AND kind=?').get(id,ym,kind);if((row?.count||0)>=limit)return false;db.prepare('INSERT INTO ai_usage(user_id,ym,kind,count) VALUES(?,?,?,1) ON CONFLICT(user_id,ym,kind) DO UPDATE SET count=count+1').run(id,ym,kind);return true}
export function countQuota(id,kind){const ym=new Date().toISOString().slice(0,7);return db.prepare('SELECT count FROM ai_usage WHERE user_id=? AND ym=? AND kind=?').get(id,ym,kind)?.count||0}
export function addCalendarMonth(iso){let d=new Date(iso); if(!Number.isFinite(+d))d=new Date();const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);const max=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,max));return d.toISOString()}
export function applyCaktoEvent(payload, productId,offerId,regularOfferId){
 const name=String(payload.event||''), objects=Array.isArray(payload.data)?payload.data:[payload.data];let results=[];
 db.exec('BEGIN IMMEDIATE');
 try {
 for (let o of objects){if(!o||typeof o!=='object'||!o.id){results.push('ignored_invalid');continue}
   let sub=typeof o.subscription==='object'&&o.subscription?String(o.subscription.id||''):'';
   const eventKey=sha(`${name}|${o.id}|${o.subscription_period??''}|${o.status??''}`);
   if(db.prepare('SELECT event_key FROM webhook_events WHERE event_key=?').get(eventKey)){results.push('duplicate');continue}
   let result='ignored';const offer = String(o.offer?.id || '');
   const cents = offer && offer === regularOfferId ? 2490 : offer && offer === offerId ? 1990 : 0;
   const correctProduct = cents > 0 && String(o.product?.id || '') === productId;
   const paymentType=['pix_auto','pix'].includes(o.paymentMethod);
   const email=safeEmail(o.customer?.email);const user=email?getByEmail(email):null;
   if(correctProduct && paymentType && sub && user){
     if(['purchase_approved','subscription_renewed','subscription_late_recovered'].includes(name) && o.status==='paid' && o.currency==='BRL' && Number(o.amount)===cents/100){
       if(db.prepare('SELECT order_id FROM payments WHERE order_id=?').get(String(o.id))){result='already_credited'}
       else {
         // pagamentos posteriores a um cancelamento não podem reativar sem verificação operacional
         const wasBlocked=!!user.blocked;
         db.prepare('INSERT INTO payments(order_id,user_id,subscription_id,paid_at,amount_cents) VALUES(?,?,?,?,?)').run(String(o.id),user.id,sub,String(o.paidAt||new Date().toISOString()),cents);
         if(!wasBlocked){const old=user.paid_until&&Date.parse(user.paid_until)>Date.now()?user.paid_until:new Date().toISOString();
           db.prepare('UPDATE users SET paid_until=?,subscription_id=? WHERE id=?').run(addCalendarMonth(old),sub,user.id);result='activated'}
         else result='paid_but_blocked_review';
       }
     } else if(['subscription_canceled','subscription_paused','refund','chargeback'].includes(name)){
       // Suspensão conservadora: nunca reative automaticamente via evento de reativação sem nova cobrança.
       if(!user.subscription_id||user.subscription_id===sub){db.prepare('UPDATE users SET blocked=1 WHERE id=?').run(user.id);result='blocked';}
     } else if(['subscription_late','subscription_renewal_refused'].includes(name)){
       result='awaiting_reconciliation'; // prazo pago atual expira normalmente; sem extensão
     }
   } else if(correctProduct) result='unmatched_or_wrong_payment';
   db.prepare('INSERT INTO webhook_events VALUES(?,?,?,?,?)').run(eventKey,name,String(o.id),result,new Date().toISOString());results.push(result);
 }
 db.exec('COMMIT');
 } catch(error){db.exec('ROLLBACK');throw error}
 return results;
}
export function adminPilot(email,days){const u=getByEmail(email);if(!u)throw Error('Conta inexistente');if(!Number.isInteger(days)||days<1||days>30)throw Error('Prazo entre 1 e 30 dias');let expiry=new Date(Date.now()+days*86400000).toISOString();db.prepare('UPDATE users SET verified_at=COALESCE(verified_at,?),pilot_until=?,blocked=0 WHERE id=?').run(new Date().toISOString(),expiry,u.id);return getUser(u.id)}
export function adminVerify(email){const u=getByEmail(email);if(!u)throw Error('Conta inexistente');db.prepare('UPDATE users SET verified_at=COALESCE(verified_at,?) WHERE id=?').run(new Date().toISOString(),u.id);return getUser(u.id)}
export function listUsers(){return db.prepare('SELECT id,email,verified_at,paid_until,pilot_until,blocked,subscription_id FROM users ORDER BY created_at DESC').all()}
