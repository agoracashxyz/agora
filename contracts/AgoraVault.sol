// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface IMontraToken {
    function factory() external view returns(address);
    function hook() external view returns(address);
    function poolId() external view returns(bytes32);
}
interface IMontraHook { function claim(bytes32 poolId, address to) external returns(uint256); }

interface IAgoraRegistry {
    function isVault(address vault) external view returns(bool);
}
interface IAgoraAllocation { function quote() external view returns(address); function treasuries(bytes32 identity) external view returns(address); }

/// @notice One deterministic treasury per provider account ID, reused across coins.
/// @dev Only registered coin vaults can credit and pay their own sub-balance.
/// The calling vault verifies the destination-bound OAuth attestation before paying.
contract AgoraRecipientTreasury is ReentrancyGuard {
    using SafeERC20 for IERC20;
    address public immutable registry;
    bytes32 public immutable identity;
    mapping(address => uint256) public balances;
    mapping(address => uint256) public paid;
    mapping(address => uint256) public totalCredited;
    mapping(address => uint256) public totalPaid;
    event Credited(address indexed vault, uint256 amount);
    event Paid(address indexed vault, address indexed destination, uint256 amount);
    error UnauthorizedVault();
    error InvalidPayment();
    constructor(bytes32 identity_) { registry=msg.sender; identity=identity_; }
    modifier onlyVault() {
        if(!IAgoraRegistry(registry).isVault(msg.sender) || IAgoraAllocation(msg.sender).treasuries(identity)!=address(this)) revert UnauthorizedVault();
        _;
    }
    function credit() external payable onlyVault {
        if(IAgoraAllocation(msg.sender).quote()!=address(0)) revert InvalidPayment();
        balances[msg.sender]+=msg.value; totalCredited[address(0)]+=msg.value;
        emit Credited(msg.sender,msg.value);
    }
    function creditToken(uint256 amount) external onlyVault nonReentrant {
        address asset=IAgoraAllocation(msg.sender).quote();
        if(asset==address(0)) revert InvalidPayment();
        uint256 beforeBalance=IERC20(asset).balanceOf(address(this));
        IERC20(asset).safeTransferFrom(msg.sender,address(this),amount);
        if(IERC20(asset).balanceOf(address(this))-beforeBalance!=amount) revert InvalidPayment();
        balances[msg.sender]+=amount;totalCredited[asset]+=amount;
        emit Credited(msg.sender,amount);
    }
    function pay(address payable destination,uint256 amount) external onlyVault nonReentrant {
        if(destination==address(0)||destination==address(this)||amount==0||amount>balances[msg.sender]) revert InvalidPayment();
        address asset=IAgoraAllocation(msg.sender).quote();
        balances[msg.sender]-=amount;paid[msg.sender]+=amount;totalPaid[asset]+=amount;
        if(asset==address(0)){(bool ok,)=destination.call{value:amount}(""); if(!ok) revert InvalidPayment();}
        else IERC20(asset).safeTransfer(destination,amount);
        emit Paid(msg.sender,destination,amount);
    }
}

