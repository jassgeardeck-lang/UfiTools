const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const cli=require('./cli-panel.js'),html=fs.readFileSync('cli.html','utf8');
const data=JSON.parse(html.split('const DATA=')[1].split(';const $=')[0]);
assert(data.length>=496);
const ids=new Set([...html.matchAll(/data-field="(\w+)"/g)].map(m=>m[1]));
const identify=vm.runInNewContext('('+html.slice(html.indexOf('function identify'),html.indexOf('async function copy'))+')');
for(const [sample,id] of Object.entries({'Cisco Nexus9000 C93180YC-EX':'3','IOS XR':'2',ASR920:'asr','4948E':'cat',RAX711:'rax',RouterOS:'mt',ISCOM2948:'4',TiMOS:'6','Huawei VRP':'5','Cisco IOS':'1'}))assert.equal(identify(sample)[0],id);
for(const id of ['1','2','3','4','5','6','asr','cat','mt','rax']){
 for(const wan of [true,false]){
  const rows=cli.catalog(data,id,wan);
  if(!wan||!['mt','rax'].includes(id))assert(rows.length);
  for(const r of rows){
   assert.equal(r[1]==='Diagnóstico integral',wan);
   const x=cli.expand(r.pattern,{},id);
   for(const k of x.fields)assert(ids.has(k),'Falta '+k);
   assert(!/[{}]/.test(x.c));
   assert.equal(x.fields.length,x.missing.length);
   assert(!/192\.0\.2\.|8\.8\.8\.8|ECEC00000000|port-list 44|Te0\/0\/0\/22/.test(x.c));
   if(!wan&&cli.packs.Reinicios(r))assert.equal(x.fields.length,0);
  }
 }
}
const cmd=(c,p,f)=>cli.expand(c,p,f).c;
assert.equal(cmd('{iface_full} {iface_short}',{iface:'Eth1/21'},'3'),'Ethernet1/21 Eth1/21');
assert.equal(cmd('{iface_loc}',{iface:'Te0/0/0/22'},'2'),'0/0/0/22');
assert.equal(cmd('{iface}',{iface:'1/1/c29/1'},'6'),'1/1/c29/1');
assert.equal(cmd('{mainif_loc}',{mainif:'Te0/0/0/8'},'2'),'0/0/0/8');
assert.equal(cmd('{port} {vlan}',{port:'25',vlan:'2153'},'4'),'25 2153');
for(const [k,v] of Object.entries({iface:'Eth1/21; test',vlan:'4095',peer:'256.1.1.1',count:'101',nni:'3',uni:'5'}))assert(cli.expand('{'+k+'}',{[k==='count'?'pingcount':k]:v},'3').missing.length);
console.log('OK · '+data.length+' entradas originales, '+cli.extra.length+' adicionales, 10 plataformas');
