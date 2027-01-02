// Sesión de UfiTools. La URL y la clave publicable no dan acceso por sí solas:
// quién puede ver o cambiar algo lo decide la base en cada llamada (supabase/usuarios.sql).
;(()=>{
const BASE='https://dpgnkjkytyvxptckgwqz.supabase.co',CLAVE='sb_publishable_CY2rFtHTjMewgprxxXjIBQ_ICuj_EaJ'
const K='noc.ufinet.v4.sesion',ENLACE='noc.ufinet.v4.otnKey',DOMINIO='usuarios.ufitools.invalid',INTERNOS='noc.ufinet.v4.internos'
const avisar=[],avisarInternos=[]
const leer=()=>{try{const s=JSON.parse(localStorage.getItem(K));return s?.refresh_token&&s.perfil?s:null}catch{return null}}
const cambio=()=>{for(const f of avisar)f(leer())}
function guardar(s){localStorage.setItem(K,JSON.stringify(s));cambio()}
class Fallo extends Error{constructor(m,datos){super(m);Object.assign(this,datos)}}

async function pedir(ruta,{metodo='POST',token,datos}={}){
 let r;try{r=await fetch(BASE+ruta,{method:metodo,cache:'no-store',headers:{'Content-Type':'application/json',apikey:CLAVE,...(token?{Authorization:'Bearer '+token}:{})},body:datos===undefined?undefined:JSON.stringify(datos)})}
 catch{throw new Fallo('Sin conexión con el servidor.',{net:true})}
 const v=await r.json().catch(()=>null)
 if(!r.ok)throw new Fallo(v?.message||v?.msg||v?.error_description||'El servidor no respondió.',{estado:r.status,codigo:v?.error_code||v?.code||'',net:r.status>=500||r.status===429})
 return v
}
const compacta=v=>({access_token:v.access_token,refresh_token:v.refresh_token,vence:Date.now()+(v.expires_in||3600)*1000})

// Un solo refresco a la vez entre pestañas e iframes: el token de refresco cambia en cada uso.
const turno=f=>navigator.locks?navigator.locks.request('ufitools-sesion',f):f()
async function token(forzar){
 const usado=leer();if(!usado)throw new Fallo('Inicia sesión.',{denied:true})
 if(!forzar&&usado.vence-Date.now()>60000)return usado.access_token
 return turno(async()=>{
  const s=leer();if(!s)throw new Fallo('Inicia sesión.',{denied:true})
  if(s.access_token!==usado.access_token)return s.access_token
  let v;try{v=await pedir('/auth/v1/token?grant_type=refresh_token',{datos:{refresh_token:s.refresh_token}})}
  catch(e){if(e.net)throw e;await cerrar();throw new Fallo('Tu sesión terminó. Vuelve a iniciar sesión.',{denied:true})}
  guardar({...s,...compacta(v)});return v.access_token
 })
}
async function conSesion(ruta,datos){
 const una=async f=>pedir(ruta,{token:await token(f),datos})
 try{return await una(false)}catch(e){
  if(e.estado===401&&!e.denied)try{return await una(true)}catch(x){e=x}
  if(e.codigo==='28000'||e.codigo==='42501'&&/contraseña temporal|código del celular/.test(e.message)){await cerrar();e.denied=true}
  throw e
 }
}
const rpc=(nombre,datos={})=>conSesion('/rest/v1/rpc/'+nombre,datos)

// Ingreso por pasos. Nada se guarda en el navegador hasta terminar todos.
let paso=null
const correo=u=>{u=u.trim().toLowerCase();return u.includes('@')?u:u+'@'+DOMINIO}
async function entrar(usuario,clave){
 let v;try{v=await pedir('/auth/v1/token?grant_type=password',{datos:{email:correo(usuario),password:clave}})}
 catch(e){throw e.codigo==='invalid_credentials'||e.estado===400?new Fallo('Usuario o contraseña incorrectos.'):e.estado===429?new Fallo('Demasiados intentos. Espera unos minutos.'):e}
 paso={s:compacta(v)};return sigue()
}
async function sigue(){
 const t=paso.s.access_token,p=await pedir('/rest/v1/rpc/ufi_yo',{token:t,datos:{}}).catch(e=>{paso=null;throw e.codigo==='28000'?new Fallo('Tu usuario está desactivado o no tiene acceso.'):e})
 paso.perfil=p
 if(p.rol==='admin'&&!p.aal2){
  const u=await pedir('/auth/v1/user',{metodo:'GET',token:t}),f=(u.factors||[]).filter(x=>x.factor_type==='totp'),listo=f.find(x=>x.status==='verified')
  if(listo){paso.factor=listo.id;return{falta:'codigo'}}
  for(const x of f)await pedir('/auth/v1/factors/'+x.id,{metodo:'DELETE',token:t})
  const n=await pedir('/auth/v1/factors',{token:t,datos:{factor_type:'totp',friendly_name:'Celular',issuer:'UfiTools'}})
  paso.factor=n.id;const q=n.totp.qr_code
  return{falta:'activar',qr:q.startsWith('data:')?q:'data:image/svg+xml;utf-8,'+encodeURIComponent(q),secreto:n.totp.secret}
 }
 if(p.cambiar_clave)return{falta:'clave'}
 guardar({...paso.s,perfil:{usuario:p.usuario,nombre:p.nombre,rol:p.rol,puede_subir:p.puede_subir}})
 // La cuenta reemplaza al enlace del equipo en este navegador.
 try{localStorage.removeItem(ENLACE)}catch{}
 paso=null;cambio();traerInternos();return{}
}
async function codigo(c){
 const t=paso.s.access_token,d=await pedir('/auth/v1/factors/'+paso.factor+'/challenge',{token:t,datos:{}})
 let v;try{v=await pedir('/auth/v1/factors/'+paso.factor+'/verify',{token:t,datos:{challenge_id:d.id,code:c.replace(/\D/g,'')}})}
 catch(e){throw e.net?e:new Fallo('Código incorrecto o vencido. Escribe el que muestra ahora la aplicación.')}
 paso.s=compacta(v);return sigue()
}
async function nuevaClave(c){
 if(c.length<10)throw new Fallo('Usa al menos 10 caracteres.')
 const t=paso?paso.s.access_token:await token()
 try{await pedir('/auth/v1/user',{metodo:'PUT',token:t,datos:{password:c}})}
 catch(e){throw e.codigo==='same_password'?new Fallo('Escribe una contraseña distinta a la actual.'):e.codigo==='weak_password'?new Fallo('Esa contraseña es débil. Prueba una más larga.'):e.codigo==='reauthentication_needed'?new Fallo('Cierra sesión, vuelve a entrar y cámbiala enseguida.'):e}
 return paso?sigue():{}
}
// Borra la sesión y la copia de potencias del equipo guardada en este navegador.
async function cerrar(){
 await new Promise(ok=>{try{const q=indexedDB.open('potenciasOTN1',1);q.onupgradeneeded=()=>q.result.createObjectStore('history');q.onerror=q.onblocked=ok
  q.onsuccess=()=>{const t=q.result.transaction('history','readwrite');t.objectStore('history').delete('team');t.oncomplete=t.onabort=()=>{q.result.close();ok()}}}catch{ok()}})
 // Después de borrar la copia: quitar la sesión recarga los paneles abiertos en otras ventanas.
 try{localStorage.removeItem(K);localStorage.removeItem(ENLACE);localStorage.removeItem(INTERNOS)}catch{}
 cambio()
}
// Trae el nombre y los permisos actuales al abrir la página.
async function actualizar(){
 if(!leer())return
 try{const p=await rpc('ufi_yo'),s=leer(),n={usuario:p.usuario,nombre:p.nombre,rol:p.rol,puede_subir:p.puede_subir}
  if(s&&JSON.stringify(n)!==JSON.stringify(s.perfil))guardar({...s,perfil:n})}catch{}
}
// Supervisores, zonas y brigadas: copia local para abrir rápido, se renueva al entrar y se borra al salir.
const internos=()=>{if(!leer())return null;try{return JSON.parse(localStorage.getItem(INTERNOS))}catch{return null}}
async function traerInternos(){
 if(!leer())return
 try{const v=JSON.stringify(await rpc('ufi_internos'));if(leer()&&v!==localStorage.getItem(INTERNOS)){localStorage.setItem(INTERNOS,v);for(const f of avisarInternos)f()}}catch{}
}
async function salir(){const s=leer();await cerrar();if(s)await pedir('/auth/v1/logout?scope=local',{token:s.access_token}).catch(()=>{})}
globalThis.addEventListener?.('storage',e=>{if(e.key===K||e.key===null)cambio();if(e.key===INTERNOS)for(const f of avisarInternos)f()})
globalThis.Acceso={sesion:leer,rpc,entrar,codigo,nuevaClave,salir,actualizar,cancelar(){paso=null},servidor:datos=>conSesion('/functions/v1/usuarios',datos),alCambiar:f=>avisar.push(f),internos,traerInternos,alCambiarInternos:f=>avisarInternos.push(f)}
})()