/// @notice A quote-asset vault for one Montra token. No owner withdrawal or route changes.
/// @dev The identity attestor is trusted to verify OAuth ownership; it cannot change shares.
contract AgoraVault is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;
    address public immutable quote;
    address public immutable montraFactory;
    address public immutable registry;
    address public immutable token;
    address public immutable hook;
    address public immutable attestor;
    address public immutable platform;
    bytes32[] public identities;
    mapping(bytes32 => uint16) public shares;
    mapping(bytes32 => uint256) public claimed;
    mapping(bytes32 => uint256) public routed;
    mapping(bytes32 => address) public treasuries;
    mapping(bytes32 => uint256) public nonces;
    uint256 public totalReleased;
    uint256 public platformClaimed;
    bytes32 public constant CLAIM_TYPEHASH = keccak256("Claim(bytes32 identity,address destination,uint256 nonce,uint256 deadline)");
    event Collected(address indexed token, uint256 amount);
    event Routed(bytes32 indexed identity,address indexed treasury,uint256 amount);
    event Claimed(bytes32 indexed identity, address indexed destination, uint256 amount, uint256 nonce);
    event PlatformClaimed(address indexed destination, uint256 amount);
    error InvalidConfiguration();
    error InvalidAuthorization();
    error NothingToClaim();
    error TransferFailed();

    constructor(address factory_,address token_,address hook_,address attestor_,address platform_,address quote_,bytes32[] memory ids,uint16[] memory bps,address[] memory recipients_)
        EIP712("AgoraVault", "1") {
        if(factory_==address(0)||token_==address(0)||hook_==address(0)||attestor_==address(0)||platform_==address(0)||ids.length==0||ids.length>8||ids.length!=bps.length||ids.length!=recipients_.length) revert InvalidConfiguration();
        quote=quote_;if(quote_!=address(0)&&quote_.code.length==0) revert InvalidConfiguration();
        registry=msg.sender;montraFactory=factory_;token=token_;hook=hook_;attestor=attestor_;platform=platform_;
        uint256 sum;
        for(uint256 i;i<ids.length;i++) {
            if(ids[i]==bytes32(0)||bps[i]==0||shares[ids[i]]!=0) revert InvalidConfiguration();
            if(recipients_[i]==address(0)) revert InvalidConfiguration();
            shares[ids[i]]=bps[i];treasuries[ids[i]]=recipients_[i];identities.push(ids[i]);sum+=bps[i];
        }
        if(sum!=8000) revert InvalidConfiguration();
    }
    receive() external payable { if(quote!=address(0)) revert InvalidConfiguration(); }
    function assetBalance() public view returns(uint256) { return quote==address(0)?address(this).balance:IERC20(quote).balanceOf(address(this)); }
    function totalReceived() public view returns(uint256) { return assetBalance()+totalReleased; }
    function available(bytes32 identity) public view returns(uint256) {
        return Math.mulDiv(totalReceived(),shares[identity],10000)-claimed[identity];
    }
    function platformAvailable() public view returns(uint256) {
        return Math.mulDiv(totalReceived(),2000,10000)-platformClaimed;
    }
    function collect() external nonReentrant returns(uint256) { return _collect(); }
    function _collect() private returns(uint256 amount) {
        if(IMontraToken(token).factory()!=montraFactory||IMontraToken(token).hook()!=hook) revert InvalidConfiguration();
        uint256 beforeBalance=assetBalance();
        IMontraHook(hook).claim(IMontraToken(token).poolId(),address(this));
        amount=assetBalance()-beforeBalance;
        emit Collected(token,amount);
        _route();
    }
    /// @notice Move collected fees to their fixed recipient treasuries without authorizing a withdrawal.
    function route() external nonReentrant { _route(); }
    function _route() private {
        uint256 received=totalReceived();
        for(uint256 i;i<identities.length;i++) {
            bytes32 identity=identities[i];
            uint256 amount=Math.mulDiv(received,shares[identity],10000)-routed[identity];
            if(amount==0) continue;
            routed[identity]+=amount;totalReleased+=amount;
            if(quote==address(0)) AgoraRecipientTreasury(treasuries[identity]).credit{value:amount}();
            else { IERC20(quote).forceApprove(treasuries[identity],amount); AgoraRecipientTreasury(treasuries[identity]).creditToken(amount); }
            emit Routed(identity,treasuries[identity],amount);
        }
    }
    function claim(bytes32 identity,address payable destination,uint256 nonce,uint256 deadline,bytes calldata signature,bool collectFirst)
        external nonReentrant returns(uint256 amount) {
        if(destination==address(0)||destination==address(this)||shares[identity]==0||nonce!=nonces[identity]||block.timestamp>deadline) revert InvalidAuthorization();
        bytes32 digest=_hashTypedDataV4(keccak256(abi.encode(CLAIM_TYPEHASH,identity,destination,nonce,deadline)));
        if(ECDSA.recover(digest,signature)!=attestor) revert InvalidAuthorization();
        if(collectFirst) _collect(); else _route();
        amount=available(identity);
        if(amount==0) revert NothingToClaim();
        nonces[identity]=nonce+1;claimed[identity]+=amount;
        AgoraRecipientTreasury(treasuries[identity]).pay(destination,amount);
        emit Claimed(identity,destination,amount,nonce);
    }
    /// @notice Anyone can trigger this; the payment always goes to the immutable platform wallet.
    function claimPlatform(bool collectFirst) external nonReentrant returns(uint256 amount) {
        if(collectFirst) _collect();amount=platformAvailable();if(amount==0) revert NothingToClaim();
        platformClaimed+=amount;totalReleased+=amount;
        if(quote==address(0)){(bool ok,)=platform.call{value:amount}("");if(!ok) revert TransferFailed();}
        else IERC20(quote).safeTransfer(platform,amount);
        emit PlatformClaimed(platform,amount);
    }
}

