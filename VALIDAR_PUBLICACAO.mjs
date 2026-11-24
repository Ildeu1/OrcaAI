// Diagnóstico apenas de leitura. Nunca envia senhas nem chaves.
const url=process.argv[2];
if(!url || !/^https:\/\/[^/]+\/?$/.test(url)){
 console.error('Uso: node VALIDAR_PUBLICACAO.mjs https://seu-app.up.railway.app'); process.exit(2);
}
const base=url.replace(/\/$/,'');
const checks=[
 ['/healthz',200,'Estado do serviço'],
 ['/api/me',401,'Proteção do login'],
 ['/api/state',401,'Proteção dos orçamentos'],
 ['/sw.js',200,'Aplicativo instalável'],
 ['/manifest.webmanifest',200,'Manifesto mobile'],
];
let errors=0;
for(const [path,expect,title] of checks){
 try{
  const r=await fetch(base+path,{redirect:'manual',signal:AbortSignal.timeout(10000)});
  const ok=r.status===expect; console.log(`${ok?'OK':'FALHA'} | ${title} | HTTP ${r.status} (esperado ${expect})`);
  if(!ok)errors++;
 }catch(e){errors++;console.log(`FALHA | ${title} | ${String(e.message)}`)}
}
console.log(errors?'ATENÇÃO: há testes pendentes ou falhas.':'Verificação básica aprovada. Ainda faltam testes com contas e backup.');
process.exitCode=errors?1:0;
