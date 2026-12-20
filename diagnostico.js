/* Interpreta texto local, sin ejecutar comandos ni persistir lecturas. */
(()=>{
 function parse(raw,identify){
  const s=raw.replace(/\r/g,''),lines=s.split('\n');
  const get=re=>s.match(re)?.[1]?.trim();
  const model=get(/\b(RAX\d+[\w/-]*)/i);
  const platform=model?'Raisecom '+model:/RouterOS|MikroTik/i.test(s)?'MikroTik RouterOS':identify?.(s)?.[1]||'No identificado';
  const host=get(/^(?:RP\/[^:\s]+:)?([\w.-]+)#/m)||get(/Device name:\s*([\w.-]+)/i);
  const ports=new Set(),facts=[],counters={};
  const canon=x=>x.toLowerCase().replace(/^p(?:ort)?(?=\d+$)/,'port').replace(/^ethernet/,'eth').replace(/^gigabitethernet/,'gi').replace(/^tengige/,'te');
  for(const line of lines){
   const m=line.match(/^\s*(?:interface\s*:?\s*|port:\s*)?((?:port|p|uni|nni|eth(?:ernet)?|gi(?:gabitethernet)?|te(?:ngige)?|ge|10ge|sfpplus|sfp)\d[\w./-]*)(?:\s|$)/i);
   if(m&& !/^\s*[\da-f]{4}\./i.test(line))ports.add(canon(m[1]));
   if(m&&/\b(?:up|down|notconnect|connected|administratively down)\b/i.test(line))facts.push(line.trim().slice(0,100));
  }
  const uptime=get(/(?:system |kernel )?uptime\s*(?:is|:)\s*([^\n]+)/i);
  if(uptime)facts.push('Tiempo activo · '+uptime.slice(0,85));
  if(/probably power outage|power failure|power loss/i.test(s))facts.push('Registro compatible con interrupción eléctrica. Confirmar en sitio.');
  else if(/rebooted without proper shutdown|Module PowerCycled/i.test(s))facts.push('Hay evidencia de reinicio. La causa eléctrica requiere confirmación.');
  for(const [name,re] of Object.entries({
   CRC:/\bCRC(?:AlignErrors)?(?:\(Pkts\))?\s*[:=]\s*([\d,]+)|([\d,]+)\s+CRC\b/ig,
   'DropEvents':/DropEvents(?:\(Pkts\))?\s*:\s*([\d,]+)/ig,
   'Descartes de salida':/OutputDiscard(?:\(Pkts\))?\s*:\s*([\d,]+)|([\d,]+)\s+total output drops|Total output drops:\s*([\d,]+)/ig,
   'Descartes de entrada':/([\d,]+)\s+total input drops/ig
  })){
   const matches=[...s.matchAll(re)];
   if(matches.length===1){
    const n=Number(matches[0].slice(1).find(Boolean).replaceAll(',',''));
    if(Number.isSafeInteger(n))counters[name]=n;
   }else if(matches.length>1)facts.push(name+' · múltiples muestras, separar lecturas.');
  }
  let current=null;
  for(const line of lines){
   const m=line.match(/^\s*(?:Optical\s+)?(Rx|Tx|Receive|Transmit)\s+Power\s*(?:\(\s*dBm\s*\)|dBm)?\s*:?\s*(-?\d+(?:\.\d+)?)(?:\s+dBm)?\s*(.*)$/i);
   if(m){
    const values=[...m[3].matchAll(/(-?\d+(?:\.\d+)?)\s*dBm/ig)].map(x=>+x[1]);
    current={label:/^r/i.test(m[1])?'RX':'TX',power:+m[2],flag:m[3].trim()};
    if(values.length===4&&values.every((x,i)=>!i||values[i-1]>=x))[current.ha,current.hw,current.lw,current.la]=values;
    facts.push(current);
   }else if(current){
    const a=line.match(/^\s*(High|Low)\s+(Alarm|Warn(?:ing)?) Threshold\s*:\s*(?:dBm\s+)?(-?\d+(?:\.\d+)?)/i);
    if(a)current[(a[1][0]+a[2][0]).toLowerCase()]=+a[3];
    else if(line.trim())current=null;
   }
  }
  const mac=new Set(lines.filter(l=>/\bdynamic\b/i.test(l)).flatMap(l=>l.match(/\b(?:[\da-f]{4}\.){2}[\da-f]{4}\b|\b(?:[\da-f]{2}:){5}[\da-f]{2}\b/ig)||[]));
  if(mac.size)facts.push('MAC dinámicas distintas observadas · '+mac.size);
  return {host,platform,ports:[...ports],facts:facts.map(x=>{
   if(typeof x==='string')return x;
   const {power:p,ha,la,hw,lw,flag}=x;
   const state=p>=ha||p<=la||/^(?:\+\+|--)$/.test(flag)?'alarma':p>=hw||p<=lw||/^[+-]$/.test(flag)?'advertencia':flag==='*'||(lw<=p&&p<=hw)?'normal':'sin umbrales suficientes';
   return x.label+' '+p+' dBm · '+state+(lw!=null&&hw!=null?' (avisos '+lw+' a '+hw+' dBm)':'');
  }),counters};
 }
 function report(first,second,mode,identify){
  if(!first.trim())return 'Pega una lectura inicial.';
  const a=parse(first,identify),b=second.trim()?parse(second,identify):null,t=b||a;
  const out=[t.platform==='No identificado'?a.platform:t.platform,t.host||a.host,...t.ports].filter(Boolean);
  const lines=[out.join(' · '),...t.facts];
  const same=b&&a.host&&a.host===b.host&&a.ports.length===1&&b.ports.length===1&&a.ports[0]===b.ports[0];
  if(b&&!same)lines.push('Sin comparación. Incluye el mismo nombre de equipo y un único puerto identificable en ambas lecturas.');
  for(const [k,n] of Object.entries(t.counters)){
   const prev=a.counters[k];
   lines.push(k+' · '+n+(same&&prev!=null?(n>=prev?' (incremento +'+(n-prev)+')':' (contador menor, revisar reinicio o limpieza)'):''));
  }
  if(Object.values(t.counters).some(n=>n>0))lines.push('Los acumulados por sí solos no confirman pérdida actual.');
  if(!t.facts.length&&!Object.keys(t.counters).length)lines.push('Sin métricas reconocidas. Revisar la salida original.');
  const body=lines.join('\n');
  return mode==='Correo'?'Estimados,\n\nCompartimos la revisión técnica del enlace.\n\n'+body+'\n\nAgradecemos confirmar el estado desde su extremo.\nSaludos,\nNOC':mode==='WhatsApp'?'*Validación NOC*\n'+body:body;
 }
 if(typeof module!=='undefined'){module.exports={parse,report};return}
 const el=id=>document.getElementById(id);
 const clear=()=>{el('analysisText').textContent='';el('copyCheck').disabled=true};
 const run=()=>{
  el('analysisText').textContent=report(el('sampleA').value,el('sampleB').value,el('reportMode').value,identify);
  el('copyCheck').disabled=!el('sampleA').value.trim();
 };
 el('runCheck').onclick=run;el('reportMode').onchange=run;
 el('sampleA').oninput=el('sampleB').oninput=clear;
 el('clearCheck').onclick=()=>{el('sampleA').value=el('sampleB').value='';clear()};
 el('copyCheck').onclick=()=>copy(el('analysisText').textContent,el('copyCheck'));
})();
