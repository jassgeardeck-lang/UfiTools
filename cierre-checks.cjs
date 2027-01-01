// Regla de la Calculadora Ticketing V4: no imputable = Cliente + Otros; total imputable = Ufinet.
const a=require('./Calculadora_Ticketing_V2.js'),assert=require('node:assert/strict')
const base={tt:'TEST',inicio:'2026-12-20T04:00',fin:'2026-12-20T10:00',computaSLA:true,causa:'Test',solucion:'Test',brigada:'Ninguna',ambito:'Metropolitano'}
const razon='Inundación con comunicado oficial 123',T=21600,H=3600
const ev=(h1,h2,responsable,estado='Suspendido',extra={})=>({inicio:`2026-12-20T${h1}`,fin:`2026-12-20T${h2}`,estado,responsable,motivo:'Motivo',...extra})
function cuadra(r){
 assert.equal(r.cliente+r.otros+r.ufinet,r.total)
 assert.equal(r.noImputable,r.cliente+r.otros);assert.equal(r.totalImputable,r.ufinet)
 assert.equal(r.filas.reduce((n,f)=>n+f.segundos,0),r.total)
 for(let i=0;i<r.filas.length;i++){assert(r.filas[i].segundos>0);assert.equal(r.filas[i].inicio,i?r.filas[i-1].fin:r.inicio)}
 assert.equal(r.filas.at(-1).fin,r.fin)
}
const fila=(o,k)=>o.resumen.concat(o.final).filter(x=>x[0]===k).map(x=>x[1])
let n=0;const test=(name,fn)=>{fn();n++;console.log('OK ·',name)}
const conRazon={...base,razonNoImputable:razon}
// Resultados obtenidos recalculando la Calculadora Ticketing V4 (Excel).
const excel=[{"n": "Todo Cliente 17h53", "total": 64380, "cliente": 64380, "otros": 0, "noimp": 64380, "ufinet": 0, "totimp": 0, "tt": {"inicio": "2026-12-20T11:35", "fin": "2026-12-21T05:28"}, "ev": [{"estado": "Pendiente cliente", "responsable": "Cliente", "motivo": "Sin intervención de Ufinet", "inicio": "2026-12-20T11:35", "fin": "2026-12-21T05:28"}]},
 {"n": "Todo Ufinet 6h41", "total": 24060, "cliente": 0, "otros": 0, "noimp": 0, "ufinet": 24060, "totimp": 24060, "tt": {"inicio": "2026-12-20T04:35", "fin": "2026-12-20T11:16"}, "ev": [{"estado": "En progreso", "responsable": "Ufinet", "motivo": "Solucionado por Ufinet", "inicio": "2026-12-20T04:35", "fin": "2026-12-20T11:16"}]},
 {"n": "Todo Otros 6h", "total": 21600, "cliente": 0, "otros": 21600, "noimp": 21600, "ufinet": 0, "totimp": 0, "tt": {"inicio": "2026-12-20T04:00", "fin": "2026-12-20T10:00"}, "ev": [{"estado": "Suspendido", "responsable": "Otros", "motivo": "Mal clima", "inicio": "2026-12-20T04:00", "fin": "2026-12-20T10:00"}]},
 {"n": "Mixto <24h", "total": 21600, "cliente": 7200, "otros": 1800, "noimp": 9000, "ufinet": 12600, "totimp": 12600, "tt": {"inicio": "2026-12-20T04:00", "fin": "2026-12-20T10:00"}, "ev": [{"estado": "En diagnóstico", "responsable": "Ufinet", "motivo": "d", "inicio": "2026-12-20T04:00", "fin": "2026-12-20T05:00"}, {"estado": "Pendiente cliente", "responsable": "Cliente", "motivo": "Acceso", "inicio": "2026-12-20T05:00", "fin": "2026-12-20T07:00"}, {"estado": "Suspendido", "responsable": "Otros", "motivo": "Mal clima", "inicio": "2026-12-20T07:00", "fin": "2026-12-20T07:30"}, {"estado": "En progreso", "responsable": "Ufinet", "motivo": "r", "inicio": "2026-12-20T07:30", "fin": "2026-12-20T10:00"}]},
 {"n": "Mixto 28h", "total": 100800, "cliente": 21600, "otros": 36000, "noimp": 57600, "ufinet": 43200, "totimp": 43200, "tt": {"inicio": "2026-12-20T10:00", "fin": "2026-12-21T14:00"}, "ev": [{"estado": "En progreso", "responsable": "Ufinet", "motivo": "d", "inicio": "2026-12-20T10:00", "fin": "2026-12-20T16:00"}, {"estado": "Suspendido", "responsable": "Otros", "motivo": "Mal clima", "inicio": "2026-12-20T16:00", "fin": "2026-12-21T02:00"}, {"estado": "Pendiente cliente", "responsable": "Cliente", "motivo": "Acceso", "inicio": "2026-12-21T02:00", "fin": "2026-12-21T08:00"}, {"estado": "En progreso", "responsable": "Ufinet", "motivo": "r", "inicio": "2026-12-21T08:00", "fin": "2026-12-21T14:00"}]}]
