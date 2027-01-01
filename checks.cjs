const a=require('./Calculadora_Ticketing_V2.js'),assert=require('assert'),fs=require('fs')
const html=fs.readFileSync('index.html','utf8'),calc=fs.readFileSync('calculadora.html','utf8')
for(const m of (html+calc).matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(m[1])
let t={tt:'test',inicio:'2026-12-20T04:35',fin:'2026-12-20T11:16',computaSLA:false,causa:'Test',solucion:'test',razonNoImputable:'Cliente',brigada:'Ninguna',ambito:'Metropolitano'}
for(const asignacionTotal of ['Cliente','Ufinet']){
 for(const [fin,d] of [[t.fin,24060],['2026-12-21T11:16:03',110463]]){
 const o=a.salidaCierre({...t,fin},[],{asignacionTotal}),r=o.registro.resultado
 console.log(r.cliente,r.ufinet)
 assert.equal(r[asignacionTotal.toLowerCase()],d);assert.equal(r.otros,0)
 for(const f of [o.texto,o.tsv,o.tablaHTML])assert(f.includes('RESPONSABLE / MOTIVO')&&f.includes('TM1')===(asignacionTotal==='Cliente'))
 const h=JSON.parse(JSON.stringify(o.registro));assert.equal(a.salidaCierre(h.ticket,h.eventos,h.alternativas).texto,o.texto)
 }}
assert(a.salidaCierre({...t,razonNoImputable:'test'},[{inicio:t.inicio,fin:t.fin,estado:'Suspendido',responsable:'Otros',motivo:'Test'}]).texto.includes('TM1'))
const part=(x,y)=>html.slice(html.indexOf(x),html.indexOf(y,html.indexOf(x)))
const lines=html.split('\n').filter(l=>/^(const ticketRank|function (ticketOrdered|ticketLine|ticketText|handoffText)\()/.test(l)).join('\n')
eval(part('function dateInput','function d(v)')+part('function ticketHeading','function handoffText')+lines+`
const $=k=>({value:k==='handoffTime'?'2026-12-20T11:16':''})
const tickets=['Alta','EN CURSO','EN CURSO','Baja'].map((priority,i)=>({priority,created:String(4-i),number:'T'+i}))
assert.equal(dateInput('2026/12/20 04:35 GMT-5'),'2026-12-20T04:35')
assert.equal(dateInput(dateText('2026-12-20T04:35')),'2026-12-20T04:35')
const h=handoffText();assert(/Pendientes en curso.*T2.*T1.*Otros pendientes.*T0.*T3/s.test(h))
console.log('OK')`)
// Todo Ufinet: no hay tiempo no imputable, así que la razón es siempre «No aplica».
for(const razonNoImputable of ['','No aplica','Texto anterior'])assert(a.salidaCierre({...t,razonNoImputable},[],{asignacionTotal:'Ufinet'}).texto.includes('Razón de tiempo no imputable: No aplica'));console.log('No aplica OK')
