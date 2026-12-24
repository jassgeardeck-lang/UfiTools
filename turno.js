'use strict';
const Turno=(()=>{
 const defaults=[30,60,120],valid=v=>Array.isArray(v)&&v.length===3&&v.every((n,i)=>Number.isSafeInteger(n)&&n>(v[i-1]||0));
 const age=(date,now=Date.now())=>Math.max(0,Math.floor((now-Date.parse(date))/60000));
 const since=t=>t.followAt||t.updated||t.created;
 const level=(t,limits,now)=>limits.filter(n=>age(since(t),now)>=n).length;
 function log(old,t,now){
  const changed=!old||old.follow!==t.follow;
  const entries=[...(old?.log||[])];
  if(changed&&old?.follow)entries.push({at:since(old),text:old.follow});
  return {...t,log:entries,followAt:changed?now:since(old)};
 }
 function merge(data,current,priorities){
  if(data?.format!=='UfiTools/tickets/1'||!Array.isArray(data.rows))throw Error('Formato inválido');
  const ids=new Set(current.map(t=>t.id)), nums=new Set(current.map(t=>t.number.trim().toUpperCase()));
  const result=[];
  for(const t of data.rows){
   const date=d=>typeof d==='string'&&Number.isFinite(Date.parse(d));
   if(!t||!['number','id','reason'].every(k=>typeof t[k]==='string'&&t[k].trim())||
    !priorities.includes(t.priority)||!date(t.created)||!date(t.updated)||
    !['chat','web','email'].includes(t.origin)||['follow','chat','phone','ip','service','subject'].some(k=>t[k]!=null&&typeof t[k]!=='string')||
    (t.log!=null&&(!Array.isArray(t.log)||!t.log.every(e=>e&&date(e.at)&&typeof e.text==='string')))||
    (t.resolvedAt!=null&&!date(t.resolvedAt))||(t.followAt!=null&&!date(t.followAt)))throw Error('Registro inválido');
   const n=t.number.trim().toUpperCase();
   if(ids.has(t.id)||nums.has(n))continue;
   ids.add(t.id);nums.add(n);result.push(t);
  }
  return result;
 }

 // La entrega se prepara como texto etiquetado; no se intenta adivinar
 // prioridades ni convertir números relacionados en casos independientes.
 const handoffLabels={
  'ticket':'number','ticket principal':'number','numero de ticket':'number',
  'prioridad':'priority','id de servicio':'service','id':'service','ip':'ip',
  'canal':'origin','canal de origen':'origin','chat':'chat','nombre del chat':'chat',
  'contacto':'phone','numero de contacto':'phone','asunto':'subject','asunto del correo':'subject',
  'razon':'reason','seguimiento':'follow'
 };
 const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const ticketKey=s=>String(s??'').trim().toUpperCase();
 function parseHandoff(source,priorities){
  source=String(source??'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  if(!source)return [];
  if(source.length>500000)throw Error('El bloque supera 500.000 caracteres. Divídelo en partes.');
  source=source.replace(/^```(?:text|txt|plaintext)?[ \t]*\n/i,'').replace(/\n```[ \t]*$/,'');
  const blocks=[];let lines=[];
  function push(){if(lines.some(l=>l.trim()))blocks.push(lines);lines=[]}
  for(const line of source.split('\n')){
   if(/^\s*(?:-{3,}|\+{3,}|(?:--\s+){2,}--)\s*$/.test(line)){push();continue}
   if(!lines.some(l=>l.trim())&&!blocks.length&&/^\s*Pendientes\s*:/i.test(line))continue;
   lines.push(line)
  }push();
  if(blocks.length>200)throw Error('Importa un máximo de 200 tickets por bloque.');
  return blocks.map((block,index)=>{
   const raw={},errors=[],warnings=[];let field=null;
   for(const line of block){
    const match=/^([^:\n]{1,35}):[ \t]*(.*)$/.exec(line);
    const label=match&&!/^\s/.test(line)?fold(match[1]):'';
    const key=Object.hasOwn(handoffLabels,label)?handoffLabels[label]:null;
    if(key){
     if(Object.hasOwn(raw,key)){errors.push('Campo repetido: '+match[1]);field=null;continue}
     raw[key]=match[2];field=key;
    }else if(field==='reason'||field==='follow')raw[field]+='\n'+line;
    else if(line.trim())errors.push('Texto fuera de un campo de Razón o Seguimiento: '+line.trim().slice(0,100));
   }
   const clean=k=>String(raw[k]??'').trim();
   const optional=k=>/^(-|—|no aplica|n\/a|sin dato)$/i.test(clean(k))?'':clean(k);
   const origins={'chat':'chat','correo':'email','email':'email','ticket web':'web','web':'web'},originLabel=fold(clean('origin'));
   const item={number:ticketKey(clean('number')),priority:'',service:optional('service'),ip:optional('ip'),
    origin:Object.hasOwn(origins,originLabel)?origins[originLabel]:'',
    chat:optional('chat'),phone:optional('phone'),subject:optional('subject'),reason:clean('reason'),follow:optional('follow')};
   if(!/^TIK-\d+-[A-Z0-9]+$/.test(item.number))errors.push('Escribe un solo número de ticket principal (TIK-…-…). Incluye los relacionados en Seguimiento.');
   if(!item.reason||/^[-—]$/.test(item.reason))errors.push('Falta la razón.');
   if(!item.origin)errors.push('Indica Canal: Chat, Correo o Ticket web.');
   const priority=priorities.find(p=>fold(p)===fold(clean('priority')));
   if(priority)item.priority=priority;else if(clean('priority')&&!/^(sin definir|sin indicar|pendiente|-)$/i.test(clean('priority')))warnings.push('Prioridad no reconocida: '+clean('priority')+'. Elige una de UfiTools.');
   // Preservar referencias de canales secundarios en Seguimiento;
   // el formulario normal de UfiTools tiene un único canal principal.
   const refs=[];
   if(item.origin!=='chat'){if(item.chat)refs.push('Chat relacionado: '+item.chat);if(item.phone)refs.push('Contacto: '+item.phone);item.chat='';item.phone=''}
   if(item.origin!=='email'&&item.subject){refs.push('Correo relacionado: '+item.subject);item.subject=''}
   if(refs.length)item.follow=[item.follow,...refs].filter(Boolean).join('\n');
   return {item,errors:[...new Set(errors)],warnings,block:index+1};
  })
 }
 function inspectHandoff(rows,current){
  const known=new Set(current.map(t=>ticketKey(t.number))),seen=new Set();
  return rows.map(r=>{
   const key=ticketKey(r.item.number),duplicate=key&&(known.has(key)?'Ya registrado (pendiente o resuelto)':seen.has(key)?'Repetido en este bloque':'');
   if(!r.errors.length&&!duplicate)seen.add(key);
   return {...r,duplicate,selected:!r.errors.length&&!duplicate};
  })
 }
 return {defaults,valid,age,since,level,log,merge,parseHandoff,inspectHandoff};
})();
function withLog(old,t,now){return Turno.log(old,t,now)}
if(typeof module!=='undefined')module.exports=Turno;
else initTurno();
function initTurno(){
 const saved=get('alertMinutes',null),fields=['review','urgent','critical'];
 let limits=Turno.valid(saved)?saved:Turno.defaults,archive=false;
 const labels=['Reciente','Revisar','Urgente','Crítico'];
 const elapsed=d=>{const n=Turno.age(d);return n>=60?Math.floor(n/60)+' h '+n%60+' min':n+' min'};
 const status=t=>`<span class="age l${Turno.level(t,limits)}">${labels[Turno.level(t,limits)]} · ${elapsed(Turno.since(t))}</span>`;
 function line(t){return `<button class="line5" data-open="${esc(t.id)}"><span><strong>${esc(t.number)}</strong><small>${esc(t.service||t.priority)} · ${esc(t.reason)}</small></span>${status(t)}</button>`}
 function dashboard(){
  $('ecTime').textContent=new Date().toLocaleString('es-EC',{timeZone:'America/Guayaquil',dateStyle:'full',timeStyle:'short',hour12:false})+' · GMT-5';
  $('totals').innerHTML=['EN CURSO','Alta','Confirmación cliente',''].map((p,i)=>`<button data-filter="${p}"><span>${p||'Todos los pendientes'}</span><strong>${p?tickets.filter(t=>t.priority===p).length:tickets.length}</strong></button>`).join('');
  const list=ticketOrdered(),priority=list.filter(t=>['EN CURSO','Alta'].includes(t.priority));
  const late=list.filter(t=>Turno.level(t,limits)).sort((a,b)=>Date.parse(Turno.since(a))-Date.parse(Turno.since(b)));
  $('limitNote').textContent=`${late.length} casos con al menos ${limits[0]} min sin actualizar`;
  for(const [id,rows,msg] of [['focusList',priority,'Sin casos prioritarios'],['lateList',late,'Seguimientos al día']]){
   $(id).innerHTML=rows.slice(0,6).map(line).join('')||`<div class="empty">${msg}</div>`;
   if(rows.length>6)$(id).innerHTML+=`<button data-more="${id}">Ver los ${rows.length} casos</button>`;
   const more=$(id).querySelector('[data-more]');
   if(more)more.onclick=()=>$(id).innerHTML=rows.map(line).join('');
  }
 }
 function card(t,open){
  const id=esc(t.id),action=(key,name)=>`<button data-tk-action="${key}" data-tk-id="${id}">${name}</button>`;
  const details=`<button data-toggle-details="${id}" aria-expanded="${open}">${open?'Ocultar':'Detalle'}</button>`;
  return `<tr class="ticket-row" data-priority="${esc(t.priority)}" data-record="${id}">
    <td><span class="ticket-priority">${esc(t.priority)}</span></td>
    <td><strong>${esc(t.number)}</strong><small>${esc(t.service||t.ip||'—')}</small></td>
    <td class="ticket-reason"><div class="ticket-excerpt">${esc(t.reason)}</div></td><td class="ticket-follow"><div class="ticket-excerpt">${esc(t.follow||'—')}</div></td>
    <td>${archive?'Resuelto · '+esc(displayTime(t.resolvedAt)):`<span data-clock>${status(t)} · Abierto ${elapsed(t.created)}</span>`}</td>
    <td><div class="row-actions">${archive?`<button data-reopen="${id}">Reabrir</button>`:`${action('edit','Editar')}${action('closure','Cierre')}${action('sla','SLA')}`}${details}</div></td>
  </tr><tr class="ticket-detail-row" data-details="${id}" ${open?'':'hidden'}><td colspan="6"><div class="ticket-details">
  <p>ID · ${esc(t.service||'—')} &nbsp; IP · ${esc(t.ip||'—')}</p><p>${esc(ticketOrigin(t))}</p>
  <p><b>Razón</b> · ${esc(t.reason)}</p><p><b>Seguimiento</b> · ${esc(t.follow||'—')}</p>
  <small>Registro ${esc(displayTime(t.created))} · Edición ${esc(displayTime(t.updated))}</small>
  ${t.log?.length?`<details><summary>Seguimientos anteriores (${t.log.length})</summary>${[...t.log].reverse().map(x=>`<p>${esc(displayTime(x.at))} · ${esc(x.text)}</p>`).join('')}</details>`:''}
  <div class="actions">${archive?'':`<select data-rank="${id}" aria-label="Prioridad de ${esc(t.number)}">${ticketPriorities.map(p=>`<option ${p===t.priority?'selected':''}>${p}</option>`).join('')}</select>
  ${action('copy','Copiar')}<button data-resolve="${id}">Resolver y archivar</button>${action('delete','Eliminar')}`}</div></div></td></tr>`;
 }
 function toggleDetails(id,force){
  const row=[...$('ticketList').querySelectorAll('[data-details]')].find(el=>el.dataset.details===id);
  const b=[...$('ticketList').querySelectorAll('[data-toggle-details]')].find(el=>el.dataset.toggleDetails===id);
  if(!row||!b)return;const open=force??row.hidden;row.hidden=!open;b.setAttribute('aria-expanded',String(open));b.textContent=open?'Ocultar':'Detalle';
 }
 window.renderTickets=function(){
  const q=normalize($('ticketQuery').value.trim()),filter=$('ticketFilter').value,rows=archive?resolved:tickets;
  const list=ticketOrdered(rows).filter(t=>(!filter||filter===t.priority)&&normalize([t.number,t.reason,t.follow,t.service,t.ip,ticketOrigin(t),t.phone].join(' ')).includes(q));
  $('ticketNavCount').textContent=tickets.length;
  $('ticketTotal').textContent=list.length+' de '+rows.length+(archive?' resueltos':' pendientes');
  $('archiveToggle').textContent=archive?'Volver a pendientes':'Resueltos ('+resolved.length+')';
  $('ticketStats').innerHTML=ticketPriorities.map(p=>`<button data-filter="${p}" aria-pressed="${filter===p}">${p} · ${rows.filter(t=>t.priority===p).length}</button>`).join('');
  const opened=new Set([...$('ticketList').querySelectorAll('[data-details]:not([hidden])')].map(el=>el.dataset.details));
  $('ticketList').innerHTML=list.length?`<div class="ticket-table-wrap"><table class="ticket-table"><thead><tr><th>Prioridad</th><th>Ticket / ID</th><th>Razón</th><th>Seguimiento</th><th>Tiempo</th><th>Acciones</th></tr></thead><tbody>${list.map((t,i)=>{
   const title=archive?(i?'':'Resueltos · fuera de la entrega'):ticketHeading(list,i);
   return (title?'<tr class="ticket-group"><th colspan="6">'+esc(title)+'</th></tr>':'')+card(t,opened.has(t.id));
  }).join('')}</tbody></table></div>`:'<div class="empty">Sin registros para esta vista.</div>';
  updateHandoff();dashboard();
 };
 window.revealSaved=t=>{
  if(archive||($('ticketFilter').value&&$('ticketFilter').value!==t.priority)||$('ticketQuery').value){
   archive=false;$('ticketFilter').value=$('ticketQuery').value='';renderTickets();
  }
 };
 function inbox(p='',t=null){
  archive=false;$('ticketFilter').value=p;$('ticketQuery').value=t?.number||'';renderTickets();show('tickets');
  if(t){const el=[...$('ticketList').querySelectorAll('[data-record]')].find(e=>e.dataset.record===t.id);if(el){toggleDetails(t.id,true);el.scrollIntoView({block:'center'})}}
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.toggleDetails!==undefined)toggleDetails(d.toggleDetails);
  if(d.dismiss!==undefined)b.closest('dialog').close();
  if(d.go) d.go==='tickets'?inbox():show(d.go);
  if(d.open)inbox('',tickets.find(t=>t.id===d.open));
  if(d.filter!==undefined){
   if($('home').contains(b))inbox(d.filter);
   else{$('ticketFilter').value=$('ticketFilter').value===d.filter?'':d.filter;renderTickets()}
  }
  if(d.resolve||d.reopen){
   const closing=!!d.resolve,t=(closing?tickets:resolved).find(x=>x.id===(d.resolve||d.reopen));
   if(!t)return;
   if(editingTicket===t.id)return notify("Termina la edición antes de archivar.");
   if(!closing&&tickets.some(x=>normalize(x.number)===normalize(t.number)))return notify('Ya existe un pendiente con ese número');
   if(!confirm((closing?'¿Resolver y retirar de la entrega ':'¿Reabrir ')+t.number+'?'))return;
   const now=new Date().toISOString();
   const ok=closing?persistTickets(tickets.filter(x=>x!==t),[...resolved,{...t,resolvedAt:now}]):persistTickets([...tickets,{...t,resolvedAt:null,updated:now}],resolved.filter(x=>x!==t));
   if(ok&&editingTicket===t.id)ticketReset();
  }
 });
 $('ticketList').addEventListener('change',e=>{
  const t=tickets.find(x=>x.id===e.target.dataset.rank);if(!t)return;
  const priority=e.target.value;
  if(!persistTickets(tickets.map(x=>x===t?{...x,priority,followAt:Turno.since(x),updated:new Date().toISOString()}:x)))e.target.value=t.priority;
  else if(editingTicket===t.id)$('tkPriority').value=priority;
 });
 $('archiveToggle').onclick=()=>{archive=!archive;$('ticketQuery').value=$('ticketFilter').value='';renderTickets()};
 // Importación masiva local con vista previa y guardado atómico.
 const importTemplate=[
  'Ticket: TIK-00000000-ABCD','Prioridad: Sin definir','ID de servicio:','IP:',
  'Canal: Chat','Chat:','Contacto:','Asunto:','Razón: Motivo de la incidencia',
  'Seguimiento: Última gestión y próximos pasos.','01/01 Gestión anterior (si corresponde).','---',
  'Ticket: TIK-00000001-EFGH','Prioridad: Sin definir','ID de servicio:','IP:',
  'Canal: Correo','Asunto:','Razón: Motivo de la segunda incidencia','Seguimiento:'
 ].join('\n');
 let importRows=[];
 const importStatus=s=>$('importPendingsStatus').textContent=s;
 const optionsPriority=priority=>'<option value="">Elegir prioridad…</option>'+ticketPriorities.map(p=>'<option'+(p===priority?' selected':'')+'>'+esc(p)+'</option>').join('');
 function invalidateImport(){
  importRows=[];$('importPendingsReview').hidden=true;$('importPendingsPreview').replaceChildren();$('importPendingsSave').disabled=true;$('importPendingsSave').textContent='Importar tickets';
 }
 function clearImport(){invalidateImport();$('importPendingsInput').value='';$('importBulkPriority').value='';importStatus('')}
 function importSummary(){
  const selected=importRows.filter(r=>r.selected),missing=selected.filter(r=>!ticketPriorities.includes(r.item.priority)).length;
  const excluded=importRows.filter(r=>r.errors.length||r.duplicate).length;
  $('importPendingsSave').textContent=selected.length?'Importar '+selected.length+(selected.length===1?' ticket':' tickets'):'Importar tickets';
  $('importPendingsSave').disabled=!selected.length||!!missing;
  importStatus(importRows.length+' bloques · '+selected.length+' seleccionados · '+excluded+' excluidos'+(missing?' · '+missing+' sin prioridad':'')+'.'+(excluded?' Corrige los bloques inválidos o deja fuera los duplicados.':''));
 }
 function renderImportPreview(){
  $('importPendingsPreview').innerHTML=importRows.map((r,i)=>{
   const t=r.item,blocked=!!r.errors.length||!!r.duplicate,issues=[...r.errors,...(r.duplicate?[r.duplicate]:[]),...r.warnings];
   return `<article class="import-record${blocked?' blocked':''}">
    <div class="import-record-head"><label class="import-choice"><input type="checkbox" data-import-select="${i}" ${r.selected?'checked':''} ${blocked?'disabled':''}> <strong>${esc(t.number||'Bloque '+r.block)}</strong></label>
     <select data-import-priority="${i}" aria-label="Prioridad de ${esc(t.number||'bloque '+r.block)}" ${blocked?'disabled':''}>${optionsPriority(t.priority)}</select></div>
    <div class="import-meta">${esc([t.service,t.ip,t.origin?ticketOrigin(t):'Canal no indicado'].filter(Boolean).join(' · '))}</div>
    <p class="import-reason">${esc(t.reason||'Sin razón')}</p>
    ${t.follow?`<details><summary>Ver seguimiento completo</summary><div class="import-follow">${esc(t.follow)}</div></details>`:''}
    ${issues.length?`<ul class="import-issues">${issues.map(message=>'<li>'+esc(message)+'</li>').join('')}</ul>`:''}
   </article>`;
  }).join('');
  $('importPendingsReview').hidden=false;importSummary();
 }
 $('importPendingsTemplate').textContent=importTemplate;
 $('importPendingsOpen').onclick=()=>{if(!$('importPendingsDialog').open)$('importPendingsDialog').showModal();$('importPendingsInput').focus()};
 $('importPendingsClose').onclick=$('importPendingsCancel').onclick=()=>$('importPendingsDialog').close();
 $('importTemplateCopy').onclick=async()=>{try{await copy(importTemplate);importStatus('Formato copiado.')}catch{importStatus('Selecciona y copia el formato manualmente.')}};
 $('importPendingsClear').onclick=()=>{if(!$('importPendingsInput').value||confirm('¿Limpiar el bloque pegado?'))clearImport()};
 $('importPendingsInput').addEventListener('input',()=>{invalidateImport();importStatus('Pulsa Analizar pendientes para revisar el bloque.')});
 $('importPendingsAnalyze').onclick=()=>{
  invalidateImport();
  try{importRows=Turno.inspectHandoff(Turno.parseHandoff($('importPendingsInput').value,ticketPriorities),[...tickets,...resolved]);
   if(!importRows.length)return importStatus('Pega al menos un bloque de pendientes.');
   renderImportPreview();
  }catch(e){importStatus(e.message||'No se pudo analizar el texto.')}
 };
 $('importPendingsPreview').addEventListener('change',e=>{
  const d=e.target.dataset;
  if(d.importSelect!==undefined){const r=importRows[+d.importSelect];if(r&&!r.errors.length&&!r.duplicate)r.selected=e.target.checked}
  if(d.importPriority!==undefined){const r=importRows[+d.importPriority];if(r&&!r.errors.length&&!r.duplicate)r.item.priority=ticketPriorities.includes(e.target.value)?e.target.value:''}
  importSummary()
 });
 $('importBulkApply').onclick=()=>{
  const p=$('importBulkPriority').value;if(!ticketPriorities.includes(p))return importStatus('Elige una prioridad para aplicar.');
  for(const r of importRows)if(r.selected&&!r.item.priority)r.item.priority=p;
  renderImportPreview()
 };
 $('importPendingsSave').onclick=()=>{
  const selected=importRows.filter(r=>r.selected&&!r.errors.length&&!r.duplicate);
  if(!selected.length||selected.some(r=>!ticketPriorities.includes(r.item.priority)))return importStatus('Selecciona tickets válidos y asigna una prioridad a cada uno.');
  const current=get('tickets',[]);if(!Array.isArray(current))return importStatus('El almacenamiento no es válido.');
  const checked=Turno.inspectHandoff(selected,current);if(checked.some(r=>r.duplicate))return importStatus('Se detectaron tickets nuevos duplicados. Vuelve a analizar o recarga la página.');
  const now=new Date().toISOString(),records=selected.map(({item},i)=>withLog(null,{...item,id:globalThis.crypto?.randomUUID?.()||String(Date.now())+'-import-'+i+'-'+Math.random(),created:now,updated:now},now));
  if(!persistTickets([...tickets,...records]))return importStatus('No se guardó ningún ticket. Revisa el almacenamiento o recarga la página.');
  clearImport();$('importPendingsDialog').close();archive=false;$('ticketQuery').value=$('ticketFilter').value='';renderTickets();notify(records.length+' pendientes importados')
 };

 $('settings').onclick=()=>{fields.forEach((id,i)=>$(id).value=limits[i]);$('limitError').textContent='';$('limits').showModal()};
 $('limitForm').onsubmit=e=>{
  e.preventDefault();const v=fields.map(id=>+$(id).value);
  if(!Turno.valid(v))return $('limitError').textContent='Usa tres minutos enteros en orden creciente.';
  if(!put('alertMinutes',v))return $('limitError').textContent='No se pudo guardar.';
  limits=v;$('limits').close();renderTickets();
 };

 $('backupTk').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:'UfiTools/tickets/1',rows:[...tickets,...resolved]})],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='UfiTools-tickets-'+localHandoffTime().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
 };
 $('restoreTk').onclick=()=>$('importTk').click();
 $('importTk').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;e.target.value='';
  try{
   const data=JSON.parse(await file.text()),rows=Turno.merge(data,[...tickets,...resolved],ticketPriorities);
   if(!rows.length)return notify('Sin tickets nuevos');
   if(confirm(`¿Agregar ${rows.length} tickets? Se omiten ${data.rows.length-rows.length} duplicados. Se conservan los actuales.`))
    if(persistTickets([...tickets,...rows.filter(x=>!x.resolvedAt)],[...resolved,...rows.filter(x=>x.resolvedAt)]))notify('Respaldo incorporado');
  }catch{notify('Respaldo inválido. Revisa el formato del archivo.')}
 };
 function search(){
  const q=$('term').value.trim();
  const results=[...document.querySelectorAll('.nav')].map(b=>[b.textContent.trim(),()=>b.click()]).filter(([name])=>matches(q,[name]));
  if(q){
   for(const t of ticketOrdered().filter(t=>matches(q,[t.number,t.service,t.ip,t.chat,t.reason])).slice(0,8))
    results.push([t.number+' · '+t.reason,()=>inbox('',t)]);
   for(const r of inv.filter(r=>matches(q,r)).slice(0,8))results.push([r.join(' · '),()=>{$('nodeFilter').value=$('regionFilter').value='';$('nodeQuery').value=r[1];renderNodes();show('nodes')}]);
  }
  $('hits').replaceChildren();
  for(const [title,action] of results){
   const b=document.createElement('button');b.textContent=title;b.onclick=()=>{$('finder').close();action()};$('hits').append(b);
  }
  if(!results.length)$('hits').textContent='Sin coincidencias';
 }
 function openFinder(){$('term').value='';search();$('finder').showModal();$('term').focus()};
 $('term').oninput=search;
 $('term').onkeydown=e=>{if(e.key==='Enter')$('hits').querySelector('button')?.click()};
 function shortcut(e){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){e.preventDefault();openFinder()}}
 document.addEventListener('keydown',shortcut);
 for(const frame of document.querySelectorAll('iframe')){
  const hook=()=>{try{frame.contentDocument?.addEventListener('keydown',shortcut)}catch{}};
  frame.addEventListener('load',hook);hook();
 }
 const shell=document.querySelector('.shell');
 function fold(on){shell.classList.toggle('folded',on);$('fold').setAttribute('aria-expanded',String(!on))}
 fold(get('collapsed',false));$('fold').onclick=()=>{fold(!shell.classList.contains('folded'));put('collapsed',shell.classList.contains('folded'))};
 setInterval(()=>{
  if(!$('home').hidden&&!$('home').contains(document.activeElement))dashboard();
  if(!$('tickets').hidden&&!archive)for(const el of $('ticketList').querySelectorAll('[data-record]')){
   const t=tickets.find(x=>x.id===el.dataset.record);if(t)el.querySelector('[data-clock]').innerHTML=status(t)+' · Abierto '+elapsed(t.created);
  }
 },30000);
 renderTickets();show('home');
}
