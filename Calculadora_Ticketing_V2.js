/* Motor independiente de Ticketing NOC. Sin red ni persistencia automática. */
(function (root) {
"use strict";
const catalogos = {
  "ambitos": [
    "Metropolitano",
    "Larga distancia"
  ],
  "brigadas": [
    "Ninguna",
    "EC_CAstudillo",
    "EC_CAvila_BCAY",
    "EC_CAvila_MIL",
    "EC_CAvila_NJTO",
    "EC_Cuadrilla_GYE",
    "EC_Cuadrilla_JIPI",
    "EC_Cuadrilla_MNT",
    "EC_Cuadrilla_OTV",
    "EC_Cuadrilla_PTV",
    "EC_Cuadrilla_TUL",
    "EC_Cuadrilla_UIO",
    "EC_JSalvatierra",
    "EC_Kolvech",
    "EC_Megared",
    "EC_MGallegos",
    "EC_Movistar",
    "EC_Nettplus",
    "EC_Optifibra",
    "EC_Pazmino_AMB",
    "EC_Pazmino_BBH",
    "EC_Pazmino_BSAS",
    "EC_Pazmino_CANAR",
    "EC_Pazmino_CHONE",
    "EC_Pazmino_COCA",
    "EC_Pazmino_CUE",
    "EC_Pazmino_ESM",
    "EC_Pazmino_GLC",
    "EC_Pazmino_Jsach",
    "EC_Pazmino_LAGR",
    "EC_Pazmino_LOJ",
    "EC_Pazmino_MACAS",
    "EC_Pazmino_MCH",
    "EC_Pazmino_QNIND",
    "EC_Pazmino_QVD",
    "EC_Pazmino_RIOB",
    "EC_Pazmino_SMB",
    "EC_Pazmino_STD",
    "EC_Pazmino_VEN",
    "EC_Pazmino_YTZA",
    "EC_SBeltran_EMP",
    "EC_SBeltran_GYE",
    "EC_SBeltran_LIB",
    "EC_Telconet",
    "EC_Telecomaustro",
    "EC_Telydata_AMB",
    "EC_Ufinet_AZG",
    "EC_Ufinet_LAT",
    "EC_Ufinet_RIOB"
  ],
  "estados": [
    "En diagnóstico",
    "En progreso",
    "Suspendido",
    "Pendiente cliente",
    "Escalado al proveedor"
  ],
  "responsables": [
    "Cliente",
    "Ufinet",
    "Otros",
    "No imputable"
  ],
  "plantillas": [
    {
      "titulo": "ENERGIA",
      "causa": "Falla eléctrica en el nodo del cliente que provocó el reinicio del CPE.",
      "solucion": "Servicio se reestablece sin intervención de Ufinet."
    },
    {
      "titulo": "PRUEBA DE SATURACION",
      "causa": "Cliente solicita se realice una prueba de saturación para validar llegar a la capacidad contratada.",
      "solucion": "Se realiza la prueba de saturación donde se valida con éxito que se llega a la capacidad contratada."
    },
    {
      "titulo": "UPS",
      "causa": "El nodo entró en batería, por lo cual el departamento eléctrico solicitó la asistencia de la cuadrilla para conectar el generador.",
      "solucion": "La energía retornó al nodo antes de que la cuadrilla pueda conectar el generador."
    },
    {
      "titulo": "C&W",
      "causa": "Se tuvieron alarmas en la red OTN/Padtec provenientes del cliente C&W.",
      "solucion": "Se escaló al cliente las alarmas y confirmaron un problema de su lado que procedieron a corregir, al momento se limpian todas las alarmas."
    },
    {
      "titulo": "MONITOREO",
      "causa": "Se escaló al cliente la pérdida de monitoreo de su servicio. ",
      "solucion": "El servicio se recupera sin intervención de Ufinet, se validó reinicio eléctrico."
    },
    {
      "titulo": "GENERADOR",
      "causa": "El nodo entró en batería, por lo cual el departamento eléctrico solicitó la asistencia de la cuadrilla para conectar el generador.",
      "solucion": "Luego de que la cuadrilla conectó el generador retornó la energía y se validó UPS OK."
    },
    {
      "titulo": "UPS BYPASS",
      "causa": "Se validó que luego de que el nodo entró y salió de batería el UPS se quedó en estado BYPASS. Se escaló al departamento eléctrico quien solicitó la presencia de cuadrilla. ",
      "solucion": "Departamento eléctrico en conjunto con la cuadrilla solucionan el problema y se deja el UPS en estado Utility."
    },
    {
      "titulo": "VT NOTIFICADA",
      "causa": "Ventana de trabajo programada y notificada",
      "solucion": "Se compartió con el cliente la notificación enviada previa a la ventana de trabajo."
    },
    {
      "titulo": "CIERRE MONITOREO SUSPENSION",
      "causa": "Se validó pérdida de monitoreo del servicio y se notificó al cliente.",
      "solucion": "Al cierre del ticket se valida servicio suspendido en el sistema."
    },
    {
      "titulo": "SIN ACCESO AL CPE",
      "causa": "Se verifica que no se tiene acceso al CPE, se probó con red interna y VPN",
      "solucion": "Se solicita al cliente que nos ayude con el reinicio del equipo en varias ocasiones. El cliente no realizó la acción solicitada. "
    },
    {
      "titulo": "ENLACE SATURADO",
      "causa": "Se verifica saturación del enlace GYE ASR - STD cuya capacidad es de 70Gbps , se procede con el reporte a NW.",
      "solucion": "NW procede con a revisión del enlace , realiza ingeniería de tráfico y deriba el tráfico hacia enlaces alternos."
    },
    {
      "titulo": "SERVICIO SIN NOVEDADES",
      "causa": "El cliente reporta intermitencias en el servicio y solicita revisión ",
      "solucion": "Se relizaron las revisiones de primer nivel, estado de sesion BGP y ruta por defecto, descarte de servicio saturado, salida al mundo sin  novedades."
    },
    {
      "titulo": "CONSUMO",
      "causa": "Cliente solicita las gráficas de consumo de su servicio.",
      "solucion": "Se comparte al cliente la información solicitada."
    }
  ]
};
const motivosCliente = ["Acceso","Monitoreo","Pendiente validación","Visita Técnica Programada","Pruebas de servicio","Sin contacto local","Sin respuesta","Otros"];
const motivosOtros = ["Mal clima","Manifestaciones","Trabajos de terceros","Desastres naturales","Inseguridad","Riesgo eléctrico","Problemas de acceso","Pendiente repuesto","Problemas Político/Sociales","Incendios","Validación comercial","Enviando a Ingeniería","Otros"];
const predeterminado = {"En diagnóstico":"Ufinet","En progreso":"Ufinet","Escalado al proveedor":"Ufinet","Pendiente cliente":"Cliente","Suspendido":"Otros"};
const H24 = 86400;
// Una exclusión del SLA exige una razón documentada; "No aplica", "S/N" o "-" no documentan nada.
function razonValida(v){
  const t=String(v??"").trim();
  return /[\p{L}\p{N}]/u.test(t)&&!/^(no\s+aplica|n\s*[\/.]?\s*a\.?|s\s*[\/.]\s*[an]\.?|ningun[oa]|sin\s+(raz[oó]n|motivo|justificaci[oó]n))\.?$/i.test(t);
}
const FALTA_RAZON="Registre la razón documentada del tiempo no imputable.";
// Hasta el 01/01/2027 "no imputable" se guardaba como Cliente + Otros. Esos registros no cumplen la suma de cuatro categorías.
function criterioAnterior(r){
  if(!r||![r.total,r.cliente,r.otros,r.ufinet,r.noImputable].every(Number.isSafeInteger))return false;
  return r.noImputable>0&&r.cliente+r.otros+r.ufinet===r.total&&r.noImputable===r.cliente+r.otros;
}
// Entradas civiles de Ecuador continental (GMT-5). No depende de la zona del navegador.
function instante(local) {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2})(?::([0-9]{2}))?$/.exec(String(local ?? ""));
  if (!m) throw new Error("Fecha y hora inválidas: use AAAA-MM-DDTHH:mm[:ss].");
  const [y,mo,d,h,mi,s] = [m[1],m[2],m[3],m[4],m[5],m[6]||0].map(Number);
  const t=Date.UTC(y,mo-1,d,h,mi,s), v=new Date(t);
  if(v.getUTCFullYear()!==y||v.getUTCMonth()!==mo-1||v.getUTCDate()!==d||v.getUTCHours()!==h||v.getUTCMinutes()!==mi||v.getUTCSeconds()!==s) throw new Error("Fecha u hora fuera de rango.");
  return t/1000+18000;
}
function civil(ts) {return new Date((ts-18000)*1000).toISOString().slice(0,19);}
function fecha(ts, segundos=false) {const d=civil(ts); return d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4)+" "+d.slice(11,segundos?19:16);}
function hora(ts, segundos=false) {return civil(ts).slice(11,segundos?19:16);}
function duracion(s, largo=false) {
  if(!Number.isSafeInteger(s)||s<0) throw new Error("Duración inválida");
  const h=String(Math.floor(s/3600)).padStart(2,"0"), m=String(Math.floor(s%3600/60)).padStart(2,"0"), sec=String(s%60).padStart(2,"0");
  return largo ? h+"h "+m+"m "+sec+"s" : h+":"+m+":"+sec;
}
// Reconstruye la fecha del final de un tramo de un ticket inferior a 24 h.
function resolverFin(valor, previo, corto) {
  if (/^\d{2}:\d{2}(?::\d{2})?$/.test(String(valor))) {
    if(!corto) throw new Error("Para tickets de 24 h o más, ingrese fecha y hora completas.");
    const base=civil(previo).slice(0,10);
    let t=instante(base+"T"+valor);
    if(t<previo) t+=H24;
    return t;
  }
  return instante(valor);
}
function calcula(ticket, tramos, opciones={}) {
  const inicio=instante(ticket.inicio), fin=instante(ticket.fin);
  if(fin<=inicio) throw new Error("El fin del ticket debe ser posterior al inicio.");
  const total=fin-inicio, modo=total<H24?"MENOR_24H":"MAYOR_IGUAL_24H";
  const corto=modo==="MENOR_24H";
  if(!Array.isArray(tramos)) throw new Error("Los tramos deben ser una lista.");
  const acumulado={Cliente:0,Otros:0,Ufinet:0,"No imputable":0};
  const filas=[]; const advertencias=[]; let anterior=inicio, nTM=0;
  for(let i=0;i<tramos.length;i++){
    const r=tramos[i]||{}, n=i+1;
    if(!r.estado || !r.fin) throw new Error("Tramo "+n+": estado y fin obligatorios.");
    if(!catalogos.estados.includes(r.estado)) throw new Error("Tramo "+n+": estado no reconocido.");
    const responsable=r.responsable||predeterminado[r.estado];
    if(!catalogos.responsables.includes(responsable)) throw new Error("Tramo "+n+": responsable inválido.");
    if(r.inicio && instante(r.inicio)!==anterior) throw new Error("Tramo "+n+": hueco, solapamiento o inicio fuera de secuencia.");
    const termino=resolverFin(r.fin,anterior,corto);
    if(termino<=anterior) throw new Error("Tramo "+n+": duración nula o negativa.");
    if(termino>fin) throw new Error("Tramo "+n+": fin fuera de la vida del ticket.");
    const tm = ["Pendiente cliente","Suspendido"].includes(r.estado) ? "TM"+(++nTM) : "";
    const motivo=String(r.motivo??"").trim();
    if(tm&&!motivo) throw new Error("Tramo "+n+": el tiempo muerto requiere motivo.");
    if(responsable!==predeterminado[r.estado]) {
      if(!String(r.justificacion??"").trim()) throw new Error("Tramo "+n+": justifique el responsable diferente al sugerido.");
      advertencias.push("Tramo "+n+": responsable manual, verificar con Q&S.");
    }
    if(r.estado==="Escalado al proveedor") advertencias.push("Tramo "+n+": validar imputación según el caso y la normativa vigente.");
    const segundos=termino-anterior;
    acumulado[responsable]+=segundos;
    filas.push({n,estado:r.estado,tm,inicio:civil(anterior),fin:civil(termino),segundos,responsable,motivo,justificacion:r.justificacion||""});
    anterior=termino;
  }
  const suma=Object.values(acumulado).reduce((a,b)=>a+b,0);
  const faltante=total-suma;
  const coincide=filas.length>0&&faltante===0&&anterior===fin;
  return {modo,inicio:civil(inicio),fin:civil(fin),total,suma,faltante,coincide,cliente:acumulado.Cliente,otros:acumulado.Otros,ufinet:acumulado.Ufinet,noImputable:acumulado["No imputable"],totalImputable:acumulado.Cliente+acumulado.Otros+acumulado.Ufinet,filas,tiemposMuertos:filas.filter(f=>f.tm),advertencias};
}
function imputarTodo(ticket,responsable){
  if(responsable==="Cliente") return [{estado:"Pendiente cliente",fin:ticket.fin,responsable,motivo:"Sin intervención de Ufinet"}];
  if(responsable==="Ufinet") return [{estado:"En progreso",fin:ticket.fin,responsable,motivo:"Solucionado por Ufinet"}];
  if(responsable==="Otros") return [{estado:"Suspendido",fin:ticket.fin,responsable,motivo:"Responsabilidad de tercero"}];
  if(responsable==="No imputable") {
    if(!razonValida(ticket.razonNoImputable)) throw new Error(FALTA_RAZON);
    const razon=String(ticket.razonNoImputable).trim();
    return [{estado:"Suspendido",fin:ticket.fin,responsable,motivo:razon,justificacion:razon}];
  }
  throw new Error("Responsable inválido.");
}
function tituloCierre(ticket) {
  if(typeof ticket.computaSLA!=="boolean")throw new Error("Selecciona si computa SLA o no computa SLA.");
  return "CUADRO DE CIERRE - "+(ticket.computaSLA?"COMPUTA SLA":"NO COMPUTA SLA");
}
function cierre(ticket,resultado,opciones={}) {
  if(!resultado.coincide) throw new Error("No se puede generar el cierre: falta distribuir "+duracion(resultado.faltante,true)+".");
  if(!String(ticket.tt??"").trim()) throw new Error("Ingrese el identificador del ticket.");
  if(resultado.noImputable&&!razonValida(ticket.razonNoImputable)) throw new Error(FALTA_RAZON);
  const largo=resultado.modo==="MAYOR_IGUAL_24H", d=s=>duracion(s,largo);
  const conSegundos=resultado.filas.some(f=>f.inicio.slice(-2)!=="00"||f.fin.slice(-2)!=="00");
  const formatoTm=ts=>largo?fecha(ts,conSegundos):hora(ts,conSegundos);
  const pares=[
    ["Ticket",ticket.tt],
    ["Hora inicio de la incidencia",fecha(instante(ticket.inicio),conSegundos)+" GMT -5"],
    ["Hora fin de la incidencia",fecha(instante(ticket.fin),conSegundos)+" GMT -5"],
    ["Tiempo total de la falla",d(resultado.total)],
    ["Tiempo imputable a Cliente",d(resultado.cliente)],
    ["Tiempo imputable a Otros",d(resultado.otros)],
    ["Tiempo no imputable",d(resultado.noImputable)],
    ["Tiempo imputable a Ufinet",d(resultado.ufinet)],
    ["Tiempo total imputable",d(resultado.totalImputable)],
    ...resultado.tiemposMuertos.map(r=>[r.tm,formatoTm(instante(r.inicio))+" - "+formatoTm(instante(r.fin)),r.responsable+" / "+r.motivo]),
    ["Causa de la falla",ticket.causa||""],
    ["Solución",ticket.solucion||""],
    ["Razón de Tiempo no imputable",resultado.noImputable?String(ticket.razonNoImputable).trim():"No aplica"],
    ["Lugar del daño (Coordenadas)",ticket.coordenadas||""],
    ["Brigada",ticket.brigada||""],
    ["Ámbito de la falla",ticket.ambito||""]
  ];
  const titulo=tituloCierre(ticket);
  const texto=[titulo,...pares.map(p=>p[0]+": "+p.slice(1).join(" | "))].join("\n");
  const tsv=[[titulo],...pares.slice(0,9),["TM","HORA INICIO / FIN","RESPONSABLE / MOTIVO"],...pares.slice(9,9+resultado.tiemposMuertos.length),...pares.slice(9+resultado.tiemposMuertos.length)].map(p=>p.map(v=>String(v).replace(/[\t\r\n]+/g," ")).join("\t")).join("\n");
  return {texto,tsv,filas:pares,registro:{ticket:{...ticket},resultado,guardadoEn:new Date().toISOString()}};
}
function buscarPlantilla(titulo,listado=catalogos.plantillas) {
  const key=s=>String(s??"").trim().toLocaleUpperCase("es");
  return listado.find(x=>key(x.titulo)===key(titulo))||null;
}
function guardarPlantilla(listado,plantilla) {
  if(!String(plantilla.titulo??"").trim()||!String(plantilla.causa??"").trim()||!String(plantilla.solucion??"").trim()) throw new Error("Título, causa y solución obligatorios.");
  if(buscarPlantilla(plantilla.titulo,listado)) throw new Error("REGISTRO DUPLICADO");
  return [{titulo:plantilla.titulo.trim(),causa:plantilla.causa.trim(),solucion:plantilla.solucion.trim()},...listado];
}
// V2: captura rápida de eventos + modo cronológico Excel.
// Los estados y responsables son dimensiones distintas; una causa no autoriza por sí sola un descuento.
const taxonomiaRaw = {
 "Avería en Fibra Óptica":{
 "Falla Mantenimiento Preventivo":"Atenuación en Herraje|Atenuación en Vano|Caja de empalme Desplomada|Daño de enfrentador|Daño de patch cord|Daño interno ODF|Hilo abierto en Caja de Empalme|Hilo abierto en Vano|Hilo atenuado en Caja de Empalme|Intermitencia con causa no identificada|Reserva Desplomada",
 "Fortuito":"Accidente de Tránsito|Arbol desplomado|Incendio/Quemadura|Poste Desplomado|Roce con poste o árbol|Sobretensión en vano|Vegetación frondosa|Doble Apertura de Anillo",
 "Trabajos Propios":"Afectación por atención de corte parcial|Afectación por inclusión de nuevo cliente|Afectación por Intervención de Red|Afectación por Mantenimiento Preventivo|Error de Planeación / Instrucción|Extensión de Ventana de Mantenimiento|Falla en Ventana de mantenimiento|Trabajo no notificado|Mantenimiento correctivo Asumido",
 "Infraestructura Eléctrica":"Cambios de Poste|Contacto con línea eléctrica|Daño de transformador|Daño en caja de abonados|Daño Infraestructura electrica|Inducción con red eléctrica|Trabajos en la red eléctrica|Cortocircuito en recámara|Quemadura por corto circuito",
 "Animales":"Ardilla|Ratas|Insectos|Pájaros Carpinteros|Otros",
 "Trabajos de Terceros":"Falla en red del proveedor|Manipulación por tercero|Obras Públicas|Podas externas realizadas por terceros|Podas realizadas por la eléctrica|Servidumbres|Trabajos de Obra civil",
 "Vandalismo":"Hurto Caja de empalme|Hurto Fibra Óptica|Intento de Hurto|Machetazo|Terrorismo/Explosión|Perforación en cable|Sabotaje|Arma de Fuego|Robo de Poste|Protesta Social",
 "Vehículo Pesado":"Vehiculo Carga Alta|Maquinaría Pesada|Vehículos Marítimos|Vehículos Aereos",
 "Inclemencias Climáticas / Fuerza Mayor":"Inundación|Terremotos|Inclemencias Climáticas / Fuerza Mayor|Vendaval|Tormenta Eléctrica|Incendios Forestales|Huracán",
 "Trabajo Programado":"Animales|Fortuito|Manipulación por tercero|Vandalismo|Inclemencias Climáticas|Vehículo Pesado|Falla de Mantenimiento Preventivo|Desconocido"},
 "ENERGÍA":{
 "Equipos":"Disparo de breaker o protección|Banco de baterías / Agotamiento|Equipo de Rectificador, UPS, Inversor.|Regleta eléctrica|Planta de emergencia|Falla de Transferencia",
 "Fortuito":"Desconocido|Cortocircuito en nodo concentrador|Incendio|Quemaduras por corto circuito|Planta electrica/Respaldo|Otros",
 "Trabajos de Terceros":"Corte no programado suministro de energia|Manipulación indebida|Trabajos de obra civil|Otros|Manipulación externa de terceros",
 "Vandalismo":"Hurto/Intento de hurto|Sabotaje|Otros",
 "Trabajos Propios":"Falla notificacion alarma|Manipulación propia, error de instrucción|Corte programado energia/Suministro electrico proveedor|Falta de mantenimiento preventivo",
 "Ambiente":"Alta temperatura en equipos|Condiciones irregulares de Humedad|Condiciones inrregulares/Temperatura",
 "Inclemencias Climáticas":"Tormenta Eléctrica|Desastre Natural",
 "Animales":"Roedores|Insectos|Aves"},
 "INALAMBRICO":{
 "Ambiente":"Alta temperatura en equipos|Condiciones irregulares de Humedad|Condiciones inrregulares/Temperatura",
 "Animales":"Ardilla|Ratas|Insectos|Aves|Otros",
 "Equipos":"Disparo de breaker o protección|Banco de baterías / Agotamiento|Equipo de Rectificador, UPS, Inversor.|Regleta eléctrica|Planta de emergencia|Falla de Transferencia",
 "Falla en Mantenimiento Preventivo":"Soporte averiado|Humedad en conectores/cable|Desalineación de antena (cliente)|Desalineación de antena (nodo)|Patchcord averiado",
 "Falla en medio de transmisión FO":"Corte en FO Odu - Sw|Corte de FO en anillo de transmisión|Problema en la red de transmisión",
 "Fortuito":"Obstrucción de línea de vista|Incendio/Quemadura|Desplome de Infraestructura|Desconocido|Cortocircuito en nodo concentrador|Incendio|Quemaduras por corto circuito|Planta electrica/Respaldo|Otros",
 "Inclemencias Climáticas":"Inundación|Terremotos|Deslizamiento de Tierra|Vendaval|Tormenta Eléctrica|Incendios Forestales|Fuertes brisas",
 "Interferencia":"Ruído Electromagnético|Sobreuso de Frecuencia por Terceros|Reflexiones de Señal",
 "Trabajos de Terceros":"Trabajos de Obra civil|Obras Públicas|Manipulación indebida|Servidumbres|Falla en red de proveedor|Corte no programado suministro de energia",
 "Trabajos Propios":"Afectación por Mantenimiento Preventivo|Equipos apagados manualmente/sin respaldo|Error de Planeación / Instrucción|Error en configuración / Monitoreo NOC|Extensión de Ventana de Mantenimiento|Falla en Ventana de mantenimiento|VLAN no propagada|Falla notificacion alarma|Manipulación propia, error de instrucción|Corte programado energia/Suministro electrico proveedor",
 "Vandalismo":"Hurto de Cable|Hurto de Batería|Hurto de Antena|Hurto de Router|Daños en nodo|Sabotaje"},
 "EQUIPOS":{
 "Hardware/Software":"Daño total o parcial|Caida/Falla de protocolo|Desconfiguración de equipo|Avería de SFP/Interface/Puerto|Bloqueo de Puerto|Falla Fuente (del equipo)|Falla Software|Reinicio inesperado",
 "Fortuito":"Bloqueos|Cambios de configuración sin causa|Desconocido|Incendio|Quemaduras por corto circuito|Doble apertura de anillo|Otros",
 "Trabajos Propios":"Error configuración|Error documentación|Manipulación indebida|Exceso en ventana de mantenimiento|Fallo evaluación impacto|Loops/Bucles|Trabajo no notificado|Otros|Puesta en marcha",
 "Vandalismo":"Hurto/Intento de hurto|Sabotaje",
 "Trabajos de terceros":"Manipulación indebida",
 "Inclemencias Climáticas":"Tormenta Eléctrica|Desastre Natural",
 "Saturación":"Corte de Fibra Óptica|Doble apertura de anillo|Trabajos Propios|Saturación por fuerza mayor|Capacidad de Red|Cálculo Balanceo VC"},
 "CLIENTE":{
 "Conectores":"Manipulación Errónea / Suciedad|Patchcord Dañado / Doblado|SFP / Pigtail Dañado|SFP inhibido",
 "Energía":"Sin suministro eléctrico|Falla de respaldo|Reinicio eléctrico CPE",
 "Equipo CPE":"Equipo inhibido|Equipo dañado (sin protección)|Apagado / Desconectado|Negociación / Acceso-Troncal|Mac-Address tabla corrupta|Condiciones físicas inadecuadas|Puerto LAN inhibido",
 "Fibra Óptica":"Daño de FO|Manipulación Errónea",
 "No Determinada":"Sin acciones correctivas|Reestablece sin intervención|Pruebas exitosas|Mediciones FO completas",
 "Red LAN / NNI (Cliente)":"Puerto Caído/Intermitente|No mac-address / tráfico|Saturación|Equipo Desconectado/Apagado|Configuraciónes erróneas|CRC Puerto cliente|Otros|Loop/Broadcast/Multicast/DDoS",
 "Solicitudes":"Gráficas de consumo|Información de enlace|Certificación|Portal de monitoreo (Agregar y/o modificar)|DNS / PRTG / Dominio|Solicitud área comercial/PM|Modificación sesiones BGP|Revisión de CPE|Reacomodo Equipo o FO|Otros",
 "No Aplica":"Ticket Duplicado|Mal Reporte|Servicio Suspendido/Cancelado|Servicio en implementación|VM Notificada|Sin accesos o respuesta|Servidores de Monitoreo/Gestión"},
 "Red Externa":{}
};
const redSec="Corte de Fibra Óptica|Falla en Hardware|Falla en Software|Ventana de Mantenimiento No Notificada|Exceso de Tiempo en Ventana de Mantenimiento|Suspensión de Servicio|Gestiones Administrativas Erróneas|Cancelación de Servicio|Falla en Suministro de Energía|Degradación de Servicio|Caida/Falla de protocolo";
for(const p of ["Servicio Capacidad","Servicio Fibra Oscura","Servicio Inalámbrico"]) taxonomiaRaw["Red Externa"][p]=redSec;
const taxonomia=Object.fromEntries(Object.entries(taxonomiaRaw).map(([e,ps])=>[e,Object.fromEntries(Object.entries(ps).map(([p,s])=>[p,s.split("|")]))]));
function clasificar(elemento,primaria,secundaria) {
 if(!Object.hasOwn(taxonomia,elemento)||!Object.hasOwn(taxonomia[elemento],primaria)||!taxonomia[elemento][primaria].includes(secundaria)) throw new Error("Seleccione una combinación de causa válida.");
 return [elemento,primaria,secundaria].join("/");
}
function normalEstado(s){return s==="Escalado Proveedor"?"Escalado al proveedor":s;}
function eventosTicket(ticket,eventos=[],opciones={}){
 const a=instante(ticket.inicio), b=instante(ticket.fin);
 if(b<=a)throw new Error("El fin debe ser posterior al inicio.");
 if(!Array.isArray(eventos))throw new Error("Ingrese una lista de eventos.");
 const modo=b-a<H24?"MENOR_24H":"MAYOR_IGUAL_24H", total=b-a, metodo=opciones.metodo||"eventos";
 if(!["eventos","cronologico"].includes(metodo))throw new Error("Método inválido.");
 const errores=[],advertencias=[],originales=[],filas=[];
 if(opciones.asignacionTotal){
  const responsable=opciones.asignacionTotal;
  if(!["Cliente","Otros","Ufinet","No imputable"].includes(responsable)||eventos.length)throw new Error("La asignación total no admite eventos.");
  const cliente=responsable==="Cliente"?total:0, otros=responsable==="Otros"?total:0, ufinet=responsable==="Ufinet"?total:0, noImputable=responsable==="No imputable"?total:0;
  if(noImputable&&!razonValida(ticket.razonNoImputable))errores.push(FALTA_RAZON);
  const ok=errores.length===0;
  filas.push({n:1,inicio:civil(a),fin:civil(b),segundos:total,responsable,tm:"",inferido:false});
  return {modo,metodo,inicio:civil(a),fin:civil(b),total,suma:total,faltante:0,tiemposValidos:true,coincide:ok,listo:ok,cliente,otros,ufinet,noImputable,totalImputable:total-noImputable,filas,tiemposMuertos:[],originales,errores,advertencias};
 }
 const input=eventos.map((r,i)=>{
  try {
   const estado=normalEstado(r.estado), responsable=r.responsable, motivo=String(r.motivo||"").trim();
   if(!catalogos.estados.includes(estado)||!catalogos.responsables.includes(responsable))throw new Error("Seleccione estado y responsable.");
   // V2 solicita fecha completa en eventos; evita ambigüedad incluso en tickets cortos.
   const ini=instante(r.inicio),fin=instante(r.fin);
   if(fin<=ini)throw new Error("Intervalo vacío o invertido.");
   if(ini<a||fin>b)throw new Error("Intervalo fuera de la incidencia.");
   if(responsable==="No imputable"&&!razonValida(motivo))throw new Error("Indique el motivo documentado del tiempo no imputable.");
   if(responsable!=="Ufinet"&&!motivo)throw new Error("Indique el motivo de la asignación a "+responsable+".");
   if(responsable==="No imputable"&&["En diagnóstico","En progreso","Escalado al proveedor"].includes(estado)&&!razonValida(r.justificacion))throw new Error("Justifique el descuento de este estado; un escalamiento no basta para descontar tiempo.");
   if(responsable==="Ufinet"&&["Suspendido","Pendiente cliente"].includes(estado))advertencias.push("Evento "+(i+1)+": estado de espera imputado a Ufinet; confirmar criterio.");
   const row={id:r.id||"E"+(i+1),estado,responsable,motivo,justificacion:String(r.justificacion||""),ini,fin};
   originales.push({...r,estado,responsable,motivo,inicio:civil(ini),fin:civil(fin)});
   return row;
  }catch(e){errores.push("Evento "+(i+1)+": "+e.message);return null}
 }).filter(Boolean).sort((x,y)=>x.ini-y.ini||x.fin-y.fin);
 const sumas={Cliente:0,Otros:0,Ufinet:0,"No imputable":0};let cursor=a, tm=0;
 const poner=(inicio,fin,estado,responsable,motivo,extra={})=>{
  if(fin<=inicio)return;
  sumas[responsable]+=fin-inicio;
  filas.push({n:filas.length+1,estado,responsable,motivo,inicio:civil(inicio),fin:civil(fin),segundos:fin-inicio,tm:responsable!=="Ufinet"?"TM"+(++tm):"",...extra});
 };
 let huecos=0;
 for(let x of input){
  if(x.ini<cursor){errores.push("Superposición en "+x.id+": corregir horas o dividir el intervalo; no se aplica una prioridad invisible.");continue;}
  if(x.ini>cursor){
   huecos+=x.ini-cursor;
   if(metodo==="eventos")poner(cursor,x.ini,"En progreso","Ufinet","Tiempo residual",{inferido:true});
   else errores.push("Falta asignar "+fecha(cursor,true)+" - "+fecha(x.ini,true)+".");
  }
  poner(x.ini,x.fin,x.estado,x.responsable,x.motivo,{id:x.id,justificacion:x.justificacion,inferido:false});
  cursor=x.fin;
 }
 if(cursor<b){huecos+=b-cursor;if(metodo==="eventos")poner(cursor,b,"En progreso","Ufinet","Tiempo residual",{inferido:true});else errores.push("Falta el tramo final.");}
 const noImputable=sumas["No imputable"],totalImputable=sumas.Cliente+sumas.Otros+sumas.Ufinet,suma=totalImputable+noImputable;
 if(metodo==="eventos"&&huecos>0&&!opciones.confirmarResidual)advertencias.push("Confirme que los períodos sin evento corresponden a Ufinet.");
 // Seguimiento: el contador se contrasta; no reemplaza fechas de eventos.
 if(opciones.segundosSuspendidosSeguimiento!==undefined){
  if(!Number.isSafeInteger(opciones.segundosSuspendidosSeguimiento)||opciones.segundosSuspendidosSeguimiento<0)errores.push("Tiempo suspendido de seguimiento inválido.");
  else {
   const segSusp=input.filter(x=>["Suspendido","Pendiente cliente"].includes(x.estado)).reduce((s,x)=>s+x.fin-x.ini,0);
   if(segSusp!==opciones.segundosSuspendidosSeguimiento)errores.push("El tiempo de estados de espera no coincide con el seguimiento: "+duracion(segSusp)+" frente a "+duracion(opciones.segundosSuspendidosSeguimiento)+".");
  }
 }
 // Los tiempos pueden cuadrar aunque falte la razón; el cierre queda bloqueado igualmente.
 const tiemposValidos=errores.length===0&&suma===total&&filas.reduce((n,f)=>n+f.segundos,0)===total;
 if(noImputable&&!razonValida(ticket.razonNoImputable))errores.push(FALTA_RAZON);
 const coincide=errores.length===0&&tiemposValidos;
 const confirmado=metodo==="cronologico"||huecos===0||opciones.confirmarResidual===true;
 return {modo,metodo,inicio:civil(a),fin:civil(b),total,suma,faltante:total-suma,tiemposValidos,coincide,listo:coincide&&confirmado,cliente:sumas.Cliente,otros:sumas.Otros,ufinet:sumas.Ufinet,noImputable,totalImputable,filas,tiemposMuertos:filas.filter(f=>f.tm),originales,errores,advertencias};
}
function salidaCierre(ticket,eventos=[],opciones={}){
 const r=eventosTicket(ticket,eventos,opciones);
 if(!r.listo)throw new Error([...r.errores,...r.advertencias].join(" ")||"Verifique los tiempos.");
 const titulo=tituloCierre(ticket);
 const tt=String(ticket.tt||"").trim();
 const causa=ticket.elemento?clasificar(ticket.elemento,ticket.primaria,ticket.secundaria):String(ticket.causa||"").trim();
 const solucion=String(ticket.solucion||"").trim();
 const brigada=String(ticket.brigada||"").trim();
 const ambito=String(ticket.ambito||"").trim();
 if(!tt||!causa||!solucion||!brigada||!ambito)throw new Error("Complete ticket, causa, solución, brigada y ámbito.");
 const coord=String(ticket.coordenadas||"").trim();
 if(coord&&!/^(0|N\/?A|No aplica)$/i.test(coord)){
  const m=coord.match(/^(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)$/);
  if(!m||Math.abs(+m[1])>90||Math.abs(+m[2])>180)throw new Error("Coordenadas inválidas: latitud, longitud.");
 }
 const d=s=>{
  if(opciones.formatoDuracion==="dias"&&s>=H24)return Math.floor(s/H24)+"d "+duracion(s%H24);
  return duracion(s,r.modo==="MAYOR_IGUAL_24H"&&opciones.formatoDuracion!=="dias");
 };
 const stamp=t=>fecha(instante(t),t.slice(-2)!=="00"&&t.length>16)+" GMT-5";
 const intervalo=t=>r.modo==="MENOR_24H"?hora(instante(t),t.slice(-2)!=="00"):fecha(instante(t),t.slice(-2)!=="00");
 const resumen=[
 ["Ticket",tt],["Hora inicio de la incidencia",stamp(r.inicio)],["Hora fin de la incidencia",stamp(r.fin)],
 ["Tiempo total de la falla",d(r.total)],["Tiempo imputable a Cliente",d(r.cliente)],["Tiempo imputable a Otros",d(r.otros)],
 ["Tiempo no imputable",d(r.noImputable)],["Tiempo imputable a Ufinet",d(r.ufinet)],["Tiempo total imputable",d(r.totalImputable)]
 ];
 const tms=r.tiemposMuertos.map(x=>[x.tm,intervalo(x.inicio)+" - "+intervalo(x.fin),x.responsable+" / "+x.motivo]);
 const final=[["Causa de la falla",causa],["Solución",solucion],["Razón de tiempo no imputable",r.noImputable?(String(ticket.razonNoImputable||"").trim()):"No aplica"],["Lugar del daño (Coordenadas)",coord||"No aplica"],["Brigada",brigada],["Ámbito de la falla",ambito]];
 const texto=[titulo,...resumen.map(x=>"* "+x[0]+": "+x[1]),...(opciones.asignacionTotal?[]:["TM | HORA INICIO / FIN | RESPONSABLE / MOTIVO",...(tms.length?tms.map(x=>x.join(" | ")):["Sin tiempos muertos"])]),...final.map(x=>"* "+x[0]+": "+x[1])].join("\n");
 const e=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const td=(s,span=1,style="")=>'<td colspan="'+span+'" style="border:1px solid #64748b;padding:7px;white-space:pre-wrap;'+style+'">'+e(s)+'</td>';
 const r2=([k,v],i)=>"<tr>"+td(k,2,i>=3&&i<=8?"font-weight:600":"")+td(v,1,i>=4&&i<=6?"background:#e8f4e7":i>=7&&i<=8?"background:#e6effa":"")+"</tr>";
 const tablaHTML='<table style="border-collapse:collapse;font:13px Arial;color:#111827;width:100%"><thead><tr>'+td(titulo,3,"font-weight:700;text-align:center;background:#f1f5f9")+'</tr></thead><tbody>'+resumen.map(r2).join("")+(opciones.asignacionTotal?"":"<tr>"+["TM","HORA INICIO / FIN","RESPONSABLE / MOTIVO"].map(s=>td(s,1,"font-weight:700;background:#f1f5f9")).join("")+"</tr>"+(tms.length?tms.map(x=>"<tr>"+x.map(s=>td(s)).join("")+"</tr>").join(""):"<tr>"+td("Sin tiempos muertos",3)+"</tr>"))+final.map(r2).join("")+"</tbody></table>";
 const cleanTSV=y=>{const v=String(y).replace(/[\r\n\t]+/g," ");return /^[\s]*[=+@-]/.test(v)?"'"+v:v};
 const tsv=[[titulo],...resumen,...(opciones.asignacionTotal?[]:[["TM","HORA INICIO / FIN","RESPONSABLE / MOTIVO"],...(tms.length?tms:[["Sin tiempos muertos"]])]),...final].map(x=>x.map(cleanTSV).join("\t")).join("\n");
 return {texto,tablaHTML,tsv,resumen,tms,final,registro:{ticket:{...ticket,causa},eventos:r.originales,alternativas:opciones,resultado:r,creadoEn:new Date().toISOString()}};
}
const api={catalogos:{...catalogos,motivosCliente,motivosOtros,predeterminado,taxonomia},instante,civil,fecha,hora,duracion,calcula,imputarTodo,cierre,buscarPlantilla,guardarPlantilla,clasificar,razonValida,criterioAnterior,eventosTicket,salidaCierre};
if(typeof module==="object"&&module.exports)module.exports=api;else root.TicketingNOC=api;
})(typeof globalThis!=="undefined"?globalThis:this);
