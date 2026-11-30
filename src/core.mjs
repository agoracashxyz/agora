import {randomBytes,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {id,getAddress,verifyMessage} from 'ethers';
export const token=()=>randomBytes(32).toString('base64url');
export const hash=s=>createHash('sha256').update(s).digest('hex');
export class AppError extends Error {constructor(code,status=400){super(code);this.status=status}}
export const fail=(code,status=400)=>{throw new AppError(code,status)};
export function identityKey(provider,subject){if(!['x','github'].includes(provider)||!/^\d{1,30}$/.test(subject))fail('invalid_identity');return id(`${provider}:${subject}`)}
export function address(s){try{return getAddress(s)}catch{fail('invalid_wallet')}}
export function validateRecipients(rows){
 if(!Array.isArray(rows)||rows.length<1||rows.length>8)fail('choose_one_to_eight_recipients');
 const seen=new Set();let sum=0;
 for(const r of rows){const key=identityKey(r.provider,r.subject);if(seen.has(key))fail('duplicate_recipient');seen.add(key);if(!Number.isInteger(r.bps)||r.bps<1||r.bps>8000)fail('invalid_share');sum+=r.bps}
 if(sum!==8000)fail('recipient_shares_must_total_80_percent');return rows.map(r=>({...r,key:identityKey(r.provider,r.subject)}));
}
export function openDb(file){const db=new DatabaseSync(file);db.exec(`PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,provider TEXT,subject TEXT,username TEXT,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS oauth(state TEXT PRIMARY KEY,provider TEXT NOT NULL,browser TEXT NOT NULL,verifier TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS identities(key TEXT PRIMARY KEY,provider TEXT NOT NULL,subject TEXT NOT NULL,username TEXT NOT NULL,name TEXT NOT NULL,avatar TEXT,checked INTEGER NOT NULL,UNIQUE(provider,subject));
 CREATE TABLE IF NOT EXISTS challenges(nonce TEXT PRIMARY KEY,session TEXT NOT NULL,wallet TEXT NOT NULL,purpose TEXT NOT NULL,message TEXT NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY,launcher TEXT NOT NULL,token TEXT UNIQUE NOT NULL,vault TEXT UNIQUE NOT NULL,salt TEXT NOT NULL,body TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'prepared',tx_hash TEXT UNIQUE,created INTEGER NOT NULL,error TEXT,next_check INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS allocations(plan TEXT NOT NULL REFERENCES plans(id),identity TEXT NOT NULL REFERENCES identities(key),bps INTEGER NOT NULL,PRIMARY KEY(plan,identity));
 CREATE TABLE IF NOT EXISTS receipts(tx_hash TEXT NOT NULL,log_index INTEGER NOT NULL,plan TEXT NOT NULL,kind TEXT NOT NULL,identity TEXT,destination TEXT,amount TEXT NOT NULL,block INTEGER NOT NULL,PRIMARY KEY(tx_hash,log_index));
 CREATE TABLE IF NOT EXISTS vault_balances(plan TEXT PRIMARY KEY REFERENCES plans(id),body TEXT NOT NULL,updated INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS index_state(name TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS identities_handle ON identities(provider,lower(username),checked);
 CREATE INDEX IF NOT EXISTS plans_created ON plans(state,created DESC);
 CREATE INDEX IF NOT EXISTS allocations_identity ON allocations(identity,plan);
 CREATE INDEX IF NOT EXISTS plans_state ON plans(state,next_check);
 CREATE INDEX IF NOT EXISTS receipts_plan ON receipts(plan,block DESC);`);return db}
export class Auth {
 constructor(db,origin){this.db=db;this.origin=origin}
 session(raw){if(!raw)return null;return this.db.prepare('SELECT * FROM sessions WHERE id=? AND expires>?').get(hash(raw),Date.now())||null}
 createSession(identity={}){const raw=token();this.db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?)').run(hash(raw),identity.provider||null,identity.subject||null,identity.username||null,Date.now()+8*3600e3);return raw}
 challenge(raw,wallet,purpose){const s=this.session(raw);if(!s)fail('sign_in_required',401);if(!['launch','claim'].includes(purpose))fail('invalid_purpose');wallet=address(wallet);const nonce=token(),expires=Date.now()+300e3;
  const message=`${new URL(this.origin).host} requests proof of wallet ownership.\n\nWallet: ${wallet}\nPurpose: ${purpose}\nURI: ${this.origin}\nChain ID: 99901\nNonce: ${nonce}\nExpires: ${new Date(expires).toISOString()}\n\nThis signature does not transfer funds.`;
  this.db.prepare('INSERT INTO challenges VALUES(?,?,?,?,?,?)').run(nonce,s.id,wallet,purpose,message,expires);return {nonce,message};
 }
 verify(raw,nonce,signature,purpose){const s=this.session(raw);if(!s)fail('sign_in_required',401);const c=this.db.prepare('SELECT * FROM challenges WHERE nonce=? AND session=? AND purpose=? AND expires>?').get(nonce,s.id,purpose,Date.now());if(!c)fail('wallet_proof_expired',401);let recovered;try{recovered=verifyMessage(c.message,signature)}catch{fail('invalid_wallet_signature',401)}if(recovered!==c.wallet)fail('invalid_wallet_signature',401);if(this.db.prepare('DELETE FROM challenges WHERE nonce=?').run(nonce).changes!==1)fail('wallet_proof_used',401);return c.wallet}
}
export function rateLimit(db,key,max,window=60000){const now=Date.now();db.prepare('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END,expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END').run(key,now+window,now,now);const row=db.prepare('SELECT count FROM limits WHERE key=?').get(key);if(row.count>max)fail('please_wait_before_retrying',429)}
export function saveIdentity(db,p){const key=identityKey(p.provider,p.subject);db.prepare('INSERT INTO identities VALUES(?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET username=excluded.username,name=excluded.name,avatar=excluded.avatar,checked=excluded.checked').run(key,p.provider,p.subject,p.username,p.name||p.username,p.avatar||null,Date.now());return {...p,key}}
