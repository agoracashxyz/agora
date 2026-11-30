import {Contract, Transaction, Wallet, JsonRpcProvider, keccak256} from 'ethers';
// Signed Elysium transactions are posted unchanged through the canonical HyperEVM inbox.
// Only wallet-rpc's allowlisted Agora transactions may call enqueue().
const inboxAbi=['function sendL2Message(bytes) returns(uint256)'];
export class InboxTransport {
 constructor(db,l2,env){this.db=db;this.l2=l2;this.env=env;this.busy=false;this.l1=new JsonRpcProvider(env.HYPEREVM_RPC_URL,999,{batchMaxCount:1});this.poster=new Wallet(env.INBOX_POSTER_PRIVATE_KEY,this.l1);this.inbox=new Contract(env.ELYSIUM_INBOX,inboxAbi,this.poster);db.exec(`CREATE TABLE IF NOT EXISTS inbox_jobs(hash TEXT PRIMARY KEY,sender TEXT NOT NULL,nonce INTEGER NOT NULL,raw TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'queued',l1raw TEXT,l1hash TEXT,error TEXT,created INTEGER NOT NULL,updated INTEGER NOT NULL,signed_at INTEGER,UNIQUE(sender,nonce));`);if(!db.prepare("PRAGMA table_info(inbox_jobs)").all().some(c=>c.name==='signed_at'))db.exec('ALTER TABLE inbox_jobs ADD COLUMN signed_at INTEGER')}
 async enqueue(raw){const tx=Transaction.from(raw);if(tx.chainId!==99901n||!tx.signature||!tx.from||!tx.to)throw Error('Invalid signed Elysium transaction.');const hash=keccak256(raw);if(this.db.prepare('SELECT 1 FROM inbox_jobs WHERE hash=?').get(hash))return hash;
 if(this.db.prepare("SELECT count(*) n FROM inbox_jobs WHERE state IN ('queued','prepared','posted')").get().n>=100)throw Error('Transaction queue is full. Try again shortly.');
 const [network,nonce,balance,gas]=await Promise.all([this.l2.getNetwork(),this.l2.getTransactionCount(tx.from,'latest'),this.l2.getBalance(tx.from),this.l2.estimateGas({from:tx.from,to:tx.to,data:tx.data,value:tx.value})]);
 const cap=tx.maxFeePerGas??tx.gasPrice;if(network.chainId!==99901n||tx.nonce!==nonce||!cap||tx.gasLimit<gas||balance<tx.value+tx.gasLimit*cap)throw Error('Transaction nonce, gas or balance is not ready.');
 const now=Date.now();this.db.prepare('INSERT INTO inbox_jobs(hash,sender,nonce,raw,created,updated) VALUES(?,?,?,?,?,?)').run(hash,tx.from.toLowerCase(),tx.nonce,raw,now,now);return hash;
 }
 async tick(){if(this.busy)return;this.busy=true;try{
 const posted=this.db.prepare("SELECT * FROM inbox_jobs WHERE state='posted' ORDER BY updated LIMIT 10").all();for(const pending of posted){const r=await this.l2.getTransactionReceipt(pending.hash);this.db.prepare('UPDATE inbox_jobs SET state=?,updated=? WHERE hash=?').run(r?(r.status===1?'landed':'reverted'):'posted',Date.now(),pending.hash)}
 const job=this.db.prepare("SELECT * FROM inbox_jobs WHERE state IN ('queued','prepared') ORDER BY CASE WHEN state='prepared' THEN 0 ELSE 1 END,updated,created LIMIT 1").get();if(!job)return;
 if((await this.l1.getNetwork()).chainId!==999n)throw Error('Wrong inbox parent network.');
 const update=(state,error=null)=>this.db.prepare('UPDATE inbox_jobs SET state=?,error=?,updated=? WHERE hash=?').run(state,error,Date.now(),job.hash);
 const landed=await this.l2.getTransactionReceipt(job.hash);if(landed){update(landed.status===1?'landed':'reverted');return}
 if(job.state==='posted')return; // Never repost or replace a message already accepted by the parent chain.
 try{
 let raw=job.l1raw,hash=job.l1hash;
 if(!raw){
 if(await this.l2.getTransactionCount(job.sender,'latest')>job.nonce){update('dropped','Sender nonce was used by another transaction.');return}
 const cap=BigInt(this.env.INBOX_MAX_POST_COST_WEI||'0'),daily=BigInt(this.env.INBOX_DAILY_BUDGET_WEI||'0');if(cap<=0n||daily<=0n)throw Error('Inbox spending limits are not configured.');
 const today=Date.now()-86400000;const spent=this.db.prepare('SELECT l1raw FROM inbox_jobs WHERE (signed_at>? OR signed_at IS NULL) AND l1raw IS NOT NULL').all(today).reduce((sum,row)=>{const t=Transaction.from(row.l1raw);return sum+t.gasLimit*(t.maxFeePerGas??t.gasPrice)},0n);
 const data=this.inbox.interface.encodeFunctionData('sendL2Message',['0x04'+job.raw.slice(2)]);const fees=await this.l1.getFeeData();if(!fees.maxFeePerGas)throw Error('Parent-chain gas price unavailable.');
 const gas=(await this.l1.estimateGas({from:this.poster.address,to:this.env.ELYSIUM_INBOX,data}))*120n/100n;const cost=gas*fees.maxFeePerGas;if(cost>cap||spent+cost>daily)throw Error('Inbox gas budget reached.');
 if(await this.l1.getBalance(this.poster.address)<cost)throw Error('Inbox poster needs HyperEVM gas.');
 const transaction={chainId:999,type:2,to:this.env.ELYSIUM_INBOX,data,value:0,nonce:await this.l1.getTransactionCount(this.poster.address,'pending'),gasLimit:gas,maxFeePerGas:fees.maxFeePerGas,maxPriorityFeePerGas:fees.maxPriorityFeePerGas??0n};raw=await this.poster.signTransaction(transaction);hash=keccak256(raw);
 // Persist exact signed bytes BEFORE broadcasting. A crash cannot create a second payment.
 this.db.prepare("UPDATE inbox_jobs SET l1raw=?,l1hash=?,state='prepared',updated=?,signed_at=? WHERE hash=?").run(raw,hash,Date.now(),Date.now(),job.hash);
 }
 const receipt=await this.l1.getTransactionReceipt(hash);if(receipt){update(receipt.status===1?'posted':'failed',receipt.status===1?null:'Parent inbox transaction reverted.');return}
 if(!await this.l1.getTransaction(hash))await this.l1.broadcastTransaction(raw);
 }catch(e){this.db.prepare('UPDATE inbox_jobs SET error=?,updated=? WHERE hash=?').run(String(e.shortMessage||e.message).slice(0,160),Date.now(),job.hash)}
 }finally{this.busy=false}}
 close(){this.l1.destroy()}
}
