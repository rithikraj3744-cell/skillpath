// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
/// @notice Hash-only certificate registry. No names, scores or learner IDs on chain.
contract SkillPathCertificates {
    address public immutable issuer;
    struct Proof { bytes32 digest; bool revoked; }
    mapping(bytes32 => Proof) public proofs;
    event Anchored(bytes32 indexed id, bytes32 digest);
    event Revoked(bytes32 indexed id);
    constructor() { issuer = msg.sender; }
    modifier onlyIssuer() { require(msg.sender == issuer, "Issuer only"); _; }
    function anchor(bytes32 id, bytes32 digest) external onlyIssuer {
        require(id != bytes32(0) && digest != bytes32(0), "Empty proof");
        require(proofs[id].digest == bytes32(0) && !proofs[id].revoked, "Already recorded");
        proofs[id] = Proof(digest, false);
        emit Anchored(id, digest);
    }
    // Allows a tombstone before anchoring, so revoked IDs cannot be reused.
    function revoke(bytes32 id) external onlyIssuer {
        require(id != bytes32(0), "Empty id");
        proofs[id].revoked = true;
        emit Revoked(id);
    }
}
