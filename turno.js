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
 return {defaults,valid,age,since,level,log,merge};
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
    <td class="ticket-reason">${esc(t.reason)}</td><td class="ticket-follow">${esc(t.follow||'—')}</td>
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
