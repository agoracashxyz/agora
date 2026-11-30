import test from 'node:test';import assert from 'node:assert/strict';
import ganache from 'ganache';import {BrowserProvider,ContractFactory,Wallet,id,parseEther,ZeroAddress} from 'ethers';
import {compile} from '../scripts/build.mjs';
const all=compile({'Mock.sol':{content:`pragma solidity ^0.8.24;
contract Hook {mapping(bytes32=>uint) public owed;mapping(bytes32=>address) public recipient;function fund(bytes32 p,address r) external payable {owed[p]+=msg.value;recipient[p]=r;}function claim(bytes32 p,address to) external returns(uint n){require(msg.sender==recipient[p]);n=owed[p];owed[p]=0;(bool ok,)=to.call{value:n}("");require(ok);}}
contract Token {address public factory;address public hook;bytes32 public poolId;constructor(address f,address h,bytes32 p){factory=f;hook=h;poolId=p;}}
contract Reject {receive() external payable {revert();}}`}});
test('vault routes 80/20, rejects hijacks/replay and accounts for repeated collections',async()=>{
 const rpc=ganache.provider({logging:{quiet:true},chain:{chainId:99901,hardfork:'shanghai'}});const p=new BrowserProvider(rpc);p.pollingInterval=10;
 try {const launcher=await p.getSigner(0),platform=await p.getSigner(1),recipient=await p.getSigner(2),attestor=Wallet.createRandom();
 async function deploy(file,name,args=[]){const a=all[file][name];const c=await new ContractFactory(a.abi,'0x'+a.evm.bytecode.object,launcher).deploy(...args);await c.waitForDeployment();return c}
 const hook=await deploy('Mock.sol','Hook'),pool=id('pool'),factoryAddress=await launcher.getAddress();const token=await deploy('Mock.sol','Token',[factoryAddress,await hook.getAddress(),pool]);
 const key=id('github:123'),vault=await deploy('AgoraVault.sol','AgoraVault',[factoryAddress,await token.getAddress(),await hook.getAddress(),attestor.address,await platform.getAddress(),[key],[8000]]);const va=await vault.getAddress();
 await (await hook.fund(pool,va,{value:parseEther('1')})).wait();await(await vault.collect()).wait();assert.equal(await vault.available(key),parseEther('.8'));assert.equal(await vault.platformAvailable(),parseEther('.2'));
 const domain={name:'AgoraVault',version:'1',chainId:99901,verifyingContract:va},types={Claim:[{name:'identity',type:'bytes32'},{name:'destination',type:'address'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]},v={identity:key,destination:await recipient.getAddress(),nonce:0,deadline:Math.floor(Date.now()/1000)+600};
 const sig=await attestor.signTypedData(domain,types,v);
 await assert.rejects(vault.claim(key,await platform.getAddress(),0,v.deadline,sig,false));
 const wrong=await attestor.signTypedData({...domain,chainId:1},types,v);await assert.rejects(vault.claim(key,v.destination,0,v.deadline,wrong,false));
 await (await vault.claim(key,v.destination,0,v.deadline,sig,false)).wait();assert.equal(await vault.claimed(key),parseEther('.8'));await assert.rejects(async()=>{await(await vault.claim(key,v.destination,0,v.deadline,sig,false)).wait()});
 await(await vault.claimPlatform(false)).wait();assert.equal(await vault.totalReleased(),parseEther('1'));
 await(await hook.fund(pool,va,{value:parseEther('2')})).wait();const next={...v,nonce:1};await(await vault.claim(key,v.destination,1,v.deadline,await attestor.signTypedData(domain,types,next),true)).wait();assert.equal(await vault.claimed(key),parseEther('2.4'));assert.equal(await vault.platformAvailable(),parseEther('.4'));
 await assert.rejects(deploy('AgoraVault.sol','AgoraVault',[factoryAddress,await token.getAddress(),await hook.getAddress(),attestor.address,await platform.getAddress(),[key,key],[4000,4000]]));
 await assert.rejects(deploy('AgoraVault.sol','AgoraVault',[factoryAddress,await token.getAddress(),await hook.getAddress(),attestor.address,await platform.getAddress(),[key],[10000]]));

 // Eight independent identities share the same coin vault; each receives 10%.
 const eightIds=Array.from({length:8},(_,i)=>id('x:'+String(100+i)));
 const eight=await deploy('AgoraVault.sol','AgoraVault',[factoryAddress,await token.getAddress(),await hook.getAddress(),attestor.address,await platform.getAddress(),eightIds,Array(8).fill(1000)]);
 await(await hook.fund(pool,await eight.getAddress(),{value:parseEther('10')})).wait();await(await eight.collect()).wait();
 for(const identity of eightIds){
  assert.equal(await eight.available(identity),parseEther('1'));
  const value={...v,identity,destination:Wallet.createRandom().address,nonce:0};
  const signature=await attestor.signTypedData({...domain,verifyingContract:await eight.getAddress()},types,value);
  await(await eight.claim(identity,value.destination,0,value.deadline,signature,false)).wait();
  assert.equal(await eight.available(identity),0n);
  assert.equal(await eight.claimed(identity),parseEther('1'));
  assert.equal(await p.getBalance(value.destination),parseEther('1'));
 }
 assert.equal(await eight.platformAvailable(),parseEther('2'));await(await eight.claimPlatform(false)).wait();
 assert.equal(await eight.totalReleased(),parseEther('10'));
 assert.equal(await p.getBalance(await eight.getAddress()),0n);
 // A valid authorization cannot be replayed against a different coin vault.
 const otherVault=await deploy('AgoraVault.sol','AgoraVault',[factoryAddress,await token.getAddress(),await hook.getAddress(),attestor.address,await platform.getAddress(),[key],[8000]]);
 await assert.rejects(otherVault.claim(key,v.destination,0,v.deadline,sig,false));
 const vf=await deploy('AgoraVault.sol','AgoraVaultFactory',[factoryAddress,attestor.address,await platform.getAddress()]);const salt=id('salt'),predicted=await vf.predict(factoryAddress,salt,await token.getAddress(),await hook.getAddress(),[key],[8000]);await(await vf.createVault(salt,await token.getAddress(),await hook.getAddress(),[key],[8000])).wait();assert.notEqual(await p.getCode(predicted),'0x');
 }finally{await rpc.disconnect()}
});
