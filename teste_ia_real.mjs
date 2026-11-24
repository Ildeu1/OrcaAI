/* Teste OPT-IN de API real: usa .env local, faz duas chamadas de baixo custo.
   Não imprime nem exporta credenciais. Executar somente após decidir testar com gastos de API. */
import {existsSync, readFileSync} from 'node:fs';
import {resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadEnvFile} from 'node:process';
import {extractQuote,transcribeAudio} from './src/ai.mjs';
const dir=resolve(fileURLToPath(new URL('.',import.meta.url)));
const envPath=join(dir,'.env');
if(existsSync(envPath))loadEnvFile(envPath);
const key=String(process.env.OPENAI_API_KEY||'').trim();
const model=String(process.env.ORCA_TEXT_MODEL||'gpt-4.1-mini').trim();
const die=(msg)=>{console.error('[FALHA] '+msg);process.exitCode=1;};
if(!key.startsWith('sk-')||key.length<30){
  die('Chave nova não encontrada neste projeto. Execute o configurador na MESMA pasta OrcaAI_V1_2 ou transfira localmente o arquivo .env do seu projeto anterior. Nunca envie a chave ou o arquivo .env por mensagem.');
}else{
  console.log('[TESTE REAL] Iniciando 2 requisições pequenas à API OpenAI (consumo cobrado separadamente).');
  try{
    const input='Instalar 3 ventiladores de teto, mão de obra de R$ 120 por unidade, e trocar 2 tomadas cujo preço ainda não foi definido.';
    const out=await extractQuote({text:input,apiKey:key,model});
    const hasThree=out.items.some(x=>x.qty===3&&x.price===120);
    const missing=out.items.some(x=>x.price===null);
    if(!hasThree||!missing)throw Error('Estrutura foi gerada, mas o modelo não preservou quantidade/preço ou preço ausente; requer revisão.');
    console.log('[OK] IA texto: extração estruturada, valor de R$ 120/un. e ausência de preço foram identificados.');
  }catch(e){
    die('IA texto: '+(e.status===429?'limite/créditos da API (HTTP 429)':e.status===502?'falha de autenticação, autorização, modelo ou API (veja os códigos no painel OpenAI)':String(e.message).slice(0,170)));
  }
  try{
    const sample=readFileSync(join(dir,'teste_amostras','audio_teste_ptbr.wav'));
    const transcript=await transcribeAudio({buffer:sample,mime:'audio/wav',filename:'teste_ptbr.wav',apiKey:key});
    if(transcript.trim().length<5)throw Error('Transcrição vazia ou insuficiente.');
    console.log('[OK] IA voz: áudio de teste em português transcrito.');
    console.log('[INFO] A qualidade semântica da transcrição deve ser conferida pelo prestador no uso real.');
  }catch(e){
    die('IA voz: '+(e.status===429?'limite/créditos da API (HTTP 429)':e.status===502?'falha de autenticação, autorização, formato ou API (veja os códigos no painel OpenAI)':String(e.message).slice(0,170)));
  }
  if(!process.exitCode)console.log('[RESULTADO] IA real: transcrição e interpretação aprovadas. Credencial não divulgada.');
}
