import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHmac} from 'node:crypto';
import {createServer} from 'node:net';
const temp=mkdtempSync(join(tmpdir(),'orca-test-'));
const port=await new Promise(resolve=>{const x=createServer();x.listen(0,'127.0.0.1',()=>{let p=x.address().port;x.close(()=>resolve(p))})});
const env={...process.env,PORT:String(port),ORCA_DB_PATH:join(temp,'data.sqlite'),OPENAI_API_KEY:'',CAKTO_PRODUCT_ID:'p-teste',CAKTO_OFFER_ID:'oferta-teste',CAKTO_REGULAR_OFFER_ID:'regular',CAKTO_WEBHOOK_SECRET:'segredo-para-testes',ORCA_CAKTO_LIVE:'1'};
const app=spawn(process.execPath,['server.mjs'],{env,stdio:'ignore'});
const url=`http://127.0.0.1:${port}`;
const request=async(path,init={})=>{let r=await fetch(url+path,init);let j=await r.json();return [r,j]};
const body=(o)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)});
function wh(event,data,alter=false){let raw=JSON.stringify({event,data,secret:env.CAKTO_WEBHOOK_SECRET}),timestamp=String(Math.floor(Date.now()/1000));let digest='v1='+createHmac('sha256',env.CAKTO_WEBHOOK_SECRET).update(timestamp+'.'+raw).digest('hex');return {method:'POST',headers:{'Content-Type':'application/json','X-Cakto-Timestamp':timestamp,'X-Cakto-Signature':alter?'v1='+'0'.repeat(64):digest},body:raw}}
let cookie='';const auth=(o)=>({...o,headers:{...(o.headers||{}),Cookie:cookie}});
try{
 let online=false;for(let i=0;i<40;i++){try{let r=await fetch(url);if(r.ok){online=true;break}}catch{}await new Promise(r=>setTimeout(r,100))}assert.ok(online,'Servidor não iniciou');
 const email='assinante.testes@example.com';let [r,j]=await request('/api/auth/signup',body({email,password:'senha-forte-123456'}));assert.equal(r.status,201);cookie=r.headers.get('set-cookie')?.split(';')[0];assert.ok(cookie);
 [r,j]=await request('/api/state',auth({}));assert.equal(r.status,402);
 const cmd=spawnSync(process.execPath,['manage.mjs','verify',email],{env,encoding:'utf8'});assert.equal(cmd.status,0,cmd.stderr);
 const data={id:'pedido-1',status:'waiting_payment',product:{id:'p-teste'},offer:{id:'oferta-teste'},paymentMethod:'pix_auto',currency:'BRL',amount:19.9,customer:{email},subscription:{id:'sub-1'}};
 [r,j]=await request('/webhooks/cakto',wh('pix_gerado',data));assert.equal(r.status,200);assert.equal(j.results[0],'ignored');
 [r,j]=await request('/api/me',auth({}));assert.equal(j.user.access,false);
 [r,j]=await request('/webhooks/cakto',wh('purchase_approved',{...data,status:'paid'},true));assert.equal(r.status,401);
 [r,j]=await request('/webhooks/cakto',wh('purchase_approved',{...data,status:'paid'}));assert.equal(j.results[0],'activated');
 [r,j]=await request('/api/me',auth({}));assert.equal(j.user.access,true);let until=j.user.until;
 [r,j]=await request('/webhooks/cakto',wh('subscription_renewed',{...data,status:'paid'}));assert.equal(j.results[0],'already_credited');
 [r,j]=await request('/api/me',auth({}));assert.equal(j.user.until,until);
 [r,j]=await request('/api/state',auth(body({state:{business:{name:'Empresa Teste'},quotes:[],nextNumber:1}})));assert.equal(r.status,200);
 [r,j]=await request('/api/state',auth({}));assert.equal(j.state.business.name,'Empresa Teste');
 const regular={...data,id:'regular-1',offer:{id:'regular'},status:'paid'};
 [r,j]=await request('/webhooks/cakto',wh('purchase_approved',regular));assert.equal(j.results[0],'ignored');
 [r,j]=await request('/webhooks/cakto',wh('purchase_approved',{...regular,id:'regular-2',paymentMethod:'credit_card',amount:24.90}));assert.equal(j.results[0],'unmatched_or_wrong_payment');
 [r,j]=await request('/webhooks/cakto',wh('purchase_approved',{...regular,id:'regular-3',amount:24.90}));assert.equal(j.results[0],'activated');
 [r,j]=await request('/webhooks/cakto',wh('subscription_canceled',{...data,status:'canceled'}));assert.equal(j.results[0],'blocked');
 [r,j]=await request('/api/me',auth({}));assert.equal(j.user.access,false);
 console.log('Orça.AI V1.2 — 13 verificações integradas aprovadas. Nenhum pagamento efetuado.');
}catch(e){console.error('Falha no teste:',e);process.exitCode=1}
finally{app.kill('SIGTERM');rmSync(temp,{recursive:true,force:true})}
