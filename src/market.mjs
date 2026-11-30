const BASE='https://api.montramarkets.xyz/api/tokens/';
const number=v=>v===null||v===undefined||v===''?null:Number.isFinite(Number(v))?Number(v):null;
export function normalizeMarket(d,token,now=Date.now()){
 if(d.address?.toLowerCase()!==token.toLowerCase())throw Error('market_token_mismatch');
 return {token:token.toLowerCase(),priceUsd:number(d.priceUsd),marketCapUsd:number(d.marketCapUsd),volume24hUsd:number(d.volume24hUsd),change24hPct:number(d.change24hPct),holders:number(d.holders),launchedAt:number(d.launchedAt),lastTradeAt:number(d.lastTradeAt),updated:now,source:'Montra'};
}
export function normalizeLine(d,now=Date.now()){
 const points=new Map();for(const c of (Array.isArray(d.candles)?d.candles:[])){const time=number(c.t),close=number(c.close),usd=number(c.quoteUsd);if(time!==null&&time>=now-86400000&&time<=now+300000&&close!==null&&close>=0&&usd!==null&&usd>0)points.set(time,{time,value:close*usd})}
 return [...points.values()].sort((a,b)=>a.time-b.time).slice(-288);
}
export class MarketData{
 constructor(fetcher=fetch){this.fetcher=fetcher;this.cache=new Map();this.pending=new Map();this.active=0;this.queue=[];}
 async request(path){if(this.active>=4)await new Promise(resolve=>this.queue.push(resolve));this.active++;try{const r=await this.fetcher(BASE+path,{signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('market_unavailable');return await r.json()}finally{this.active--;this.queue.shift()?.()}}
 async cached(key,load){const old=this.cache.get(key);if(old&&old.expires>Date.now())return old.value;if(this.pending.has(key))return this.pending.get(key);const promise=load().then(value=>{if(this.cache.size>=512)this.cache.delete(this.cache.keys().next().value);this.cache.set(key,{value,expires:Date.now()+30000});return value}).catch(()=>{const value=old?.value?{...old.value,stale:true}:null;this.cache.set(key,{value,expires:Date.now()+15000});return value}).finally(()=>this.pending.delete(key));this.pending.set(key,promise);return promise}
 summary(token){return this.cached(token,async()=>normalizeMarket(await this.request(token),token))}
 line(token){return this.cached(token+':line',async()=>({points:normalizeLine(await this.request(token+'/candles?interval=5m&limit=288')),updated:Date.now(),source:'Montra',period:'24h',currency:'USD'}))}
}
