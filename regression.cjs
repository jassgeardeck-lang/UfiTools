const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const turn=require('./turno.js'),cli=require('./diagnostico.js')
const now=Date.parse('2026-12-20T14:00Z'),date=new Date(now).toISOString()
const t={id:'sample',number:'TEST',priority:'Alta',origin:'chat',reason:'Demo',created:date,updated:date,follow:'A'}
for(const [n,expected] of [[0,0],[29,0],[30,1],[59,1],[60,2],[119,2],[120,3]])assert.equal(turn.level(t,turn.defaults,now+n*60000),expected)
assert(!turn.valid([40,35,60]))
const updated=turn.log(t,{...t,follow:'B'},date)
assert.equal(updated.log[0].text,'A')
const backup={format:'UfiTools/tickets/1',rows:[updated,t]}
assert.equal(turn.merge(backup,[],['Alta']).length,1)
assert.equal(turn.merge(backup,[t],['Alta']).length,0)
assert.throws(()=>turn.merge({...backup,rows:[{...t,created:'bad'}]},[],['Alta']))
const sample='SW1#show interface port-list 25 statistics\nInterface: port25\nP25 enable up(1000M/full)\nCRCAlignErrors(Pkts): 0\nOutputDiscard(Pkts): 4,390\nOptical Rx Power dBm -6.1790 *\nHigh Warn Threshold : dBm -2.9930\nLow Warn Threshold : dBm -18.9620\nF08E.DB1B.98D6 uni1 2153 dynamic'
const r=cli.report(sample,sample.replace('4,390','4,398'),'Correo')
assert.match(r,/incremento \+8/);assert.match(r,/normal/);assert.match(r,/dinámicas distintas observadas · 1/)
assert.match(cli.report(sample,sample.replace('SW1','SW2')),/Sin comparación/)
assert.match(cli.report(sample,sample.replace('4,390','1')),/contador menor/)
assert.match(cli.report(sample.replace('-6.1790','-20'),''),/advertencia/)
assert.match(cli.report('MikroTik RouterOS probably power outage',''),/Confirmar en sitio/)
assert.equal(cli.parse('100 input errors, 10 CRC, 0 frame').counters.CRC,10)
const read=p=>fs.readFileSync(p,'utf8'),html=read('index.html')
for(const name of ['index.html','cli.html','calculadora.html','sla.html']){
 const source=read(name)
 for(const m of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)){
  const fn=m[1].match(/src="([^"?]+)/)?.[1]
  new vm.Script(fn?read(fn):m[2])
 }
}
assert(read('cli.html').includes('src="diagnostico.js'))
const nodes={},store=new Map([['noc.ufinet.v4.tickets',JSON.stringify([t])],['noc.ufinet.v4.webInventory',JSON.stringify({rows:[['DEMO','NODE01','192.0.2.1']],updated:date})]])
function el(id){return {id,hidden:false,value:'',innerHTML:'',textContent:'',style:{},classList:{toggle(){},contains(){return false}},dataset:{},setAttribute(){},querySelectorAll(){return []},querySelector(){return null},addEventListener(k,f){this['on'+k]=f},append(){},replaceChildren(){},focus(){},showModal(){},reset(){},close(){}}}
for(const m of html.matchAll(/ id="([^"]+)"/g))nodes[m[1]]=el(m[1])
const ctx={console,TextEncoder,TextDecoder,URL,Blob,Intl,setTimeout(){},clearTimeout(){},setInterval(){},confirm:()=>true,location:{hash:''},navigator:{},document:{documentElement:el(),getElementById:id=>nodes[id],querySelector:()=>el(),querySelectorAll:()=>[],addEventListener(k,f){this['on'+k]=f},createElement:()=>el()},scrollTo(){},addEventListener(){},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)}}
ctx.window=ctx;vm.createContext(ctx)
const run=s=>vm.runInContext(s,ctx)
for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g))run(m[1].includes('turno.js')?read('turno.js'):m[2])
assert.equal(run('inv[0][1]'),'NODE01')
assert.equal(nodes.home.hidden,false);assert.match(nodes.ticketList.innerHTML,/TEST/)
run('show("tickets")');assert.equal(nodes.tickets.hidden,false)
nodes.ticketList.onchange({target:{dataset:{rank:t.id},value:'EN CURSO'}})
assert.match(nodes.handoffPreview.value,/Pendientes en curso/)
const click=d=>ctx.document.onclick({target:{closest:()=>({dataset:d})}})
click({resolve:t.id});assert(!nodes.handoffPreview.value.includes('TEST'));assert.equal(run('resolved.length'),1)
click({reopen:t.id});assert.match(nodes.handoffPreview.value,/TEST/)
nodes.tkNumber.value='TEST2';nodes.tkPriority.value='Alta';nodes.tkReason.value='Test';nodes.tkOrigin.value='chat'
nodes.ticketForm.onsubmit({preventDefault(){}})
assert.equal(run('tickets.length'),2)
assert.equal(run('inv.length'),1)
console.log('OK · alertas, historial, restauración, CLI, inicio, pendientes, entrega, archivo y caché local')
