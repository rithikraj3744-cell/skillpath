const fs=require('fs'),solc=require('solc'),{id}=require('ethers');
const root=require('path').resolve(__dirname,'../..');
const abi={anchor:id('anchor(bytes32,bytes32)').slice(0,10),revoke:id('revoke(bytes32)').slice(0,10),proofs:id('proofs(bytes32)').slice(0,10),issuer:id('issuer()').slice(0,10)};
fs.writeFileSync(root+'/public/js/certificate-abi.js','export const CERT_ABI='+JSON.stringify(abi)+';\n');
const input={language:'Solidity',sources:{'SkillPathCertificates.sol':{content:fs.readFileSync(root+'/contracts/SkillPathCertificates.sol','utf8')}},settings:{evmVersion:'shanghai',optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}};
const result=JSON.parse(solc.compile(JSON.stringify(input)));if(result.errors?.some(e=>e.severity==='error'))throw new Error(JSON.stringify(result.errors));
const contract=result.contracts['SkillPathCertificates.sol'].SkillPathCertificates;
fs.writeFileSync(root+'/contracts/SkillPathCertificates.compiled.json',JSON.stringify({compiler:solc.version(),evmVersion:'shanghai',abi:contract.abi,bytecode:'0x'+contract.evm.bytecode.object},null,2));
fs.mkdirSync(root+'/public/vendor',{recursive:true});fs.copyFileSync(require.resolve('qrcode-generator'),root+'/public/vendor/qrcode.js');// The upstream distribution preserves its MIT copyright notice in qrcode.js.
fs.copyFileSync(require.resolve('qrcode-generator').replace('qrcode.js','README.md'),root+'/public/vendor/qrcode-README.md');
console.log('Contract compiled; ABI selectors and local QR library prepared.');
