/* Interface real para OpenAI API. Sempre do lado do servidor. */
const SYSTEM=`Você é um parser conservador de serviços profissionais brasileiros. Extraia a lista de itens EXATAMENTE da descrição recebida, em pt-BR.
Não invente serviço, quantidade ou preço. Nunca consulte nem estime preço de mercado. Se preço unitário NÃO for inequívoco, retorne price: null e acrescente alerta. Se total de vários itens informado sem unitário explícito, use price:null e avise; não divida presumindo. Identifique valores como 120 reais, R$ 120,50. Caso o preço informado seja EXPLICITAMENTE de cada unidade, extraia como unitário. Quantidade sem menção explícita pode ser 1 somente quando a descrição se refere a um serviço singular; caso contrário alerte. Use apenas unidades entre serv., un., m², m, h, dia. 'Material por conta do cliente' vira alerta, nunca valor. Não inclua informações pessoais, telefone, endereço. Preserve nomes de serviços e quantidades sem criatividade. Inclua perguntas para resolver ambiguidades nos alertas. Não produza texto fora do JSON.`;
const schema={type:'object',properties:{items:{type:'array',items:{type:'object',properties:{description:{type:'string'},qty:{type:'number'},unit:{type:'string',enum:['serv.','un.','m²','m','h','dia']},price:{anyOf:[{type:'number'},{type:'null'}]}},required:['description','qty','unit','price'],additionalProperties:false}},warnings:{type:'array',items:{type:'string'}}},required:['items','warnings'],additionalProperties:false};
function readText(out){let texts=[];for(const msg of out.output||[])for(const c of msg.content||[])if(c.type==='output_text'&&typeof c.text==='string')texts.push(c.text);return texts.join('');}
export async function extractQuote({text,apiKey,model='gpt-4.1-mini',fetcher=fetch,endpoint='https://api.openai.com/v1/responses'}){
  const body={model,store:false,input:[{role:'developer',content:SYSTEM},{role:'user',content:text}],text:{format:{type:'json_schema',name:'orcai_items',strict:true,schema}}};
  const response=await fetcher(endpoint,{method:'POST',headers:{'Authorization':`Bearer ${apiKey}`,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(40000)});
  if(!response.ok){const status=response.status;let e=Error('Falha OpenAI HTTP '+status);e.status=status===429?429:502;throw e}
  const payload=await response.json(), raw=readText(payload);
  if(!raw)throw Error('API não retornou texto estruturado');
  let data;try{data=JSON.parse(raw)}catch{throw Error('JSON inválido retornado pela IA')}
  if(!Array.isArray(data.items)||data.items.length<1||data.items.length>35)throw Error('Quantidade inválida de itens (1 a 35)');
  const allowed=['serv.','un.','m²','m','h','dia'];
  const items=data.items.map(r=>{
    let description=String(r.description||'').trim().slice(0,300),qty=Number(r.qty);
    if(!description||!Number.isFinite(qty)||qty<=0||qty>100000)throw Error('Item inválido retornado pela IA');
    let price=(r.price===null?null:Number(r.price));
    if(price!==null&&(!Number.isFinite(price)||price<0||price>10000000))throw Error('Preço inválido retornado pela IA');
    return {description,qty,unit:allowed.includes(r.unit)?r.unit:'serv.',price};
  });
  return {items,warnings:Array.isArray(data.warnings)?data.warnings.slice(0,12).map(x=>String(x).slice(0,240)):[]};
}
export async function transcribeAudio({buffer,mime='audio/webm',filename='audio.webm',apiKey,fetcher=fetch,endpoint='https://api.openai.com/v1/audio/transcriptions'}){
  const form=new FormData();form.set('model','gpt-4o-mini-transcribe');form.set('file',new Blob([buffer],{type:mime}),filename);
  const response=await fetcher(endpoint,{method:'POST',headers:{Authorization:`Bearer ${apiKey}`},body:form,signal:AbortSignal.timeout(60000)});
  if(!response.ok){let e=Error('Falha na transcrição OpenAI HTTP '+response.status);e.status=response.status===429?429:502;throw e}
  const data=await response.json();if(typeof data.text!=='string'||!data.text.trim())throw Error('Transcrição sem texto');
  return data.text.slice(0,4500);
}
