/* Orça.AI V1.5 - candidato de hospedagem para piloto restrito, Pix real DESLIGADO por padrão. */
import http from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,extname,join,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadEnvFile} from 'node:process';
import {randomBytes} from 'node:crypto';
import {extractQuote,transcribeAudio} from './src/ai.mjs';
import {verifyCakto} from './src/cakto.mjs';
const base=resolve(fileURLToPath(new URL('.',import.meta.url)));
if(existsSync(join(base,'.env')))loadEnvFile(join(base,'.env'));
// O piloto hospedado não pode iniciar sem disco persistente, HTTPS e uma lista de usuários autorizados.
const hosted=process.env.ORCA_DEPLOY_MODE==='hosted_pilot';
if(process.env.ORCA_DEPLOY_MODE && !['local','hosted_pilot'].includes(process.env.ORCA_DEPLOY_MODE))throw Error('ORCA_DEPLOY_MODE inválido');
const configuredDB=process.env.ORCA_DB_PATH||'./data/orcai.sqlite';
process.env.ORCA_DB_PATH=isAbsolute(configuredDB)?configuredDB:resolve(base,configuredDB);
const dataRoot=resolve(process.env.ORCA_DATA_ROOT||'/data');
const allowedEmails=new Set(String(process.env.ORCA_PILOT_EMAILS||'').split(',').map(v=>v.trim().toLowerCase()).filter(Boolean));
const publicOrigin=String(process.env.ORCA_PUBLIC_ORIGIN||(process.env.RAILWAY_PUBLIC_DOMAIN?`https://${process.env.RAILWAY_PUBLIC_DOMAIN}`:'')).trim();
let publicHost='';
if(hosted){
  if(process.env.ORCA_HTTPS!=='1')throw Error('Hospedagem exige ORCA_HTTPS=1');
  if(process.env.RAILWAY_ENVIRONMENT_ID && process.env.RAILWAY_VOLUME_MOUNT_PATH!==dataRoot)throw Error('Volume Railway ausente ou montado fora da raiz configurada');
  if(!isAbsolute(configuredDB))throw Error('Hospedagem exige ORCA_DB_PATH absoluto no volume persistente');
  if(!existsSync(dataRoot) || !process.env.ORCA_DB_PATH.startsWith(dataRoot+sep))throw Error('Banco de dados deve estar dentro do volume persistente ORCA_DATA_ROOT');
  if(!publicOrigin.startsWith('https://') || new URL(publicOrigin).pathname!=='/' || new URL(publicOrigin).search)throw Error('ORCA_PUBLIC_ORIGIN deve ser uma URL HTTPS sem caminho');
  publicHost=new URL(publicOrigin).host;
  if(!allowedEmails.size)throw Error('Configure ORCA_PILOT_EMAILS para restringir o piloto público');
}
const {register,verifyCredentials,getUser,createSession,sessionUser,destroySession,changePassword,entitled,entitlementKind,readSnapshot,putSnapshot,useQuota,countQuota,applyCaktoEvent}=await import('./src/db.mjs');
const root=join(base,'public');const PORT=Number(process.env.PORT||8787),HOST=hosted?'0.0.0.0':'127.0.0.1';
const apiKey=process.env.OPENAI_API_KEY?.trim();
const webSecret=process.env.CAKTO_WEBHOOK_SECRET?.trim();
const productId=process.env.CAKTO_PRODUCT_ID?.trim();const offerId=process.env.CAKTO_OFFER_ID?.trim();
const regularOfferId=process.env.CAKTO_REGULAR_OFFER_ID?.trim();
if(regularOfferId && regularOfferId===offerId)throw Error("As ofertas regular e promocional devem ser distintas");
const configured=process.env.ORCA_CAKTO_LIVE==='1'&&!!(webSecret&&productId&&(regularOfferId||offerId)&&!webSecret.startsWith('substitua_')); // manter 0 até validar contrato real de eventos
const checkout=process.env.ORCA_CHECKOUT_URL?.trim();
const verifiedCheckout=(()=>{try{const u=new URL(checkout);return u.protocol==='https:'&&u.hostname==='pay.cakto.com.br'?u.href:null}catch{return null}})();
const mime={'.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.js':'text/javascript; charset=utf-8','.png':'image/png'};
const allowed=new Map([['/','index.html'],['/index.html','index.html'],['/icon.svg','icon.svg'],['/manifest.webmanifest','manifest.webmanifest'],['/icon-192.png','icon-192.png'],['/icon-512.png','icon-512.png'],['/sw.js','sw.js']]);
const headers={'Permissions-Policy':'camera=(), geolocation=(), payment=()','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; connect-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'",...(hosted?{'Strict-Transport-Security':'max-age=86400'}:{})};
const send=(res,code,data,other={})=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers,...other});res.end(JSON.stringify(data))};
async function body(req,max=25000){let all=[],length=0;for await(let buf of req){length+=buf.length;if(length>max)throw Object.assign(Error('Requisição grande demais.'),{status:413});all.push(buf)}return Buffer.concat(all)}
const json=async req=>{if(!String(req.headers['content-type']||'').startsWith('application/json'))throw Object.assign(Error('Envie JSON.'),{status:415});return JSON.parse((await body(req,1600000)).toString('utf8'))};
const cookies=req=>Object.fromEntries(String(req.headers.cookie||'').split(';').map(x=>x.trim().split('=').slice(0,2)).filter(x=>x.length===2));
const session=req=>cookies(req).orcai_session;
const secureCookie=process.env.ORCA_HTTPS==='1'?'; Secure':'';
const cookie=t=>`orcai_session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${secureCookie}`;
const clearedCookie=()=>`orcai_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secureCookie}`;
const csrfOk=req=>{const origin=req.headers.origin;if(!origin)return true;try{let u=new URL(origin);const host=req.headers.host;return u.host===host&&(u.protocol==='http:'||u.protocol==='https:')}catch{return false}};
const counters=new Map();function rate(req,kind,limit=20){let key=(req.socket.remoteAddress||'local')+'|'+kind,now=Date.now(),entry=counters.get(key);if(!entry||now-entry.from>3600000){entry={from:now,count:0};counters.set(key,entry)}return ++entry.count<=limit}
const profile=u=>({id:u.id,email:u.email,passwordChangeRequired:!!u.must_change_password,verified:!!u.verified_at,access:entitled(u)&&!u.must_change_password,kind:entitlementKind(u),until:u.paid_until||u.pilot_until||null,checkout:configured?verifiedCheckout:null,aiEnabled:!!apiKey,usedQuotes:countQuota(u.id,'extract'),monthlyLimit:15,paymentConfigured:configured});
const server=http.createServer(async(req,res)=>{
 const path=String(req.url||'').split('?')[0];const isPost=req.method==='POST';
 try{
  if(req.method==='GET'&&path==='/healthz')return send(res,200,{ok:true});
  // Não aceita Host estranho (protege contra roteamento indevido e URLs maliciosas no proxy).
  if(hosted && req.headers.host!==publicHost)return send(res,421,{error:'Domínio não autorizado.'});
  if(req.method==='GET'&&allowed.has(path)){
   let n=allowed.get(path);res.writeHead(200,{'Content-Type':mime[extname(n)],...headers,'Cache-Control':'no-store'});res.end(readFileSync(join(root,n)));return
  }
  if(isPost&&path==='/webhooks/cakto'){
    if(!configured)return send(res,503,{error:'Integração de cobrança ainda não configurada.'});
    let raw=await body(req,100000);
    if(!verifyCakto(raw,req.headers['x-cakto-timestamp'],req.headers['x-cakto-signature'],webSecret))return send(res,401,{error:'Assinatura inválida.'});
    let event=JSON.parse(raw.toString('utf8'));
    const results=applyCaktoEvent(event,productId,offerId,regularOfferId);
    return send(res,200,{accepted:true,results});
  }
  if(isPost&&!csrfOk(req))return send(res,403,{error:'Origem não autorizada.'});
  if(isPost&&path==='/api/auth/signup'){
    if(!rate(req,'signup',7))return send(res,429,{error:'Muitas tentativas. Aguarde.'});let d=await json(req);
    if(hosted&&!allowedEmails.has(String(d.email||'').trim().toLowerCase()))return send(res,403,{error:'Cadastro disponível apenas para convidados do piloto.'});
    let u=register(d.email,d.password),t=createSession(u.id);return send(res,201,{user:profile(u)},{'Set-Cookie':cookie(t)});
  }
  if(isPost&&path==='/api/auth/login'){
    if(!rate(req,'login',20))return send(res,429,{error:'Muitas tentativas. Aguarde.'});let d=await json(req);
    if(hosted&&!allowedEmails.has(String(d.email||'').trim().toLowerCase()))return send(res,401,{error:'E-mail ou senha incorretos.'});
    let u=verifyCredentials(d.email,d.password);if(!u)return send(res,401,{error:'E-mail ou senha incorretos.'});let t=createSession(u.id);return send(res,200,{user:profile(u)},{'Set-Cookie':cookie(t)});
  }
  if(isPost&&path==='/api/auth/logout'){destroySession(session(req));return send(res,200,{ok:true},{'Set-Cookie':clearedCookie()})}
  let u=sessionUser(session(req));
  if(hosted && u && !allowedEmails.has(u.email))u=null;
  if(req.method==='GET'&&path==='/api/me')return u?send(res,200,{user:profile(u)}):send(res,401,{error:'Faça login.'});
  if(!u)return send(res,401,{error:'Faça login.'});
  if(isPost&&path==='/api/auth/change-password'){
    if(!rate(req,'change-password',8))return send(res,429,{error:'Muitas tentativas. Tente depois.'});
    const d=await json(req);changePassword(u.id,d.currentPassword,d.newPassword);
    return send(res,200,{ok:true,message:'Senha alterada. Entre novamente.'},{'Set-Cookie':clearedCookie()});
  }
  if(u.must_change_password)return send(res,403,{error:'É necessário alterar a senha provisória para continuar.'});
  if(!entitled(u))return send(res,402,{error:'Acesso pendente. É necessário confirmar a assinatura Pix ou obter liberação de piloto.'});
  if(req.method==='GET'&&path==='/api/state')return send(res,200,{state:readSnapshot(u.id)});
  if(isPost&&path==='/api/state'){
    let d=await json(req);putSnapshot(u.id,d.state);return send(res,200,{ok:true});
  }
  if(req.method==='GET'&&path==='/api/status')return send(res,200,{aiEnabled:!!apiKey,model:process.env.ORCA_TEXT_MODEL||'gpt-4.1-mini',pixIntegration:configured,access:true});
  if(isPost&&['/api/extract','/api/transcribe'].includes(path)){
    if(!apiKey)return send(res,503,{error:'A chave OPENAI_API_KEY não foi configurada.'});
    if(!rate(req,'ai',50))return send(res,429,{error:'Muitas requisições por hora.'});
    const kind=path==='/api/extract'?'extract':'transcribe';if(countQuota(u.id,kind)>=15)return send(res,429,{error:'Limite mensal de 15 usos atingido.'});
    if(kind==='extract'){
      let d=await json(req);if(typeof d.text!=='string'||d.text.length<5||d.text.length>4500)return send(res,422,{error:'Descrição deve conter entre 5 e 4.500 caracteres.'});
      if(!useQuota(u.id,'extract',15))return send(res,429,{error:'Limite mensal atingido.'});
    return send(res,200,await extractQuote({text:d.text,apiKey,model:process.env.ORCA_TEXT_MODEL||'gpt-4.1-mini'}));
    }
    const type=String(req.headers['content-type']||'').split(';')[0].toLowerCase();const ext={'audio/webm':'webm','audio/mp4':'mp4','audio/mpeg':'mp3','audio/mp3':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/x-m4a':'m4a','audio/m4a':'m4a'}[type];if(!ext)return send(res,415,{error:'Formato de áudio não suportado.'});
    let audio=await body(req,10*1024*1024);if(audio.length<100)return send(res,422,{error:'Arquivo de áudio inválido.'});
    if(!useQuota(u.id,'transcribe',15))return send(res,429,{error:'Limite mensal atingido.'});
    return send(res,200,{text:await transcribeAudio({buffer:audio,mime:type,filename:'audio.'+ext,apiKey})});
  }
  send(res,404,{error:'Rota inexistente.'});
 }catch(e){let status=e.status||(e instanceof SyntaxError?400:500);console.error('Falha controlada:',status,String(e.message).slice(0,120));send(res,status,{error:status>=500?'Falha do servidor. Verifique os registros locais.':String(e.message).slice(0,180)})}
});
server.listen(PORT,HOST,()=>console.log(`Orça.AI V1.5 ${hosted?'PILOTO HOSPEDADO RESTRITO':'PILOTO LOCAL'}: ${HOST}:${PORT} | Pix real: ${configured?'configurado, exige teste real':'DESATIVADO'} | IA: ${apiKey?'configurada':'desativada'}`));
export {server};
