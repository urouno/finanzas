/**
 * AVISOS DE BANCOS — segundo archivo del Apps Script de la app de Finanzas.
 *
 * Lee los correos de tus bancos (y los SMS que mande el iPhone) y los anota en la pestaña "Avisos".
 * Nunca toca Movimientos: la app te muestra cada aviso y tú decides si se registra.
 * De Gmail solo lee; no marca, mueve ni borra correos.
 *
 * Instalación (detalle en apps-script/GUIA.md):
 *   1. Crea un archivo nuevo de secuencia de comandos llamado "Avisos" y pega esto completo.
 *   2. En Código.gs, dentro de doPost, debajo de "var body = JSON.parse(...)", agrega:
 *        var av = avisos_(body); if (av) return av;
 *   3. Ejecuta probarAvisos (no guarda nada) y después activarAvisos.
 *   4. Implementar > Administrar implementaciones > Editar > Nueva versión.
 */

var AV_HOJA = 'Avisos';
var AV_COLS = ['id', 'fecha', 'hora', 'banco', 'clase', 'tipo', 'digitos', 'monto', 'concepto', 'meses', 'via', 'estado', 'movId', 'recibido', 'texto'];
var AV_CADA_MIN = 10;
var AV_DIA = 86400000;

/* ============================ Lo que se ejecuta a mano ============================ */
function activarAvisos() {
  var p = PropertiesService.getScriptProperties();
  avHoja_();
  if (!p.getProperty('AVISOS_DESDE')) { var d = new Date(); d.setHours(0, 0, 0, 0); p.setProperty('AVISOS_DESDE', String(d.getTime())); }
  if (!p.getProperty('CLAVE_SMS')) p.setProperty('CLAVE_SMS', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 32));
  avQuitaActivador_();
  ScriptApp.newTrigger('revisarCorreos').timeBased().everyMinutes(AV_CADA_MIN).create();
  revisarCorreos();
  Logger.log('Listo. Tus correos se revisan cada ' + AV_CADA_MIN + ' minutos.');
  verClaveSMS();
}

function desactivarAvisos() { avQuitaActivador_(); Logger.log('Los correos ya no se revisan solos. Lo ya anotado se queda en la pestaña Avisos.'); }

function verClaveSMS() { Logger.log('Clave para el atajo de SMS (solo sirve para mandar avisos): ' + PropertiesService.getScriptProperties().getProperty('CLAVE_SMS')); }

/** Muestra lo que encontraría en los últimos 30 días. No guarda nada. */
function probarAvisos() {
  var n = 0;
  avCorreos_(Date.now() - 30 * AV_DIA, {}, function (a) {
    n++;
    Logger.log(a.estado === 'no_reconocido' ? '¿? ' + a.fecha + ' ' + a.banco + ': no entendí «' + a.concepto + '»'
      : [a.fecha, a.banco, a.tipo, '$' + a.monto, a.concepto, a.meses ? a.meses + ' meses' : ''].filter(String).join(' · '));
  });
  Logger.log(n + ' avisos en los últimos 30 días. No se guardó nada.');
}

/* ============================ Revisión automática del correo ============================ */
function revisarCorreos() {
  var p = PropertiesService.getScriptProperties(), inicio = Date.now(), desde = Number(p.getProperty('AVISOS_DESDE') || inicio), ult = Number(p.getProperty('AVISOS_ULT') || desde);
  var nuevos = [];
  // se vuelve a mirar un día hacia atrás por si un correo tardó en llegar; lo ya anotado se salta por su id
  avCorreos_(Math.max(desde, ult - AV_DIA), avIds_(), function (a) { nuevos.push(a); });
  avGuarda_(nuevos);
  p.setProperty('AVISOS_ULT', String(inicio));
}

function avCorreos_(desde, vistos, cada) {
  var de = {}; AV_CORREO.forEach(function (r) { de[r.de] = 1; });
  var q = 'from:(' + Object.keys(de).join(' OR ') + ') after:' + Math.floor(desde / 1000), ini = 0, hilos;
  do {
    hilos = GmailApp.search(q, ini, 50);
    hilos.forEach(function (h) {
      h.getMessages().forEach(function (m) {
        var id = 'g' + m.getId();
        if (vistos[id] || m.getDate().getTime() < desde) return;
        var rem = avCorreoDe_(m.getFrom()), asunto = m.getSubject() || '';
        var reglas = AV_CORREO.filter(function (r) { return r.de === rem && r.asunto.test(asunto); });
        if (!reglas.length) return;
        vistos[id] = 1;
        var a = avLee_(reglas, avLimpia_(m.getPlainBody()), m.getDate(), asunto);
        if (a) { a.id = id; a.via = 'correo'; cada(a); }
      });
    });
    ini += 50;
  } while (hilos.length === 50 && ini < 500);
}

