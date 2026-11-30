// Only public market reads share responses. Identity, claim and wallet routes never do.
// Keep browser caches from freezing live totals; only our edge copy has a TTL.
function publicClient(response){const out=new Response(response.body,response);out.headers.set('Cache-Control','no-store');return out}
export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  const backend=url.pathname.startsWith('/api/')||url.pathname.startsWith('/auth/')||url.pathname.startsWith('/media/');
  if(!backend)return env.ASSETS.fetch(request);
  if(!env.ORIGIN_TOKEN)return Response.json({error:'connection_not_configured'},{status:503,headers:{'Cache-Control':'no-store'}});
  const cacheable=request.method==='GET'&&(['/api/coins','/api/payments','/api/stats','/api/markets'].includes(url.pathname)||/^\/api\/coins\/0x[0-9a-fA-F]{40}\/market$/.test(url.pathname));
  const key=new Request(url.href,{method:'GET'});
  if(cacheable){const hit=await caches.default.match(key);if(hit)return publicClient(hit);}
  const load=async()=>{
   const target=new URL(env.ORIGIN_BASE+url.pathname+url.search);
   const headers=new Headers(request.headers);headers.set('x-agora-origin',env.ORIGIN_TOKEN);headers.set('x-real-ip',request.headers.get('cf-connecting-ip')||'unknown');headers.delete('host');
   if(cacheable){headers.delete('cookie');headers.delete('authorization');}
   try{const upstream=await fetch(target,{method:request.method,headers,body:['GET','HEAD'].includes(request.method)?undefined:request.body,redirect:'manual',signal:AbortSignal.timeout(25000)});
    const response=new Response(upstream.body,upstream);response.headers.set('X-Content-Type-Options','nosniff');
    if(cacheable&&upstream.ok&&!upstream.headers.has('set-cookie')){
     const seconds=url.pathname==='/api/stats'||url.pathname.includes('/market')?15:2;
     response.headers.set('Cache-Control','public,max-age='+seconds);ctx.waitUntil(caches.default.put(key,response.clone()));
    }else if(!url.pathname.startsWith('/media/'))response.headers.set('Cache-Control','no-store');
    return response;
   }catch{return Response.json({error:'service_temporarily_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}})}
  };
  // Workers I/O belongs to its request context: never share an upstream stream
  // or in-flight request promise between visitors. Cache completed responses only.
  return cacheable?publicClient(await load()):load();
 }
};
