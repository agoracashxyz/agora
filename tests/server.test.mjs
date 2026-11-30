import test from 'node:test';import assert from 'node:assert/strict';import {createApp} from '../src/server.mjs';import {Wallet} from 'ethers';
test('HTTP session, CSRF, wallet challenge, private claims and public cache boundaries',async()=>{const origin='http://localhost:4319',app=createApp({DATABASE_PATH:':memory:',PUBLIC_ORIGIN:origin});await new Promise(r=>app.server.listen(4319,'127.0.0.1',r));try{
const request=(p,b,cookie,customOrigin=origin)=>fetch(origin+p,{method:b===undefined?'GET':'POST',headers:{Origin:customOrigin,...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/json'},body:b===undefined?undefined:JSON.stringify(b)});
let r=await request('/api/claims');assert.equal(r.status,401);assert.equal(r.headers.get('cache-control'),'no-store');
r=await request('/api/session',{},undefined,'https://evil.invalid');assert.equal(r.status,403);
r=await request('/api/session',{});assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];assert.match(r.headers.get('set-cookie'),/HttpOnly/);
const wallet=Wallet.createRandom();r=await request('/api/challenge',{wallet:wallet.address,purpose:'launch'},cookie);assert.equal(r.status,200);const challenge=await r.json();assert.match(challenge.message,/Chain ID: 99901/);
r=await request('/api/claims/authorize',{nonce:challenge.nonce,signature:await wallet.signMessage(challenge.message)},cookie);assert.equal(r.status,401);
r=await request('/api/media',{data:'data:image/svg+xml;base64,PHN2Zz4='},cookie);assert.equal(r.status,400);
r=await request('/api/coins?page=1.7&search=%3Cscript%3E');assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/public/);assert.equal((await r.json()).page,1);
r=await fetch(origin+'/auth/github/callback?error=access_denied',{redirect:'manual'});assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/?login_error=identity_authorization_cancelled#claim');assert.match(r.headers.get('cache-control'),/no-store/);
r=await fetch(origin+'/auth/x/callback?state=expired&code=private-code',{redirect:'manual'});assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/?login_error=oauth_session_expired#claim');
r=await request('/');assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);
}finally{app.close()}});
