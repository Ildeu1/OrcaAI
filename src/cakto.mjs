import {createHmac,timingSafeEqual} from 'node:crypto';
export function verifyCakto(raw,timestamp,signature,secret,now=Date.now()){
 if(!secret||!/^\d{10}$/.test(String(timestamp||''))||Math.abs(now/1000-Number(timestamp))>300)return false;
 if(typeof signature!=='string'||!/^v1=[0-9a-f]{64}$/.test(signature))return false;
 let expected='v1='+createHmac('sha256',secret).update(`${timestamp}.`).update(raw).digest('hex');
 let a=Buffer.from(signature),b=Buffer.from(expected);return a.length===b.length&&timingSafeEqual(a,b);
}
