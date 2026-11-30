import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/server.mjs';
import {Auth,saveIdentity} from '../src/core.mjs';

test('recipient sees every assigned coin across pages; rename and recycled handles cannot transfer allocations',async()=>{
 const app=createApp({DATABASE_PATH:':memory:',PUBLIC_ORIGIN:'http://localhost'});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 try {
  const auth=new Auth(app.db,base),original=saveIdentity(app.db,{provider:'x',subject:'123',username:'original'});
  const insert=app.db.prepare('INSERT INTO plans(id,launcher,token,vault,salt,body,state,created) VALUES(?,?,?,?,?,?,?,?)');
  for(let i=0;i<107;i++){
   const address='0x'+i.toString(16).padStart(40,'0');
   insert.run('coin-'+i,address,address,address,'salt-'+i,JSON.stringify({treasuryVersion:2,name:'Coin '+i,symbol:'C'+i,recipients:[{...original,treasury:'0x'+'a'.repeat(40)}]}),i===106?'prepared':'live',i);
   app.db.prepare('INSERT INTO allocations VALUES(?,?,?)').run('coin-'+i,original.key,8000);
  }
  const renamed=saveIdentity(app.db,{provider:'x',subject:'123',username:'renamed'});
  assert.equal(renamed.key,original.key);
  const reused=saveIdentity(app.db,{provider:'x',subject:'456',username:'original'});
  const github=saveIdentity(app.db,{provider:'github',subject:'123',username:'renamed'});
  const request=async(user,page)=>{const r=await fetch(base+'/api/claims?page='+page,{headers:{cookie:'agora_session='+auth.createSession(user)}});assert.equal(r.headers.get('cache-control'),'no-store');return {status:r.status,data:await r.json()}};
  const seen=new Set();
  for(let page=1;page<=5;page++){const {status,data}=await request(renamed,page);assert.equal(status,200);assert.equal(data.total,106);assert.equal(data.treasury,'0x'+'a'.repeat(40));assert.equal(data.pages,5);assert.equal(data.page,page);for(const c of data.coins){assert.ok(!seen.has(c.id));seen.add(c.id)}}
  assert.equal(seen.size,106);assert.ok(!seen.has('coin-106'));
  for(const user of [reused,github]){const {data}=await request(user,1);assert.equal(data.total,0);assert.equal(data.treasury,null);assert.deepEqual(data.coins,[])}
  assert.equal((await request({},1)).status,401);
  assert.equal((await request(renamed,999)).data.page,5);
 }finally{app.close()}
});
