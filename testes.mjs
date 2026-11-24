import assert from 'node:assert/strict';
import {extractQuote,transcribeAudio} from './src/ai.mjs';
const fakeResponse=(data,ok=true,status=200)=>({ok,status,json:async()=>data});
const mock=async(url,params)=>{
 assert.equal(url,'https://api.openai.com/v1/responses');
 let b=JSON.parse(params.body);
 assert.equal(b.store,false);
 assert.equal(b.text.format.type,'json_schema');
 return fakeResponse({output:[{content:[{type:'output_text',text:JSON.stringify({items:[{description:'Instalar ventilador de teto',qty:3,unit:'un.',price:120},{description:'Trocar tomada',qty:2,unit:'un.',price:null}],warnings:['Preço da tomada ausente.']})}]}]});
};
const data=await extractQuote({text:'Instalar 3 ventiladores por R$ 120 cada e 2 tomadas sem preço.',apiKey:'teste-falso',fetcher:mock});
assert.equal(data.items.length,2);
assert.equal(data.items[0].qty*data.items[0].price,360);
assert.equal(data.items[1].price,null);
assert.equal(data.warnings.length,1);
const transcription=await transcribeAudio({buffer:Buffer.from('falso_audio_para_teste'),apiKey:'teste-falso',fetcher:async(url,params)=>{assert.equal(url,'https://api.openai.com/v1/audio/transcriptions');assert.equal(params.body.get('model'),'gpt-4o-mini-transcribe');return fakeResponse({text:'Instalar três ventiladores'});}});
assert.equal(transcription,'Instalar três ventiladores');
console.log('TESTES API: 5 verificações concluídas, em simulação.');