for(const c of excel)test('igual que el Excel · '+c.n,()=>{
 const r=a.salidaCierre({...conRazon,...c.tt},c.ev,{metodo:'cronologico'}).registro.resultado;cuadra(r)
 assert.deepEqual([r.total,r.cliente,r.otros,r.noImputable,r.ufinet,r.totalImputable],[c.total,c.cliente,c.otros,c.noimp,c.ufinet,c.totimp])
})
test('1 todo Cliente: todo no imputable, TM1 como en el Excel',()=>{
 const o=a.salidaCierre(conRazon,[],{asignacionTotal:'Cliente'}),r=o.registro.resultado;cuadra(r)
 assert.deepEqual([r.cliente,r.noImputable,r.totalImputable],[T,T,0]);assert.deepEqual(o.tms,[['TM1','04:00 - 10:00','Cliente / Sin intervención de Ufinet']])
 assert.deepEqual(fila(o,'Razón de tiempo no imputable'),[razon])
})
test('2 todo Ufinet: todo imputable, sin TM',()=>{
 const o=a.salidaCierre(base,[],{asignacionTotal:'Ufinet'}),r=o.registro.resultado;cuadra(r)
 assert.deepEqual([r.ufinet,r.noImputable,r.totalImputable],[T,0,T]);assert.equal(o.tms.length,0);assert.deepEqual(fila(o,'Razón de tiempo no imputable'),['No aplica'])
})
test('3 todo Otros',()=>{const r=a.salidaCierre(conRazon,[ev('04:00','10:00','Otros')]).registro.resultado;cuadra(r);assert.deepEqual([r.otros,r.noImputable,r.totalImputable],[T,T,0])})
test('4 y 5 la razón es obligatoria si hay tiempo no imputable',()=>{
 for(const razonNoImputable of [undefined,'','   ','No aplica','N/A','s/n','-','Ninguna']){
  const t={...base,razonNoImputable}
  assert.throws(()=>a.salidaCierre(t,[],{asignacionTotal:'Cliente'}),/razón documentada/)
  assert.throws(()=>a.salidaCierre(t,[ev('05:00','06:00','Otros')],{confirmarResidual:true}),/razón documentada/)
 }
 assert.throws(()=>a.salidaCierre(conRazon,[ev('05:00','06:00','Otros','Escalado al proveedor')],{confirmarResidual:true}),/Justifique/)
 assert.throws(()=>a.salidaCierre(conRazon,[ev('05:00','06:00','Cliente','Pendiente cliente',{motivo:''})],{confirmarResidual:true}),/motivo/)
 assert.throws(()=>a.salidaCierre(conRazon,[ev('05:00','06:00','No imputable')],{confirmarResidual:true}),/responsable/)
})
test('6 distribución mixta, en cualquier orden',()=>{
 const l=[ev('04:00','05:00','Cliente','Pendiente cliente'),ev('05:00','07:00','Ufinet','En progreso'),ev('07:00','07:30','Otros'),ev('07:30','10:00','Ufinet','En diagnóstico')]
 for(const x of [l,[...l].reverse()]){const o=a.salidaCierre(conRazon,x,{metodo:'cronologico'}),r=o.registro.resultado;cuadra(r);assert.deepEqual([r.cliente,r.otros,r.noImputable,r.totalImputable],[H,H/2,1.5*H,4.5*H]);assert.deepEqual(o.tms.map(x=>x[0]),['TM1','TM2'])}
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
test('8b el Excel acepta 40 minutos o 24 horas sin asignar; aquí se bloquea',()=>{
 for(const [fin,hasta] of [['2026-12-20T10:50','2026-12-20T10:10'],['2026-12-21T16:00','2026-12-20T16:00']])for(const metodo of ['cronologico','eventos'])
  assert.throws(()=>a.salidaCierre({...base,fin},[{inicio:base.inicio,fin:hasta,estado:'En progreso',responsable:'Ufinet',motivo:'d'}],{metodo}),/Falta el tramo final|Confirme/)
})
test('9 reparto: 500 distribuciones aleatorias',()=>{
 let seed=7;const rnd=k=>(seed=seed*48271%2147483647)%k,quien=['Cliente','Ufinet','Otros'],ini=a.instante(base.inicio)
 for(let i=0;i<500;i++){
  const cortes=[...new Set([0,T,...Array.from({length:rnd(7)},()=>1+rnd(T-1))])].sort((x,y)=>x-y),e={Cliente:0,Ufinet:0,Otros:0}
  const lista=cortes.slice(1).map((c,j)=>{const responsable=quien[rnd(3)];e[responsable]+=c-cortes[j];return {inicio:a.civil(ini+cortes[j]),fin:a.civil(ini+c),estado:'Suspendido',responsable,motivo:'Motivo'}})
  const r=a.salidaCierre(conRazon,lista,{metodo:'cronologico'}).registro.resultado;cuadra(r);assert.deepEqual([r.cliente,r.ufinet,r.otros],quien.map(q=>e[q]))
 }
})
test('formato de exportación: nueve filas de resumen, sin duplicados',()=>{
 const o=a.salidaCierre(conRazon,[],{asignacionTotal:'Cliente'})
 assert.deepEqual(o.resumen.map(x=>x[0]),['Ticket','Hora inicio de la incidencia','Hora fin de la incidencia','Tiempo total de la falla','Tiempo imputable a Cliente','Tiempo imputable a Otros','Tiempo no imputable','Tiempo imputable a Ufinet','Tiempo total imputable'])
 for(const f of [o.texto,o.tsv,o.tablaHTML])assert.equal(f.split('Tiempo total imputable').length,2)
})
test('motor por tramos usa la misma regla',()=>{
 for(const [q,k] of [['Cliente','cliente'],['Ufinet','ufinet'],['Otros','otros']]){
  const r=a.calcula(conRazon,a.imputarTodo(conRazon,q));assert(r.coincide);assert.equal(r[k],T);assert.equal(r.totalImputable,q==='Ufinet'?T:0);assert.equal(r.noImputable,q==='Ufinet'?0:T)
  assert(a.cierre(conRazon,r).texto.includes('Razón de Tiempo no imputable: '+(q==='Ufinet'?'No aplica':razon)))
 }
 assert.throws(()=>a.cierre(base,a.calcula(base,a.imputarTodo(base,'Cliente'))),/razón documentada/)
})
test('detecta los cuadros de la regla provisional',()=>{
 assert(a.reglaDistinta({total:T,cliente:T,otros:0,ufinet:0,noImputable:0,totalImputable:T}))
 assert(a.reglaDistinta({total:T,cliente:0,otros:0,ufinet:0,noImputable:T,totalImputable:0}))
 assert(!a.reglaDistinta({total:T,cliente:H,otros:H,ufinet:4*H,noImputable:2*H,totalImputable:4*H}))
 assert(!a.reglaDistinta({total:T,cliente:0,otros:0,ufinet:T,noImputable:0,totalImputable:T}));assert(!a.reglaDistinta(undefined))
})
test('causas del Excel disponibles',()=>{for(const c of [['Aplicaciones externas','Facebook'],['Llamada no efectiva','Visita fallida'],['Red LAN / NNI (Cliente)','IP / Lista negra'],['Red LAN / NNI (Cliente)','Soporte red interna de cliente'],['Equipo CPE','Puerto LAN inhibido']])a.clasificar('CLIENTE',...c)})
test('proveedor de Red Externa al final de la causa',()=>{
 const red={...base,elemento:'Red Externa',primaria:'Servicio Capacidad',secundaria:'Corte de Fibra Óptica'},c=t=>a.salidaCierre(t,[],{asignacionTotal:'Ufinet'})
 const o=c({...red,proveedor:'  Kolvech '});for(const f of [o.texto,o.tsv,o.tablaHTML])assert(f.includes('Red Externa/Servicio Capacidad/Corte de Fibra Óptica/Kolvech'))
 assert(c(red).texto.includes('Corte de Fibra Óptica\n'))
 assert(!c({...red,elemento:'CLIENTE',primaria:'Energía',secundaria:'Falla de respaldo',proveedor:'Kolvech'}).texto.includes('Kolvech'))
})
console.log(n+' pruebas superadas')
