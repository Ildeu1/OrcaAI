import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import http from 'node:http';
const temp=mkdtempSync(join(tmpdir(),'orcai-v15-test-'));
const port=await new Promise(resolve=>{let s=createServer();s.listen(0,'127.0.0.1',()=>{let port=s.address().port;s.close(()=>resolve(port))})});
const env={...process.env,PORT:String(port),ORCA_DEPLOY_MODE:'hosted_pilot',ORCA_HTTPS:'1',ORCA_PUBLIC_ORIGIN:'https://piloto.orca.invalid',ORCA_DATA_ROOT:temp,ORCA_DB_PATH:join(temp,'orcai.sqlite'),ORCA_PILOT_EMAILS:'convidado@example.com',OPENAI_API_KEY:'',CAKTO_PRODUCT_ID:'',CAKTO_OFFER_ID:'',CAKTO_WEBHOOK_SECRET:'',ORCA_CAKTO_LIVE:'0'};
const child=spawn(process.execPath,['server.mjs'],{env,stdio:'pipe'});
let log='';child.stderr.on('data',b=>log+=b);child.stdout.on('data',b=>log+=b);
const origin=`http://127.0.0.1:${port}`;
const request=(p,opts={})=>new Promise((resolve,reject)=>{
 const raw=opts.body||'';
 const headers={Host:'piloto.orca.invalid',...(opts.headers||{})};
 if(raw)headers['Content-Length']=Buffer.byteLength(raw);
 const req=http.request({hostname:'127.0.0.1',port,method:opts.method||'GET',path:p,headers},res=>{
  let chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>{
   let content=Buffer.concat(chunks).toString('utf8'),value=null;
   try{value=JSON.parse(content)}catch{}
   resolve([{status:res.statusCode,headers:{get:k=>res.headers[k.toLowerCase()]}},value]);
  });
 });
 req.on('error',reject);req.end(raw);
});
const post=(o)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)});
try{
 let ready=false;
 for(let n=0;n<80;n++){
  if(child.exitCode!==null)break;
  try{const r=await fetch(origin+'/healthz');if(r.ok){ready=true;break}}catch{}
  await new Promise(r=>setTimeout(r,90));
 }
 assert.ok(ready,`Servidor não iniciou: ${log}`);
 let [r,j]=await request('/api/auth/signup',post({email:'nao-convidado@example.com',password:'SenhaTesteMuitoSegura123'}));
 assert.equal(r.status,403,'Cadastro deve ser permitido apenas por convite');
 [r,j]=await request('/api/auth/signup',post({email:'convidado@example.com',password:'SenhaTesteMuitoSegura123'}));
 assert.equal(r.status,201,'Cadastro convidado deve funcionar');
 assert.ok(String(r.headers.get('set-cookie')).includes('Secure'),'Cookie seguro deve exigir HTTPS no navegador');
 const cookie=String(r.headers.get('set-cookie')).split(';')[0];
 [r,j]=await request('/api/me',{headers:{Cookie:cookie}});assert.equal(r.status,200);assert.equal(j.user.access,false);
 const admin=spawnSync(process.execPath,['manage.mjs','pilot','convidado@example.com','7'],{env,encoding:'utf8'});
 assert.equal(admin.status,0,admin.stderr);
 [r,j]=await request('/api/me',{headers:{Cookie:cookie}});assert.equal(j.user.access,true);
 [r,j]=await request('/api/state',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({state:{business:{name:'Teste piloto'},quotes:[],nextNumber:1}})});assert.equal(r.status,200);
 [r,j]=await request('/api/state',{headers:{Cookie:cookie}});assert.equal(j.state.business.name,'Teste piloto');
 [r,j]=await request('/',{headers:{Host:'dominio-desconhecido.invalid'}});assert.equal(r.status,421);
 [r,j]=await request('/api/status',{headers:{Cookie:cookie}});assert.equal(j.pixIntegration,false);
 [r,j]=await request('/webhooks/cakto',post({event:'purchase_approved',data:{id:'fake'}}));assert.equal(r.status,503);
 console.log('Orça.AI V1.5: piloto hospedado restrito, cookie Secure, Host, banco persistente e Cakto desligada: APROVADOS');
}finally{
 child.kill('SIGTERM');
 rmSync(temp,{recursive:true,force:true});
}