function avCorreoDe_(f) { var m = /<([^>]+)>/.exec(f); return (m ? m[1] : f).trim().toLowerCase(); }

/* ============================ Lectores ============================
 * lee(t) devuelve los datos, false si no es un movimiento (se ignora) o null si el formato cambió.
 * clase: tc, debito o prestamo. tipo: compra, retiro, pago, envio (transferencia hecha) o recibo (recibida).
 */
function avSaca_(t, re) { var m = re.exec(t); return m ? m[1].trim() : ''; }
var AV_MONTO = '(?:MXN)? ?\\$ ?([\\d,]+(?:\\.\\d{1,2})?)';
function avMonto_(t, antes) { return avSaca_(t, new RegExp(antes + ' ?' + AV_MONTO, 'i')); }

var AV_CORREO = [
  { de: 'notificaciones@banamex.com', asunto: /Retiro ?\/ ?Compra/i, banco: 'Banamex', lee: function (t) {
    var e = avSaca_(t, /Estatus (\S+)/i); if (e && !/^(exitos|aprobad)/i.test(e)) return false;
    return { clase: 'tc', tipo: 'compra', digitos: avSaca_(t, /(\d{3,4}) Detalle de la operaci/i), monto: avMonto_(t, 'Monto'), concepto: avSaca_(t, /Establecimiento (.+?) Fecha y hora/i), cuando: avSaca_(t, /Fecha y hora (.{8,45})/i) };
  } },
  { de: 'notificaciones@banamex.com', asunto: /Dep[óo]sito a Cuenta o Tarjeta/i, banco: 'Banamex', lee: function (t) {
    return { clase: 'tc', tipo: 'pago', digitos: avSaca_(t, /(\d{3,4}) Detalle de la operaci/i), monto: avMonto_(t, 'Monto'), concepto: 'Pago recibido', cuando: avSaca_(t, /Fecha y hora (.{8,45})/i) };
  } },
  { de: 'transacciones@vexi.mx', asunto: /^Compra con Tarjeta/i, banco: 'Vexi', lee: function (t) {
    if (!/Estatus: ?Aprobado/i.test(t)) return false;
    return { clase: 'tc', tipo: 'compra', digitos: avSaca_(t, /Tarjeta ?: ?(\d{4})/i), monto: avMonto_(t, 'Importe:'), concepto: avSaca_(t, /Establecimiento: (.+?) Importe/i), cuando: avSaca_(t, /Fecha y Hora: (.{10,24})/i) };
  } },
  { de: 'notificaciones@vexi.mx', asunto: /recibido el pago/i, banco: 'Vexi', lee: function (t) {
    return { clase: 'tc', tipo: 'pago', monto: avMonto_(t, 'Importe:'), concepto: 'Pago recibido', cuando: avSaca_(t, /Fecha de Pago: (.{10,30})/i) };
  } },
  { de: 'clientes@bbva.mx', asunto: /^La transferencia .*fue exitosa/i, banco: 'BBVA', lee: function (t) {
    return { clase: 'debito', tipo: 'envio', monto: avMonto_(t, 'Monto:'), concepto: avSaca_(t, /Nombre del destinatario: (.+?) Monto/i), cuando: avSaca_(t, /Fecha: (.{10,30}?) Hora/i) + ' ' + avSaca_(t, /Hora: ([\d:]+)/i) };
  } },
  { de: 'clientes@bbva.mx', asunto: /retiro de efectivo/i, banco: 'BBVA', lee: function (t) {
    return { clase: 'debito', tipo: 'retiro', monto: avMonto_(t, 'Importe:'), concepto: 'Retiro en cajero', cuando: avSaca_(t, /Fecha de operaci[óo]n: ([\d-]+)/i) + ' ' + avSaca_(t, /Hora de operaci[óo]n: ([\d:]+)/i) };
  } },
  { de: 'contacto@klar.mx', asunto: /^Realizaste una transferencia/i, banco: 'Klar', lee: function (t) {
    return { clase: 'debito', tipo: 'envio', monto: avMonto_(t, 'Monto:'), concepto: 'Transferencia a ' + avSaca_(t, /Banco receptor: (.+?) Cuenta/i), cuando: avSaca_(t, /transferencia hoy, ([\d: -]+)/i) };
  } },
  { de: 'contacto@klar.mx', asunto: /^Recibiste una transferencia/i, banco: 'Klar', lee: function (t) {
    return { clase: 'debito', tipo: 'recibo', monto: avMonto_(t, 'Monto:'), concepto: 'Transferencia de ' + avSaca_(t, /Banco: (.+?) Cuenta/i), cuando: avSaca_(t, /transferencia hoy, ([\d: -]+)/i) };
  } },
  { de: 'contacto@klar.mx', asunto: /pago .*(l[íi]nea de cr[ée]dito|pr[ée]stamo personal).* exitoso/i, banco: 'Klar', lee: function (t, asunto) {
    return { clase: /pr[ée]stamo/i.test(asunto) ? 'prestamo' : 'tc', tipo: 'pago', monto: avMonto_(t, 'pago (?:manual |autom[áa]tico )?por'), concepto: 'Pago recibido' };
  } },
  { de: 'contacto@klar.mx', asunto: /completar tu pago autom[áa]tico/i, banco: 'Klar', lee: function (t) {
    return { clase: 'tc', tipo: 'pago', monto: avMonto_(t, 'Gracias por tu pago de'), concepto: 'Pago automático recibido' };
  } },
  { de: 'info@didicuenta.com.mx', asunto: /^Transferencia exitosa/i, banco: 'DiDi Cuenta', lee: function (t) {
    return { clase: 'debito', tipo: 'envio', monto: avMonto_(t, 'Monto:'), concepto: avSaca_(t, /Beneficiario: (.+?) Cuenta de dep/i), cuando: avSaca_(t, /Fecha: ([\d\/]+)/i) + ' ' + avSaca_(t, /Hora: ([\d:]+)/i) };
  } },
  { de: 'info@didicuenta.com.mx', asunto: /^Recibiste una transferencia/i, banco: 'DiDi Cuenta', lee: function (t) {
    return { clase: 'debito', tipo: 'recibo', monto: avMonto_(t, 'Monto:'), concepto: 'Transferencia recibida', cuando: avSaca_(t, /Fecha: ([\d\/]+)/i) + ' ' + avSaca_(t, /Hora: ([\d:]+)/i) };
  } },
  { de: 'noreply@didiglobal.com', asunto: /^Comprobante de transacci[óo]n/i, banco: 'DiDi Paga Después', lee: function (t) {
    if (!/Tipo de transacci[óo]n ?: Compra/i.test(t)) return null;
    return { clase: 'tc', tipo: 'compra', digitos: avSaca_(t, /terminada en ?: ?(\d{4})/i), monto: avMonto_(t, 'Monto ?:'), concepto: avSaca_(t, /Descripci[óo]n del servicio ?: (.+?) M[ée]todo/i), cuando: avSaca_(t, /Fecha y hora ?: ([\d: -]+)/i) };
  } },
  { de: 'noreply@didiglobal.com', asunto: /^Pago recibido/i, banco: 'DiDi', lee: function (t) {
    if (!/DiDi Pr[ée]stamos/i.test(t)) return null;
    return { clase: 'prestamo', tipo: 'pago', monto: avMonto_(t, 'Recibimos tu pago de'), concepto: 'Pago recibido' };
  } },
  { de: 'noreply@openbank.mx', asunto: /^Diferiste una compra/i, banco: 'Openbank', lee: function (t) {
    var m = /Tu compra (.+?) por \$? ?([\d,.]+\d) asociada a tu tarjeta (\d{4}) .{0,40}? a (\d+) meses/i.exec(t); if (!m) return null;
    return { clase: 'tc', tipo: 'compra', digitos: m[3], monto: m[2], concepto: m[1], meses: m[4] };
  } },
  { de: 'servicioelectronicointernet@cpm.coop', asunto: /^Transferencia a cuenta propia/i, banco: 'Caja Popular', lee: function (t) {
    var c = avSaca_(t, /cuenta propia: (.+?) Fecha/i);
    return { clase: /CREDITO|PRESTAMO/i.test(c) ? 'prestamo' : 'debito', tipo: /CREDITO|PRESTAMO/i.test(c) ? 'pago' : 'recibo', monto: avMonto_(t, 'monto de'), concepto: c, cuando: avSaca_(t, /Fecha ([\d\/]+)/i) };
  } },
  { de: 'servicioelectronicointernet@cpm.coop', asunto: /^Transferencia SPEI/i, banco: 'Caja Popular', lee: function (t) {
    return { clase: 'debito', tipo: 'envio', monto: avMonto_(t, 'monto de'), concepto: 'Transferencia a ' + avSaca_(t, /v[íi]a SPEI: (.+?) Fecha/i), cuando: avSaca_(t, /Fecha ([\d\/]+)/i) };
  } }
];

