const assert=require('node:assert/strict'),Turno=require('./turno.js');
const priorities=['EN CURSO','Alta','Baja','Consulta','Confirmación cliente'];
const primary='TIK-00000001-AB12',related='TIK-00000002-CD34';
const sample=[
 'Pendientes: Ejemplo','++++++++++++++++++++++++++++++++',
 'Ticket: '+primary,'Prioridad: Sin definir','ID de servicio: DEMO-01','IP: 192.0.2.1',
 'Canal: Chat','Chat: Ejemplo','Asunto: Correo de prueba',
 'Razón: Revisión de un servicio','Seguimiento:','20/12 Revisión inicial.',
 '21/12 Pendiente respuesta del proveedor.','Ticket relacionado: '+related,'---',
 'Ticket: TIK-00000003-EF56','Prioridad: alta','Canal: Correo','Asunto: Revisión','Razón: Revisión de CPE','Seguimiento: Pendiente VM',
].join('\r\n');
const rows=Turno.parseHandoff(sample,priorities);
assert.equal(rows.length,2);assert.equal(rows[0].item.priority,'');assert.equal(rows[1].item.priority,'Alta');
assert(rows.every(r=>r.errors.length===0));
assert.equal(rows[0].item.number,primary);
assert(rows[0].item.follow.includes('20/12 Revisión inicial.\n21/12'));
assert(rows[0].item.follow.includes(related));assert(rows[0].item.follow.includes('Correo relacionado: Correo de prueba'));
assert.equal(rows[0].item.subject,'');assert.equal(rows[1].item.origin,'email');assert.equal(rows[1].item.subject,'Revisión');
assert.equal(Turno.parseHandoff('Ticket: '+primary+' y '+related+'\nCanal: Web\nRazón: Prueba',priorities)[0].errors.length,1);
assert(Turno.parseHandoff('Ticket: '+primary+'\nTicket: '+related+'\nCanal: Chat\nRazón: Prueba',priorities)[0].errors.length);
assert(Turno.parseHandoff('Ticket: '+primary+'\nCanal: constructor\nRazón: Prueba',priorities)[0].errors.length);
assert(Turno.parseHandoff('Cualquier texto sin formato',priorities)[0].errors.length);
assert(Turno.parseHandoff('Ticket: '+primary+'\nCanal: Web\nRazón: <svg onload=demo()>\nSeguimiento: Texto',priorities)[0].item.reason.includes('<svg'));
const checked=Turno.inspectHandoff([...rows,rows[1]],[{number:primary.toLowerCase(),resolvedAt:'2026-12-01'}]);
assert(!checked[0].selected&&checked[0].duplicate);assert(checked[1].selected);assert(!checked[2].selected&&checked[2].duplicate);
assert.equal(Turno.parseHandoff('',priorities).length,0);
console.log('Importación OK: campos, cronología, correo relacionado, prioridad, casos múltiples, errores y duplicados');
