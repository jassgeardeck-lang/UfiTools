'use strict';
const CLI=(()=>{
 const extra=[
  ['4','Interfaces','show interface port-list {port} statistics','Errores, tráfico y descartes.','Comprobado CLI'],
  ['4','Interfaces','show running-config interface port-list {port}','Configuración del puerto.','Comprobado CLI'],
  ['4','Óptica','show transceiver information port-list {port}','Identificación del SFP.','Comprobado CLI'],
  ['rax','VLAN / L2','show mac-address-table l2-address nni {nni}','MAC del enlace de red.','Comprobado CLI'],
  ['rax','VLAN / L2','show mac-address-table l2-address uni {uni}','MAC del lado cliente.','Comprobado CLI'],
  ['rax','VLAN / L2','show mac-address-table l2-address','MAC de todos los puertos.','Comprobado CLI'],
  ['rax','Hardware','show version','Versión y tiempo activo.','Complementario'],
  ['mt','Interfaces','/interface print','Descripción y estado de las interfaces.','Comprobado CLI'],
  ['mt','Interfaces','/interface print stats where name="{iface}"','Contadores de la interfaz.','Complementario'],
  ['mt','Óptica','/interface ethernet monitor {iface} once','Estado Ethernet y diagnóstico SFP si está disponible.','Complementario'],
  ['mt','Hardware','/system resource print','Versión y tiempo activo.','Complementario'],
  ['mt','Eventos','/log print where message~"reboot|shutdown|power"','Eventos de reinicio y alimentación.','Complementario'],
  ['mt','VLAN / L2','/interface bridge host print where on-interface="{iface}"','Aprendizaje en el bridge.','Complementario'],
  ['mt','BGP','/routing bgp session print detail','Sesiones en RouterOS 7.','Complementario']
 ];
 function template(c){
  return c.replace(/Te0\/0\/0\/8\.1026/g,'{subif}').replace(/optics 0\/0\/0\/(?:19|22)/g,'optics {iface_loc}')
   .replace(/TenGigabitEthernet1\/50/g,'{iface_long}')
   .replace(/GigabitEthernet 2\/0\/3|Ethernet1\/30|Eth1\/30|Te0\/0\/0\/22|Te0\/0\/2|Gi0\/0\/6|Te1\/50|10GE1\/0\/1/g,'{iface}')
   .replace(/port-list (?:44|8)\b/g,'port-list {port}').replace(/port44\b/g,'port{port}')
   .replace(/Bundle-Ether1\.524/g,'{bundle}.{vlan}').replace(/GRUPO:DOMINIO/g,'{domain}:{bridge}').replace(/0\/0\/CPU0/g,'{location}')
   .replace(/eth-trunk 6\b/g,'eth-trunk {trunk}').replace(/ipv4 141\b/g,'ipv4 {acl}')
   .replace(/\b(?:524|1026)\b/g,'{vlan}').replace(/\b119\b/g,'{profile}').replace(/ECEC00000000/g,'{service}').replace(/593000001/g,'{vc}')
   .replace(/192\.0\.2\.1/g,'{peer}').replace(/192\.0\.2\.2/g,'{source}').replace(/8\.8\.8\.8/g,'{dest}').replace(/\b(?:BDI1|BVI1)\b/g,'{logic}');
 }
 const key=k=>k==='count'?'pingcount':k.replace(/_(?:long|short|full|loc)$/,'');
 const ip=v=>/^\d{1,3}(\.\d{1,3}){3}$/.test(v)&&v.split('.').every(x=>+x<=255);
 function value(k,x,f){
  const id=key(k),v=(x[id]||'').trim();
  if(!v)return '';
  if(['dest','peer','source','client','mainpeer','backpeer','mainlocal','backlocal','lanlocal'].includes(id))return ip(v)?v:'';
  if(id==='public')return ip(v.split('/')[0])&&/^([\d.]+)(\/([0-9]|[12]\d|3[0-2]))?$/.test(v)?v:'';
  if(['pingcount','port','backport','lanport','vlan','sid','lag','vrf','vc','profile','uni','nni','acl','trunk'].includes(id))
   return /^\d+$/.test(v)&&Number.isSafeInteger(+v)&&+v>0&&+v<=({vlan:4094,pingcount:100,nni:2,uni:4}[id]||Number.MAX_SAFE_INTEGER)?v:'';
  if(!/^[A-Za-z0-9][A-Za-z0-9./_-]*$/.test(v))return '';
  if(id==='subif'&&!/^[a-z][\w/-]*\.\d+$/i.test(v))return '';
  if(id==='location'&&!/^\d+\/\d+\/CPU\d+$/i.test(v))return '';
  if(id.endsWith('if')||id==='iface'){
   if(f==='6'&&!/^\d+\/\d+\/(?:c\d+\/)?\d+$/i.test(v))return '';
   if(f==='3'&&(id==='iface'||/^(?:eth(?:ernet)?)?\d/i.test(v))){
    const n=v.match(/^(?:Eth(?:ernet)?)?(\d+\/\d+(?:\/\d+)?)$/i);
    return n?(k==='iface_short'?'Eth':'Ethernet')+n[1]:'';
   }
   if(k.endsWith('_loc'))return v.match(/^[A-Za-z-]*(\d+\/\d+\/\d+\/\d+)$/)?.[1]||'';
   if(k==='iface_long')return v.replace(/^Te(?=\d)/i,'TenGigabitEthernet').replace(/^Gi(?=\d)/i,'GigabitEthernet');
  }
  return v;
 }
 function expand(pattern,params,f){
  const missing=new Set(),fields=new Set();
  const c=pattern.replace(/\{([a-z_]+)\}/g,(_,k)=>{
   const id=key(k);fields.add(id);
   const v=value(k,params,f);if(v)return v;
   missing.add(id);return '<'+id.toUpperCase()+'>';
  });
  return {c,fields:[...fields],missing:[...missing]};
 }
 function catalog(data,f,wan){
  const family=['asr','cat'].includes(f)?'1':f;
  return [...data,...extra].filter(r=>(r[0]===family||f==='asr'&&r[0]==='asr')&&
   (r[1]==='Diagnóstico integral')===wan&&!(f==='asr'&&/\(Catalyst[;)]/.test(r[3]))&&
   !(f==='cat'&&/ASR920|ASR 920/.test(r[3])&&r[2]!=='show platform'))
   .map(r=>({...r,pattern:template(r[2]),id:f+'|'+r[2]}));
 }
 const packs={
 'Caída de servicio':r=>/Interfaces|Óptica|Potencias|Eventos|Logs|Vecinos|Hardware|VLAN|Diagnóstico de interfaz/.test(r[1])&&!/platform|environment|lag |spanning-tree/i.test(r[2]),
 'Intermitencia':r=>/Interfaces|Óptica|Potencias|Eventos|Logs|Hardware/.test(r[1]),
 'Lentitud y pérdida':r=>/Interfaces|QoS|Pruebas/.test(r[1]),
 'Potencia óptica':r=>/Óptica|Potencias/.test(r[1]),
 'MAC y VLAN':r=>/VLAN/.test(r[1]),
 'Reinicios':r=>/Hardware|Eventos|Logs/.test(r[1])&&!/[{]|Te\d|port44|10GE|524|TenGigabit/.test(r[2]),
 'BGP':r=>r[1]==='BGP',
 'Catálogo completo':()=>true
 };
 const links={'Circuito completo':()=>true,'MAIN':r=>/\{main|^.*\{port\}/.test(r.pattern),'BACKUP':r=>/\{back/.test(r.pattern),'LAN':r=>/\{(?:lan|client)/.test(r.pattern),'Rutas y pruebas':r=>!/\{(?:main|back|lan|port|client)/.test(r.pattern)};
 return {packs,links,catalog,expand,extra};
})();
if(typeof module!=='undefined')module.exports=CLI;
else startCLI();

function startCLI(){
 const boxes=[...document.querySelectorAll('[data-field]')],tabs=[...document.querySelectorAll('[data-view]')];
 const field=id=>document.querySelector('[data-field="'+id+'"] label');
 const storage='ufitools.cli.preferences.v1';
 let prefs={};
 try{prefs=JSON.parse(localStorage.getItem(storage)||'{}')||{}}catch{}
 let recent=false;
 function remember(entries){
  const list=[...new Set([...entries.map(r=>r.id),...(prefs.recent||[])])].slice(0,20);
  prefs.recent=list;
  try{localStorage.setItem(storage,JSON.stringify(prefs))}catch{$('status').textContent='Historial solo en esta sesión.'}
 }
 let view='gen',pack='',favorite=false,family='',lastView='gen';
 const el=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n};
 const btn=(label,action)=>{const n=el('button',label);n.onclick=action;return n};
 function save(id,patch){
  prefs[id]={...prefs[id],...patch};
  try{localStorage.setItem(storage,JSON.stringify(prefs))}catch{$('status').textContent='Preferencias disponibles solo en esta sesión.'}
  render();
 }
 function resetFilters(){
  favorite=recent=false;$('base').checked=$('tested').checked=false;
  $('search').value='';$('category').value='';pack='';
 }
 function change(f,info=''){
  if(family!==f){
   for(const b of boxes)$(b.dataset.field).value=b.dataset.field==='pingcount'?'20':'';
   family=f;
  }
  $('platform').value=f;$('status').textContent=info;resetFilters();
  $('iface').placeholder=({mt:'sfp1','3':'Ethernet1/21 o Eth1/21','6':'1/1/c29/1','5':'GE0/0/3','2':'Te0/0/0/22',asr:'Te0/0/2',cat:'Te1/50'})[f]||'Gi0/0/1';
  field('port').textContent=view==='wan'?'Puerto MAIN':'Puerto';
  $('bundle').placeholder='Bundle-Ether1';$('location').placeholder='0/0/CPU0';
  render();
 }
 function detect(){
  const text=$('version').value;
  const [f,model]=identify(text);
  const host=text.match(/Device name:\s*([\w.-]+)/i)?.[1]||text.match(/^([\w.-]+)#/m)?.[1];
  const uptime=text.match(/(?:system |kernel )?uptime\s*(?:is|:)\s*([^\n]+)/i)?.[1];
  const reset=text.match(/^\s*Reason:\s*(.+)/mi)?.[1];
  change(f,[model,host,uptime&&'Uptime '+uptime,reset,f?'':'Selecciona la plataforma manualmente.'].filter(Boolean).join(' · '));
  if(f){$('detectBox').hidden=true;$('expand').setAttribute('aria-expanded','false')}
 }
 function render(){
  const f=$('platform').value,wan=view==='wan',pool=CLI.catalog(DATA,f,wan);
  const choices=wan?CLI.links:CLI.packs;
  const groups=Object.keys(choices).filter(name=>pool.some(choices[name]));
  const category=$('category').value;
  if(!groups.includes(pack))pack=groups[0]||'';
  $('flowTitle').textContent=wan?'Tramo del circuito':'Diagnóstico';
  $('classification').hidden=wan||!f;
  const cats=[...new Set(pool.map(r=>r[1]))].sort();
  $('category').replaceChildren(new Option('Elegir categoría…',''),...cats.map(c=>new Option(c,c)));
  $('category').value=cats.includes(category)?category:'';
  $('packs').replaceChildren(...groups.map(name=>{
   const b=btn(name,()=>{resetFilters();pack=name;render()});
   b.setAttribute('aria-pressed',String(!favorite&&!recent&&!$('category').value&&name===pack));return b;
  }));
  $('recent').setAttribute('aria-pressed',String(recent));
  $('favs').setAttribute('aria-pressed',String(favorite));
  $('wanNotice').hidden=!wan||!pool.length;
  $('wanNotice').textContent=f==='4'?'Capa 2 y QoS. Revisa BGP en el router de capa 3.':'Un ping con origen no garantiza la salida por esa interfaz. Verifica las rutas y la VRF.';
  const params=Object.fromEntries(boxes.map(b=>[b.dataset.field,$(b.dataset.field).value]));
  const rows=[],visible=new Set(),q=norm($('search').value.trim());
  for(const r of pool){
   const pref=prefs[r.id]||{};
   if(recent?!(prefs.recent||[]).includes(r.id):favorite?!pref.star:$('category').value?r[1]!==$('category').value:!choices[pack](r))continue;
   if($('base').checked&&r[4]==='Complementario')continue;
   const tested=pref.mark==='ok'||(pref.mark!=='error'&&r[4]==='Comprobado CLI');
   if($('tested').checked&&!tested)continue;
   const x=CLI.expand(r.pattern,params,f);
   if(!norm([r[1],r[3],r.pattern,x.c].join(' ')).includes(q))continue;
   x.fields.forEach(k=>visible.add(k));
   rows.push({...r,...x,pref,tested});
  }
  for(const b of boxes)b.hidden=!visible.has(b.dataset.field);
  $('paramBox').hidden=!visible.size;
  const unique=new Map();
  for(const r of rows)if(!unique.has(r.pattern)||r.tested)unique.set(r.pattern,r);
  current=[...unique.values()].sort((a,b)=>recent?prefs.recent.indexOf(a.id)-prefs.recent.indexOf(b.id):Number(b.tested)-Number(a.tested));
  const ready=[...new Map(current.filter(r=>!r.missing.length&&r.pref.mark!=='error'&&!r.c.includes('?')).map(r=>[r.c,r])).values()];
  $('count').textContent=`${ready.length} de ${current.length} listos para copiar`;
  $('copyAll').disabled=!ready.length;
  $('copyAll').onclick=()=>{remember(ready);return copy(ready.map(r=>r.c).join('\n'),$('copyAll'))};
  $('download').disabled=!current.length;
  $('warning').textContent=current.some(r=>r.missing.length)?'Completa los campos indicados. Se omiten comandos incompletos, de ayuda o con error.':current.length?'Revisa los complementarios antes de ejecutarlos.':'';
  const out=$('results');out.replaceChildren();
  if(!current.length){
   const msg=!f?'Selecciona una plataforma o pega la versión del equipo.':!pool.length?'Esta plataforma aún no tiene una secuencia de redundancia. Usa el generador para consultar su catálogo.':recent?'No hay plantillas recientes para esta vista.':favorite?'Sin favoritos para estos filtros. Marca una estrella en el catálogo.':'Sin coincidencias para estos filtros.';
   out.append(el('p',msg,'emptyCli'));return;
  }
  for(const r of current){
   const card=el('article','','entry'),top=el('div','','rowCli');
   const star=btn(r.pref.star?'★':'☆',()=>save(r.id,{star:!r.pref.star}));
   star.className='star';star.title=r.pref.star?'Quitar favorito':'Añadir favorito';star.setAttribute('aria-label',star.title+' · '+r.c);
   const cp=btn('Copiar',()=>{remember([r]);copy(r.c,cp)});cp.disabled=!!r.missing.length||r.pref.mark==='error';
   top.append(star,el('code',r.c),cp);
   const meta=el('div','','meta');
   const mark=document.createElement('select');mark.setAttribute('aria-label','Validación de '+r.c);
   mark.append(new Option('Mi validación',''),new Option('Probado por mí','ok'),new Option('Con error','error'));
   mark.value=r.pref.mark||'';mark.onchange=()=>save(r.id,{mark:mark.value});
   meta.append(el('span',r[4],r.tested?'verified':'source'),el('span',r[1]),mark);
   card.append(top,el('p',r[3]));
   if(r.missing.length)card.append(el('div','Revisar · '+r.missing.map(k=>field(k).textContent).join(', '),'missing'));
   if(r.pref.mark==='error')card.append(el('div','Marcado con error. Excluido de la copia.','missing'));
   card.append(meta);out.append(card);
  }
 }
 tabs.forEach(b=>b.onclick=()=>{
  view=b.dataset.view;tabs.forEach(t=>t.setAttribute('aria-pressed',String(b===t)));
  $('analysis').hidden=view!=='analysis';$('work').hidden=view==='analysis';
  if(view==='analysis')return;
  if(view!==lastView)resetFilters();
  lastView=view;field('port').textContent=view==='wan'?'Puerto MAIN':'Puerto';render();
 });
 $('expand').onclick=()=>{$('detectBox').hidden=!$('detectBox').hidden;$('expand').setAttribute('aria-expanded',String(!$('detectBox').hidden));if(!$('detectBox').hidden)$('version').focus()};
 $('detect').onclick=detect;
 $('example').onclick=()=>{$('version').value='Cisco IOS XE Software, Version 17.03.03\nASR920 Software';detect()};
 $('version').onpaste=()=>setTimeout(detect,0);
 $('platform').onchange=()=>change($('platform').value);
 $('clear').onclick=()=>{family='reset';$('version').value='';change('')};
 $('category').onchange=()=>{favorite=recent=false;$('search').value='';render()};
 $('recent').onclick=()=>{favorite=false;recent=!recent;$('search').value='';render()};
 $('favs').onclick=()=>{recent=false;favorite=!favorite;$('search').value='';render()};
 $('base').onchange=$('tested').onchange=$('search').oninput=render;
 boxes.forEach(b=>$(b.dataset.field).oninput=render);
 render();
}