// Los SMS se reconocen por su texto: varios bancos comparten número. Lo que no coincide se ignora.
var AV_SMS = [
  { si: /^\[DiDi Card\].*se us[oó] .*compra de/i, banco: 'DiDi Card', lee: function (t) {
    return { clase: 'tc', tipo: 'compra', digitos: avSaca_(t, /terminaci[óo]n (\d{4})/i), monto: avMonto_(t, 'compra de'), concepto: '', meses: avSaca_(t, / a (\d+) meses/i) };
  } },
  { si: /^\[DiDi Card\].*Recibimos tu pago/i, banco: 'DiDi Card', lee: function (t) {
    return { clase: 'tc', tipo: 'pago', monto: avMonto_(t, 'pago (?:con SPEI )?de'), concepto: 'Pago recibido' };
  } },
  { si: /SPEI con abono a tu cuenta/i, banco: 'Caja Popular', lee: function (t) {
    return { clase: 'debito', tipo: 'recibo', monto: avMonto_(t, 'monto'), concepto: 'Transferencia recibida', cuando: avSaca_(t, / el ([\d\/]+ [\d:]+)/i) };
  } }
];

function avLee_(reglas, texto, llegada, asunto) {
  var d = null, i;
  for (i = 0; i < reglas.length && !d; i++) { d = reglas[i].lee(texto, asunto); if (d === false) return null; }
  var tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), hoy = Utilities.formatDate(llegada, tz, 'yyyy-MM-dd');
  var a = { banco: reglas[0].banco, fecha: hoy, hora: Utilities.formatDate(llegada, tz, 'HH:mm'), recibido: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm') };
  var monto = d ? Number(String(d.monto || '').replace(/,/g, '')) : 0;
  if (!(monto > 0)) { a.estado = 'no_reconocido'; a.concepto = String(asunto || '').slice(0, 80); a.texto = texto.slice(0, 220); return a; }
  a.estado = 'nuevo'; a.clase = d.clase; a.tipo = d.tipo; a.digitos = d.digitos || ''; a.monto = monto; a.meses = Number(d.meses) > 1 ? Number(d.meses) : '';
  a.concepto = String(d.concepto || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  var f = avFecha_(d.cuando || '');
  // una fecha muy lejana a la del aviso es un error de lectura: se usa la de llegada
  if (f && Math.abs(new Date(f + 'T12:00:00Z') - new Date(hoy + 'T12:00:00Z')) <= 5 * AV_DIA) { a.fecha = f; a.hora = avHora_(d.cuando) || a.hora; }
  return a;
}

var AV_MES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12 };
function avFecha_(s) {
  var m, d2 = function (n) { return ('0' + n).slice(-2); };
  if ((m = /(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/.exec(s))) return m[1] + '-' + d2(m[2]) + '-' + d2(m[3]);
  if ((m = /(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/.exec(s))) return m[3] + '-' + d2(m[2]) + '-' + d2(m[1]);
  if ((m = /(\d{1,2}) (?:de )?([a-z]{3})[a-z]* (?:de )?(\d{4})/i.exec(s)) && AV_MES[m[2].toLowerCase()]) return m[3] + '-' + d2(AV_MES[m[2].toLowerCase()]) + '-' + d2(m[1]);
  return '';
}
function avHora_(s) {
  var m = /(\d{1,2}):(\d{2})(?::\d{2})? ?([ap]\.? ?m)?/i.exec(s); if (!m) return '';
  var h = Number(m[1]); if (m[3]) h = h % 12 + (/^p/i.test(m[3]) ? 12 : 0);
  return ('0' + h).slice(-2) + ':' + m[2];
}

// Deja el texto en una sola línea, sin código HTML, enlaces ni adornos
function avLimpia_(t) {
  t = String(t || '');
  if (/<(html|body|table|td|p)\b/i.test(t)) t = t.replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ');
  var ent = { nbsp: ' ', amp: '&', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', quot: '"', lt: '<', gt: '>' };
  return t.replace(/&([a-z]+);/gi, function (x, e) { return ent[e.toLowerCase()] || ' '; }).replace(/&#(\d+);/g, function (x, n) { return String.fromCharCode(n); })
    .replace(/https?:\/\/\S+/g, ' ').replace(/[*|#•]/g, ' ').replace(/[\s\u00a0\u200b-\u200f\u034f\ufeff]+/g, ' ').trim();
}

/* ============================ Llamadas de la app y del atajo ============================ */
// Devuelve null si la llamada no es de avisos; así el resto del script sigue igual.
function avisos_(body) {
  if (body.accion === 'sms') return avSms_(body);
  if (body.accion !== 'avisos') return null;
  validar_(body.clave);
  avResuelve_(body.resueltos || []);
  var p = PropertiesService.getScriptProperties();
  return { avisos: avPendientes_(), avisosUlt: Number(p.getProperty('AVISOS_ULT') || 0) };
}

function avSms_(body) {
  var clave = PropertiesService.getScriptProperties().getProperty('CLAVE_SMS'), cache = CacheService.getScriptCache(), fallos = Number(cache.get('FALLOS_SMS') || 0);
  if (!clave) throw new Error('sin_activar');
  if (fallos >= 20) throw new Error('bloqueado');
  if (String(body.clave || '').trim() !== clave) { cache.put('FALLOS_SMS', String(fallos + 1), 600); throw new Error('clave'); }
  var t = avLimpia_(String(body.texto || '').slice(0, 1000));
  var r = AV_SMS.filter(function (x) { return x.si.test(t); });
  if (!r.length) return { guardado: false, motivo: 'no es un movimiento' };
  var ahora = new Date(), a = avLee_(r, t, ahora, 'SMS de ' + r[0].banco);
  if (!a) return { guardado: false, motivo: 'no es un movimiento' };
  a.via = 'sms';
  a.id = 's' + Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, t + a.recibido.slice(0, 10), Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('').slice(0, 16);
  return { guardado: avGuarda_([a]) > 0 };
}

/* ============================ Pestaña Avisos ============================ */
function avHoja_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(AV_HOJA);
  if (sh) return sh;
  sh = ss.insertSheet(AV_HOJA);
  sh.getRange(1, 1, 1, AV_COLS.length).setValues([AV_COLS]).setFontWeight('bold');
  sh.setFrozenRows(1);
  // todo como texto: así no se pierden ceros de las terminaciones ni cambian las fechas
  sh.getRange(1, 1, sh.getMaxRows(), AV_COLS.length).setNumberFormat('@');
  return sh;
}
function avFilas_() {
  var sh = avHoja_(), n = sh.getLastRow() - 1; if (n < 1) return [];
  return sh.getRange(2, 1, n, AV_COLS.length).getValues().map(function (r) { var o = {}; AV_COLS.forEach(function (c, i) { o[c] = String(r[i]); }); return o; });
}
function avIds_() { var o = {}; avFilas_().forEach(function (a) { o[a.id] = 1; }); return o; }
function avGuarda_(l) {
  if (!l.length) return 0;
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var ya = avIds_(), sh = avHoja_();
    l = l.filter(function (a) { if (ya[a.id]) return false; ya[a.id] = 1; return true; });
    if (!l.length) return 0;
    var ini = sh.getLastRow() + 1, faltan = ini + l.length - 1 - sh.getMaxRows();
    if (faltan > 0) sh.insertRowsAfter(sh.getMaxRows(), faltan);
    sh.getRange(ini, 1, l.length, AV_COLS.length).setNumberFormat('@').setValues(l.map(function (a) {
      // un texto que empieza con = + - @ no debe leerse como fórmula
      return AV_COLS.map(function (c) { var v = a[c] === undefined ? '' : String(a[c]); return /^[=+@-]/.test(v) ? ' ' + v : v; });
    }));
    SpreadsheetApp.flush();
    return l.length;
  } finally { lock.releaseLock(); }
}
function avPendientes_() {
  return avFilas_().filter(function (a) { return a.estado === 'nuevo' || a.estado === 'no_reconocido'; }).slice(-200).map(function (a) {
    a.monto = Number(a.monto) || 0; a.meses = Number(a.meses) || 0; a.concepto = a.concepto.trim();
    if (!a.tipo) a.estado = 'no_reconocido'; // por si se deshizo un descarte
    return a;
  });
}
// La app avisa qué hizo con cada aviso: registrado, descartado o, si se deshizo, nuevo
function avResuelve_(l) {
  if (!l.length) return;
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    var sh = avHoja_(), pos = {}, c = AV_COLS.indexOf('estado') + 1;
    avFilas_().forEach(function (a, i) { pos[a.id] = i + 2; });
    l.forEach(function (r) {
      if (pos[r.id] && /^(nuevo|registrado|descartado)$/.test(r.estado)) sh.getRange(pos[r.id], c, 1, 2).setValues([[r.estado, String(r.movId || '')]]);
    });
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
}
function avQuitaActivador_() { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'revisarCorreos') ScriptApp.deleteTrigger(t); }); }
