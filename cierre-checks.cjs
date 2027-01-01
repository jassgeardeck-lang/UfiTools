// Distribución de tiempos del cierre: Cliente, Ufinet, Otros y No imputable son categorías independientes.
const a=require('./Calculadora_Ticketing_V2.js'),assert=require('node:assert/strict')
const base={tt:'TEST',inicio:'2026-12-20T04:00',fin:'2026-12-20T10:00',computaSLA:true,causa:'Test',solucion:'Test',brigada:'Ninguna',ambito:'Metropolitano'}
const razon='Inundación con comunicado oficial 123',T=21600,H=3600
const ev=(h1,h2,responsable,estado='Suspendido',extra={})=>({inicio:`2026-12-20T${h1}`,fin:`2026-12-20T${h2}`,estado,responsable,motivo:'Motivo',...extra})
function cuadra(r){
 assert.equal(r.cliente+r.ufinet+r.otros+r.noImputable,r.total)
 assert.equal(r.cliente+r.ufinet+r.otros,r.totalImputable)
 assert.equal(r.filas.reduce((n,f)=>n+f.segundos,0),r.total)
 for(let i=0;i<r.filas.length;i++){assert(r.filas[i].segundos>0);assert.equal(r.filas[i].inicio,i?r.filas[i-1].fin:r.inicio)}
 assert.equal(r.filas.at(-1).fin,r.fin)
}
const fila=(o,k)=>o.resumen.concat(o.final).filter(x=>x[0]===k).map(x=>x[1])
let n=0;const test=(name,fn)=>{fn();n++;console.log('OK ·',name)}
const total=(quien,clave)=>()=>{
 for(const fin of [base.fin,'2026-12-21T10:00:03']){
  const o=a.salidaCierre({...base,fin},[],{asignacionTotal:quien}),r=o.registro.resultado
  cuadra(r);assert.equal(r[clave],r.total);assert.equal(r.totalImputable,r.total)
  for(const k of ['cliente','ufinet','otros','noImputable'])if(k!==clave)assert.equal(r[k],0)
  assert.deepEqual(fila(o,'Razón de tiempo no imputable'),['No aplica'])
 }}
