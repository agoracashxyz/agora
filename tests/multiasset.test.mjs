import test from 'node:test';
import assert from 'node:assert/strict';
import ganache from 'ganache';
import {BrowserProvider,Contract,ContractFactory,Wallet,id,ZeroAddress} from 'ethers';
import {compile} from '../scripts/build.mjs';
const fixture=`pragma solidity ^0.8.24;
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
contract Asset is ERC20 {uint8 private d;constructor(uint8 n) ERC20("Quote","QUOTE"){d=n;}function decimals() public view override returns(uint8){return d;}function mint(address to,uint n) external {_mint(to,n);}}
contract Hook {address public asset;mapping(bytes32=>uint) public owed;mapping(bytes32=>address) public recipient;constructor(address a){asset=a;}function fund(bytes32 p,address r,uint n) external {IERC20(asset).transferFrom(msg.sender,address(this),n);owed[p]+=n;recipient[p]=r;}function claim(bytes32 p,address to) external returns(uint n){require(msg.sender==recipient[p]);n=owed[p];owed[p]=0;IERC20(asset).transfer(to,n);}}
contract Token {address public factory;address public hook;bytes32 public poolId;constructor(address f,address h,bytes32 p){factory=f;hook=h;poolId=p;}}`;
const types={Claim:[{name:'identity',type:'bytes32'},{name:'destination',type:'address'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]};
test('one identity treasury isolates 8- and 18-decimal assets and pays the immutable 80/20 split',async()=>{
 const all=compile({'Assets.sol':{content:fixture}}),g=ganache.provider({logging:{quiet:true},chain:{chainId:99901,hardfork:'shanghai'}}),p=new BrowserProvider(g);p.pollingInterval=10;
 try{
 const sender=await p.getSigner(),platform=await p.getSigner(1),attestor=Wallet.createRandom(),recipient=Wallet.createRandom(),key=id('x:asset-owner');
 const deploy=async(file,name,args=[])=>{const a=all[file][name],c=await new ContractFactory(a.abi,'0x'+a.evm.bytecode.object,sender).deploy(...args);await c.waitForDeployment();return c};
 const factory=await deploy('AgoraVault.sol','AgoraVaultFactory',[await sender.getAddress(),attestor.address,await platform.getAddress()]);let treasuryAddress;
 for(const decimals of [8,18]){
 const asset=await deploy('Assets.sol','Asset',[decimals]),assetAddress=await asset.getAddress(),hook=await deploy('Assets.sol','Hook',[assetAddress]),pool=id('asset'+decimals),token=await deploy('Assets.sol','Token',[await sender.getAddress(),await hook.getAddress(),pool]);
 const vaultAddress=await factory.predict(await sender.getAddress(),pool,await token.getAddress(),await hook.getAddress(),assetAddress,[key],[8000]);
 await(await factory.createVault(pool,await token.getAddress(),await hook.getAddress(),assetAddress,[key],[8000])).wait();
 const vault=new Contract(vaultAddress,all['AgoraVault.sol'].AgoraVault.abi,sender),treasury=new Contract(await vault.treasuries(key),all['AgoraVault.sol'].AgoraRecipientTreasury.abi,sender);
 if(treasuryAddress)assert.equal(await treasury.getAddress(),treasuryAddress);treasuryAddress=await treasury.getAddress();
 const unit=10n**BigInt(decimals),fund=100n*unit;
 await(await asset.mint(await sender.getAddress(),fund)).wait();await(await asset.approve(await hook.getAddress(),fund)).wait();await(await hook.fund(pool,vaultAddress,fund)).wait();
 await(await vault.collect()).wait();await(await vault.route()).wait();
 assert.equal(await vault.quote(),assetAddress);assert.equal(await vault.totalReceived(),fund);assert.equal(await treasury.balances(vaultAddress),80n*unit);assert.equal(await treasury.totalCredited(assetAddress),80n*unit);assert.equal(await treasury.totalCredited(ZeroAddress),0n);
 await assert.rejects(sender.sendTransaction({to:vaultAddress,value:1}));await assert.rejects(treasury.creditToken(1));await assert.rejects(treasury.pay(recipient.address,1));
 const claim={identity:key,destination:recipient.address,nonce:0,deadline:Math.floor(Date.now()/1000)+600},signature=await attestor.signTypedData({name:'AgoraVault',version:'1',chainId:99901,verifyingContract:vaultAddress},types,claim);
 await(await vault.claim(key,recipient.address,0,claim.deadline,signature,false)).wait();
 assert.equal(await asset.balanceOf(recipient.address),80n*unit);assert.equal(await treasury.totalPaid(assetAddress),80n*unit);assert.equal(await treasury.balances(vaultAddress),0n);
 await(await vault.claimPlatform(false)).wait();assert.equal(await asset.balanceOf(await platform.getAddress()),20n*unit);assert.equal(await vault.totalReceived(),fund);assert.equal(await asset.balanceOf(vaultAddress),0n);
 await assert.rejects(async()=>{await(await vault.claim(key,recipient.address,0,claim.deadline,signature,false)).wait()});
 }
 assert.ok(all['AgoraVault.sol'].AgoraVaultFactory.evm.deployedBytecode.object.length/2<24576);
 }finally{await g.disconnect()}
});