contract AgoraVaultFactory {
    uint256 public constant VERSION = 3;
    mapping(address => bool) public isVault;
    mapping(bytes32 => address) public recipientTreasuries;
    event RecipientTreasuryCreated(bytes32 indexed identity,address indexed treasury);
    address public immutable montraFactory;
    address public immutable attestor;
    address public immutable platform;
    event VaultCreated(address indexed launcher,address indexed token,address indexed vault,bytes32[] identities,uint16[] shares);
    constructor(address montra_,address attestor_,address platform_) {
        require(montra_!=address(0)&&attestor_!=address(0)&&platform_!=address(0),"zero_address");
        montraFactory=montra_;attestor=attestor_;platform=platform_;
    }
    function predictTreasury(bytes32 identity) public view returns(address) {
        bytes32 codeHash=keccak256(abi.encodePacked(type(AgoraRecipientTreasury).creationCode,abi.encode(identity)));
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff),address(this),identity,codeHash)))));
    }
    function ensureTreasury(bytes32 identity) public returns(address treasury) {
        require(identity!=bytes32(0),"zero_identity");
        treasury=recipientTreasuries[identity];
        if(treasury==address(0)) {
            treasury=address(new AgoraRecipientTreasury{salt:identity}(identity));
            recipientTreasuries[identity]=treasury;
            emit RecipientTreasuryCreated(identity,treasury);
        }
    }
    function createVault(bytes32 salt,address token,address hook,address quote,bytes32[] calldata ids,uint16[] calldata bps) external returns(address vault) {
        bytes32 scoped=keccak256(abi.encode(msg.sender,salt));
        require(ids.length>0&&ids.length<=8&&ids.length==bps.length,"invalid_recipients");
        address[] memory recipients=new address[](ids.length);
        for(uint256 i;i<ids.length;i++) recipients[i]=ensureTreasury(ids[i]);
        vault=address(new AgoraVault{salt:scoped}(montraFactory,token,hook,attestor,platform,quote,ids,bps,recipients));
        isVault[vault]=true;
        emit VaultCreated(msg.sender,token,vault,ids,bps);
    }
    function predict(address launcher,bytes32 salt,address token,address hook,address quote,bytes32[] calldata ids,uint16[] calldata bps) external view returns(address) {
        address[] memory recipients=new address[](ids.length);
        for(uint256 i;i<ids.length;i++) recipients[i]=predictTreasury(ids[i]);
        bytes32 codeHash=keccak256(abi.encodePacked(type(AgoraVault).creationCode,abi.encode(montraFactory,token,hook,attestor,platform,quote,ids,bps,recipients)));
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff),address(this),keccak256(abi.encode(launcher,salt)),codeHash)))));
    }
}