test('1 todo Cliente',total('Cliente','cliente'))
test('2 todo Ufinet',total('Ufinet','ufinet'))
test('3 todo Otros',total('Otros','otros'))
test('4 todo No imputable con justificación',()=>{
 const o=a.salidaCierre({...base,razonNoImputable:razon},[],{asignacionTotal:'No imputable'}),r=o.registro.resultado
 cuadra(r);assert.equal(r.noImputable,T);assert.equal(r.totalImputable,0);assert.equal(r.cliente+r.ufinet+r.otros,0)
 for(const f of [o.texto,o.tsv,o.tablaHTML])assert(f.includes(razon))
})
test('5 No imputable sin justificación bloquea el cierre',()=>{
 for(const razonNoImputable of [undefined,'','   ','No aplica','N/A','s/n','-','Ninguna']){
  const t={...base,razonNoImputable}
  assert.throws(()=>a.salidaCierre(t,[],{asignacionTotal:'No imputable'}),/razón documentada/)
  assert.throws(()=>a.salidaCierre(t,[ev('05:00','06:00','No imputable')],{confirmarResidual:true}),/razón documentada/)
  assert.throws(()=>a.imputarTodo(t,'No imputable'),/razón documentada/)
  const r=a.eventosTicket(t,[],{asignacionTotal:'No imputable'});assert(r.tiemposValidos&&!r.listo)
 }
 assert.throws(()=>a.salidaCierre({...base,razonNoImputable:razon},[ev('05:00','06:00','No imputable','En progreso')],{confirmarResidual:true}),/Justifique/)
})
const mixta=[ev('04:00','05:00','Cliente','Pendiente cliente'),ev('05:00','07:00','Ufinet','En progreso'),ev('07:00','07:30','Otros','Escalado al proveedor'),ev('07:30','10:00','No imputable')]
test('6 distribución mixta',()=>{
 const t={...base,razonNoImputable:razon}
 for(const lista of [mixta,[...mixta].reverse()]){
  const o=a.salidaCierre(t,lista,{metodo:'cronologico'}),r=o.registro.resultado
  cuadra(r);assert.deepEqual([r.cliente,r.ufinet,r.otros,r.noImputable,r.totalImputable],[H,2*H,H/2,2.5*H,3.5*H])
 }
 const r=a.salidaCierre(base,[ev('05:00','06:00','Cliente')],{confirmarResidual:true}).registro.resultado
 cuadra(r);assert.deepEqual([r.cliente,r.ufinet,r.noImputable],[H,5*H,0])
})
test('7 intervalos superpuestos',()=>{
 for(const metodo of ['eventos','cronologico'])assert.throws(()=>a.salidaCierre(base,[ev('04:00','07:00','Cliente'),ev('06:59','10:00','Otros')],{metodo,confirmarResidual:true}),/Superposición/)
 assert.throws(()=>a.salidaCierre(base,[ev('04:00','10:00','Cliente'),ev('05:00','06:00','Otros')]),/Superposición/)
})
test('8 intervalos incompletos, invertidos o fuera de rango',()=>{
 const crono={metodo:'cronologico'}
 assert.throws(()=>a.salidaCierre(base,[ev('04:00','05:00','Cliente'),ev('06:00','10:00','Otros')],crono),/Falta asignar/)
 assert.throws(()=>a.salidaCierre(base,[ev('04:00','09:00','Cliente')],crono),/Falta el tramo final/)
 assert.throws(()=>a.salidaCierre(base,[],crono),/Falta el tramo final/)
 assert.throws(()=>a.salidaCierre(base,[ev('04:00','09:00','Cliente')]),/Confirme/)
 assert.throws(()=>a.salidaCierre(base,[ev('06:00','05:00','Cliente')],{confirmarResidual:true}),/invertido/)
 assert.throws(()=>a.salidaCierre(base,[ev('03:00','05:00','Cliente')],{confirmarResidual:true}),/fuera de la incidencia/)
 assert.throws(()=>a.salidaCierre(base,[ev('04:00','10:00','')],crono),/responsable/)
})
test('9 total imputable: 500 distribuciones aleatorias',()=>{
 let seed=7;const rnd=k=>(seed=seed*48271%2147483647)%k,quien=['Cliente','Ufinet','Otros','No imputable'],ini=a.instante(base.inicio)
 for(let i=0;i<500;i++){
  const cortes=[...new Set([0,T,...Array.from({length:rnd(7)},()=>1+rnd(T-1))])].sort((x,y)=>x-y),esperado={Cliente:0,Ufinet:0,Otros:0,'No imputable':0}
  const lista=cortes.slice(1).map((c,j)=>{const responsable=quien[rnd(4)];esperado[responsable]+=c-cortes[j];return {inicio:a.civil(ini+cortes[j]),fin:a.civil(ini+c),estado:'Suspendido',responsable,motivo:'Motivo'}})
  const r=a.salidaCierre({...base,razonNoImputable:razon},lista,{metodo:'cronologico'}).registro.resultado
  cuadra(r);assert.deepEqual([r.cliente,r.ufinet,r.otros,r.noImputable],quien.map(q=>esperado[q]));assert.equal(r.totalImputable,T-esperado['No imputable'])
 }
})
test('formato de exportación: nueve filas de resumen, sin duplicados',()=>{
 const o=a.salidaCierre(base,[],{asignacionTotal:'Cliente'})
 assert.deepEqual(o.resumen.map(x=>x[0]),['Ticket','Hora inicio de la incidencia','Hora fin de la incidencia','Tiempo total de la falla','Tiempo imputable a Cliente','Tiempo imputable a Otros','Tiempo no imputable','Tiempo imputable a Ufinet','Tiempo total imputable'])
 for(const f of [o.texto,o.tsv,o.tablaHTML])assert.equal(f.split('Tiempo total imputable').length,2)
})
test('motor por tramos usa las mismas reglas',()=>{
 const t={...base,razonNoImputable:razon}
 for(const [q,k] of [['Cliente','cliente'],['Ufinet','ufinet'],['Otros','otros'],['No imputable','noImputable']]){
  const r=a.calcula(t,a.imputarTodo(t,q));assert(r.coincide);assert.equal(r[k],T);assert.equal(r.totalImputable,q==='No imputable'?0:T)
  assert(a.cierre(t,r).texto.includes('Razón de Tiempo no imputable: '+(q==='No imputable'?razon:'No aplica')))
 }
 assert.throws(()=>a.cierre(base,a.calcula(t,a.imputarTodo(t,'No imputable'))),/razón documentada/)
})
test('cierres históricos: se detecta el criterio anterior',()=>{
 assert(a.criterioAnterior({total:T,cliente:T,otros:0,ufinet:0,noImputable:T,totalImputable:0}))
 assert(a.criterioAnterior({total:T,cliente:H,otros:H,ufinet:4*H,noImputable:2*H,totalImputable:4*H}))
 assert(!a.criterioAnterior({total:T,cliente:0,otros:0,ufinet:T,noImputable:0,totalImputable:T}))
 assert(!a.criterioAnterior(a.eventosTicket({...base,razonNoImputable:razon},mixta,{metodo:'cronologico'})));assert(!a.criterioAnterior(undefined))
})
console.log(n+' pruebas superadas')
