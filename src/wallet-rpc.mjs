import {Transaction,getAddress} from 'ethers';
const reads=new Set(['eth_chainId','net_version','eth_blockNumber','eth_getBalance','eth_getTransactionCount','eth_gasPrice','eth_maxPriorityFeePerGas','eth_feeHistory','eth_estimateGas','eth_call','eth_getCode','eth_getBlockByNumber','eth_getTransactionByHash','eth_getTransactionReceipt']);
export async function walletRpc(chain,db,request){const id=request?.id??null;try{
 if(!chain.rpc||chain.env.WALLET_RPC_ENABLED!=='1')throw Error('Wallet connection is not enabled yet.');
 if(request?.jsonrpc!=='2.0'||!Array.isArray(request.params)||JSON.stringify(request.params).length>32768)throw Error('Invalid RPC request.');
 const {method,params}=request;
 if(method==='eth_sendRawTransaction'){
  if(params.length!==1||typeof params[0]!=='string'||params[0].length>20000)throw Error('Invalid transaction.');
  const tx=Transaction.from(params[0]);if(tx.chainId!==99901n||!tx.from||!tx.to)throw Error('Wrong network or unsigned transaction.');
  const plans=db.prepare('SELECT body,vault,state FROM plans WHERE lower(launcher)=lower(?) ORDER BY created DESC LIMIT 100').all(tx.from);
  const planned=plans.some(p=>JSON.parse(p.body).transactions.some(t=>t.to.toLowerCase()===tx.to.toLowerCase()&&t.data.toLowerCase()===tx.data.toLowerCase()&&BigInt(t.value)===tx.value));
  const vault=db.prepare("SELECT vault FROM plans WHERE lower(vault)=lower(?) AND state='live'").get(tx.to);
  const validClaim=vault&&tx.value===0n&&(chain.transport?['claim']:['claim','collect','claimPlatform']).some(name=>tx.data.startsWith(chain.vaultInterface.getFunction(name).selector));
  if(!planned&&!validClaim)throw Error('This connection only submits Agora launches and claims.');
 }else if(!reads.has(method))throw Error('Unsupported RPC method.');
 return {jsonrpc:'2.0',id,result:method==='eth_sendRawTransaction'?await chain.submitRaw(params[0]):await chain.rpc.send(method,params)};
 }catch(e){return {jsonrpc:'2.0',id,error:{code:-32000,message:e.shortMessage||((e.code||e.info)?'The chain could not process this request.':e.message)}}}}
