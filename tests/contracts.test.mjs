import test from 'node:test';
import assert from 'node:assert/strict';
import ganache from 'ganache';
import {BrowserProvider,Contract,ContractFactory,Wallet,id,parseEther,ZeroAddress} from 'ethers';
import {compile} from '../scripts/build.mjs';
const all=compile({'Mock.sol':{content:`pragma solidity ^0.8.24;
contract Hook {mapping(bytes32=>uint) public owed;mapping(bytes32=>address) public recipient;function fund(bytes32 p,address r) external payable {owed[p]+=msg.value;recipient[p]=r;}function claim(bytes32 p,address to) external returns(uint n){require(msg.sender==recipient[p]);n=owed[p];owed[p]=0;(bool ok,)=to.call{value:n}("");require(ok);}}
contract Token {address public factory;address public hook;bytes32 public poolId;constructor(address f,address h,bytes32 p){factory=f;hook=h;poolId=p;}}
contract Reject {receive() external payable {revert();}}`}});
const types={Claim:[{name:'identity',type:'bytes32'},{name:'destination',type:'address'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]};
test('reusable identity treasuries isolate coins, enforce 80/20 and reject unauthorized payouts',async()=>{
 const rpc=ganache.provider({logging:{quiet:true},chain:{chainId:99901,hardfork:'shanghai'}}),p=new BrowserProvider(rpc);p.pollingInterval=10;
 try {
 const launcher=await p.getSigner(0),platform=await p.getSigner(1),attestor=Wallet.createRandom(),recipient=Wallet.createRandom();
 const deploy=async(file,name,args=[])=>{const a=all[file][name],c=await new ContractFactory(a.abi,'0x'+a.evm.bytecode.object,launcher).deploy(...args);await c.waitForDeployment();return c};
 const hook=await deploy('Mock.sol','Hook'),mf=await launcher.getAddress(),vf=await deploy('AgoraVault.sol','AgoraVaultFactory',[mf,attestor.address,await platform.getAddress()]);
 const key=id('x:123'),otherKey=id('github:123');let seq=0;
 const create=async(ids=[key],bps=[8000],signer=launcher)=>{
  const pool=id('pool'+(++seq)),token=await deploy('Mock.sol','Token',[mf,await hook.getAddress(),pool]),salt=id('salt'+seq),address=await vf.predict(await signer.getAddress(),salt,await token.getAddress(),await hook.getAddress(),ZeroAddress,ids,bps);
  await(await vf.connect(signer).createVault(salt,await token.getAddress(),await hook.getAddress(),ZeroAddress,ids,bps)).wait();
  return {vault:new Contract(address,all['AgoraVault.sol'].AgoraVault.abi,launcher),pool,address};
 };
 const a=await create(),b=await create([key,otherKey],[6000,2000],await p.getSigner(3));
 const ta=await a.vault.treasuries(key),tb=await b.vault.treasuries(key);
 assert.equal(ta,tb);assert.equal(ta,await vf.predictTreasury(key));
 const treasury=new Contract(ta,all['AgoraVault.sol'].AgoraRecipientTreasury.abi,launcher);
 assert.notEqual(ta,await b.vault.treasuries(otherKey));assert.equal(await treasury.identity(),key);
 await(await vf.ensureTreasury(key)).wait();assert.equal(await vf.recipientTreasuries(key),ta);
 await(await hook.fund(a.pool,a.address,{value:parseEther('1')})).wait();await(await a.vault.collect()).wait();
 await(await hook.fund(b.pool,b.address,{value:parseEther('2')})).wait();await(await b.vault.collect()).wait();
 assert.equal(await treasury.balances(a.address),parseEther('.8'));assert.equal(await treasury.balances(b.address),parseEther('1.2'));
 assert.equal(await treasury.totalCredited(ZeroAddress),parseEther('2'));assert.equal(await a.vault.totalReceived(),parseEther('1'));
 assert.equal(await a.vault.available(key),parseEther('.8'));assert.equal(await a.vault.platformAvailable(),parseEther('.2'));
 await assert.rejects(treasury.pay(recipient.address,1));await assert.rejects(treasury.credit({value:1}));
 const domain={name:'AgoraVault',version:'1',chainId:99901,verifyingContract:a.address};
 const value={identity:key,destination:recipient.address,nonce:0,deadline:Math.floor(Date.now()/1000)+600};
 const sig=await attestor.signTypedData(domain,types,value);
 await assert.rejects(a.vault.claim(key,await platform.getAddress(),0,value.deadline,sig,false));
 await assert.rejects(a.vault.claim(key,value.destination,0,value.deadline,await attestor.signTypedData({...domain,chainId:1},types,value),false));
 await assert.rejects(b.vault.claim(key,value.destination,0,value.deadline,sig,false));
 await assert.rejects(a.vault.claim(otherKey,value.destination,0,value.deadline,sig,false));
 await assert.rejects(a.vault.claim(key,value.destination,0,1,await attestor.signTypedData(domain,types,{...value,deadline:1}),false));
 const reject=await deploy('Mock.sol','Reject');const refused={...value,destination:await reject.getAddress()};
 await assert.rejects(a.vault.claim(key,refused.destination,0,value.deadline,await attestor.signTypedData(domain,types,refused),false));
 assert.equal(await a.vault.nonces(key),0n);assert.equal(await treasury.balances(a.address),parseEther('.8'));
 await(await a.vault.claim(key,value.destination,0,value.deadline,sig,false)).wait();
 assert.equal(await treasury.balances(a.address),0n);assert.equal(await treasury.balances(b.address),parseEther('1.2'));
 assert.equal(await treasury.paid(a.address),parseEther('.8'));assert.equal(await a.vault.claimed(key),parseEther('.8'));
 await assert.rejects(async()=>{await(await a.vault.claim(key,value.destination,0,value.deadline,sig,false)).wait()});
 await(await a.vault.claimPlatform(false)).wait();assert.equal(await a.vault.totalReleased(),parseEther('1'));
 await(await hook.fund(a.pool,a.address,{value:parseEther('2')})).wait();const next={...value,nonce:1};
 await(await a.vault.claim(key,value.destination,1,value.deadline,await attestor.signTypedData(domain,types,next),true)).wait();
 assert.equal(await a.vault.claimed(key),parseEther('2.4'));assert.equal(await treasury.balances(b.address),parseEther('1.2'));assert.equal(await a.vault.platformAvailable(),parseEther('.4'));
 // Direct vault deposits follow the same split; repeat routing never double-credits.
 await(await launcher.sendTransaction({to:a.address,value:101n})).wait();await(await a.vault.route()).wait();await(await a.vault.route()).wait();assert.equal(await treasury.balances(a.address),80n);
 const eightIds=Array.from({length:8},(_,i)=>id('x:'+String(100+i))),eight=await create(eightIds,Array(8).fill(1000));
 await(await hook.fund(eight.pool,eight.address,{value:parseEther('10')})).wait();await(await eight.vault.collect()).wait();
 for(const identity of eightIds){const dest=Wallet.createRandom().address,v={...value,identity,destination:dest};const t=new Contract(await eight.vault.treasuries(identity),all['AgoraVault.sol'].AgoraRecipientTreasury.abi,launcher);assert.equal(await t.balances(eight.address),parseEther('1'));await(await eight.vault.claim(identity,dest,0,v.deadline,await attestor.signTypedData({...domain,verifyingContract:eight.address},types,v),false)).wait();assert.equal(await t.balances(eight.address),0n);assert.equal(await p.getBalance(dest),parseEther('1'));}
 assert.equal(await eight.vault.platformAvailable(),parseEther('2'));await(await eight.vault.claimPlatform(false)).wait();assert.equal(await eight.vault.totalReleased(),parseEther('10'));assert.equal(await p.getBalance(eight.address),0n);
 await assert.rejects(create([key,key],[4000,4000]));await assert.rejects(create([key],[10000]));await assert.rejects(create(Array.from({length:9},(_,i)=>id('bad'+i)),Array(9).fill(800)));
 await assert.rejects(vf.ensureTreasury('0x'+'0'.repeat(64)));
 assert.ok(all['AgoraVault.sol'].AgoraVaultFactory.evm.deployedBytecode.object.length/2<24576,'Factory fits EVM code-size limit');
 }finally{await rpc.disconnect()}
});
