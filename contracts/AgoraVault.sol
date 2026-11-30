// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

interface IMontraToken {
    function factory() external view returns(address);
    function hook() external view returns(address);
    function poolId() external view returns(bytes32);
}
interface IMontraHook { function claim(bytes32 poolId, address to) external returns(uint256); }

/// @notice A native-HYPE vault for one Montra token. No owner withdrawal or route changes.
/// @dev The identity attestor is trusted to verify OAuth ownership; it cannot change shares.
contract AgoraVault is EIP712, ReentrancyGuard {
    address public immutable montraFactory;
    address public immutable token;
    address public immutable hook;
    address public immutable attestor;
    address public immutable platform;
    bytes32[] public identities;
    mapping(bytes32 => uint16) public shares;
    mapping(bytes32 => uint256) public claimed;
    mapping(bytes32 => uint256) public nonces;
    uint256 public totalReleased;
    uint256 public platformClaimed;
    bytes32 public constant CLAIM_TYPEHASH = keccak256("Claim(bytes32 identity,address destination,uint256 nonce,uint256 deadline)");
    event Collected(address indexed token, uint256 amount);
    event Claimed(bytes32 indexed identity, address indexed destination, uint256 amount, uint256 nonce);
    event PlatformClaimed(address indexed destination, uint256 amount);
    error InvalidConfiguration();
    error InvalidAuthorization();
    error NothingToClaim();
    error TransferFailed();

    constructor(address factory_,address token_,address hook_,address attestor_,address platform_,bytes32[] memory ids,uint16[] memory bps)
        EIP712("AgoraVault", "1") {
        if(factory_==address(0)||token_==address(0)||hook_==address(0)||attestor_==address(0)||platform_==address(0)||ids.length==0||ids.length>8||ids.length!=bps.length) revert InvalidConfiguration();
        montraFactory=factory_;token=token_;hook=hook_;attestor=attestor_;platform=platform_;
        uint256 sum;
        for(uint256 i;i<ids.length;i++) {
            if(ids[i]==bytes32(0)||bps[i]==0||shares[ids[i]]!=0) revert InvalidConfiguration();
            shares[ids[i]]=bps[i];identities.push(ids[i]);sum+=bps[i];
        }
        if(sum!=8000) revert InvalidConfiguration();
    }
    receive() external payable {}
    function totalReceived() public view returns(uint256) { return address(this).balance+totalReleased; }
    function available(bytes32 identity) public view returns(uint256) {
        return Math.mulDiv(totalReceived(),shares[identity],10000)-claimed[identity];
    }
    function platformAvailable() public view returns(uint256) {
        return Math.mulDiv(totalReceived(),2000,10000)-platformClaimed;
    }
    function collect() external nonReentrant returns(uint256) { return _collect(); }
    function _collect() private returns(uint256 amount) {
        if(IMontraToken(token).factory()!=montraFactory||IMontraToken(token).hook()!=hook) revert InvalidConfiguration();
        uint256 beforeBalance=address(this).balance;
        IMontraHook(hook).claim(IMontraToken(token).poolId(),address(this));
        amount=address(this).balance-beforeBalance;
        emit Collected(token,amount);
    }
    function claim(bytes32 identity,address payable destination,uint256 nonce,uint256 deadline,bytes calldata signature,bool collectFirst)
        external nonReentrant returns(uint256 amount) {
        if(destination==address(0)||destination==address(this)||shares[identity]==0||nonce!=nonces[identity]||block.timestamp>deadline) revert InvalidAuthorization();
        bytes32 digest=_hashTypedDataV4(keccak256(abi.encode(CLAIM_TYPEHASH,identity,destination,nonce,deadline)));
        if(ECDSA.recover(digest,signature)!=attestor) revert InvalidAuthorization();
        if(collectFirst) _collect();
        amount=available(identity);
        if(amount==0) revert NothingToClaim();
        nonces[identity]=nonce+1;claimed[identity]+=amount;totalReleased+=amount;
        (bool ok,)=destination.call{value:amount}("");if(!ok) revert TransferFailed();
        emit Claimed(identity,destination,amount,nonce);
    }
    /// @notice Anyone can trigger this; the payment always goes to the immutable platform wallet.
    function claimPlatform(bool collectFirst) external nonReentrant returns(uint256 amount) {
        if(collectFirst) _collect();amount=platformAvailable();if(amount==0) revert NothingToClaim();
        platformClaimed+=amount;totalReleased+=amount;
        (bool ok,)=platform.call{value:amount}("");if(!ok) revert TransferFailed();
        emit PlatformClaimed(platform,amount);
    }
}

contract AgoraVaultFactory {
    address public immutable montraFactory;
    address public immutable attestor;
    address public immutable platform;
    event VaultCreated(address indexed launcher,address indexed token,address indexed vault,bytes32[] identities,uint16[] shares);
    constructor(address montra_,address attestor_,address platform_) {
        require(montra_!=address(0)&&attestor_!=address(0)&&platform_!=address(0),"zero_address");
        montraFactory=montra_;attestor=attestor_;platform=platform_;
    }
    function createVault(bytes32 salt,address token,address hook,bytes32[] calldata ids,uint16[] calldata bps) external returns(address vault) {
        bytes32 scoped=keccak256(abi.encode(msg.sender,salt));
        vault=address(new AgoraVault{salt:scoped}(montraFactory,token,hook,attestor,platform,ids,bps));
        emit VaultCreated(msg.sender,token,vault,ids,bps);
    }
    function predict(address launcher,bytes32 salt,address token,address hook,bytes32[] calldata ids,uint16[] calldata bps) external view returns(address) {
        bytes32 codeHash=keccak256(abi.encodePacked(type(AgoraVault).creationCode,abi.encode(montraFactory,token,hook,attestor,platform,ids,bps)));
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff),address(this),keccak256(abi.encode(launcher,salt)),codeHash)))));
    }
}
