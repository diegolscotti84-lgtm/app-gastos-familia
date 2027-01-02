/* Gastos personales: módulo aparte de los gastos comunes (ver Ajustes > GASTOS PERSONALES).
 * - Extracto de ING (PDF, Excel .xlsx o CSV): antes de guardar se muestra cuántos movimientos son nuevos.
 * - Gastos fijos personales y gastos extra personales: solo de esta cuenta.
 * - Listado por categorías con filtros, balance del mes y revisión de transferencias con la cuenta común (solo lectura).
 * Los datos se guardan en localStorage de este dispositivo. No cambia nada de los gastos comunes.
 * Estilo ES5 (var/function), como el resto de la app. */
(function () {
  'use strict';

  var CATS = ['Vivienda', 'Suministros', 'Supermercado', 'Restaurantes y ocio', 'Transporte y coche',
    'Salud', 'Suscripciones', 'Ropa y compras', 'Seguros', 'Préstamos y tarjetas', 'Impuestos', 'Otros'];
  var TYPE_LABEL = { gasto: 'Gasto', ingreso: 'Ingreso', transferencia: 'Transferencia entre cuentas', ignorar: 'Ignorar' };
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
    'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  // Palabras del concepto -> categoría por defecto. Lo que cambies a mano se recuerda para ese comercio.
  var RULES = [
    [/mercadona|carrefour|lidl|aldi|consum|alcampo|supermerc|eroski/, 'Supermercado'],
    [/restaurante|glovo|uber ?eats|just ?eat|cafeter|mcdonald|burger|telepizza|dominos/, 'Restaurantes y ocio'],
    [/repsol|cepsa|galp|gasolin|parking|taxi|cabify|renfe|peaje|telepeaje|ehi |bp /, 'Transporte y coche'],
    [/farmacia|clinica|medic|dentist|optic|hospital/, 'Salud'],
    [/netflix|spotify|hbo|disney|youtube|apple\.com|icloud|prime video|amazon prime/, 'Suscripciones'],
    [/endesa|iberdrola|naturgy|gas natural|canal de isabel|agua|vodafone|movistar|orange|digi|masmovil|yoigo/, 'Suministros'],
    [/seguro|mapfre|sanitas|allianz|axa |generali|planeta/, 'Seguros'],
    [/zara|primark|h&m|decathlon|amazon|el corte|mango|shein|aliexpress/, 'Ropa y compras'],
    [/hipoteca|prestamo|cuota|credito|tarjeta/, 'Préstamos y tarjetas'],
    [/hacienda|agencia tribut|ayuntamiento|ibi |impuesto/, 'Impuestos'],
    [/alquiler|comunidad de propietarios|recibo comunidad/, 'Vivienda']
  ];
  // Categoría de ING (columna CATEGORÍA del extracto) -> las nuestras, si las palabras clave no bastan.
  var ING_CATS = [
    [/supermercado|alimentacion/, 'Supermercado'], [/cafeter|restaurante|ocio/, 'Restaurantes y ocio'],
    [/vehiculo|transporte|gasolina/, 'Transporte y coche'], [/educacion|salud|deporte/, 'Salud'],
    [/suscripcion/, 'Suscripciones'], [/compras|ropa/, 'Ropa y compras'], [/seguro/, 'Seguros']
  ];
  // Un concepto que habla de traspasos con la cuenta común se marca como transferencia entre cuentas.
  var TRANSFER_RE = /traspaso|transferencia.*(comun|pareja|familia|conjunta)|a cuenta comun|desde cuenta comun/;
  var XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';

  var data = null;       // { movements, fixed, extras, rules, uploads }
  var uidKey = 'anon';
  var cur = null;        // mes visible, YYYY-MM
  var tab = 'balance';
  var flash = '';
  var pending = null;    // extracto leído, pendiente de confirmar { name, rows, from, to }
  var lastResult = null; // resultado de la última subida, para mostrarlo
  var catDetail = null;  // categoría abierta en el detalle (emergente)
  var movInfo = null;    // movimiento cuyo origen se ve (emergente)
  var listKind = 'todos';
  var lisEdit = null;    // fila del Listado que se está editando: 'tipo|id'
  var movEdit = null;    // id del movimiento de ING que se está editando (nombre e importe)
  var narEdit = null;    // índice del movimiento de Naranja que se está renombrando
  var listSort = 'cat';        // orden del Listado: 'cat' (por categoría) o 'fecha'
  var listSearchOpen = false;
  var listQuery = '';
  var lisOpen = null;          // fila del Listado desplegada para ver el nombre completo
  var confirmDel = null; // borrado con confirmación dentro de la app: 'nar', 'stmt1' o 'stmt2'
  var listCat = '';
  var revScope = 'mes';  // alcance de "Para revisar": mes, año o todo el histórico
  var extFilter = 'todos'; // Extracto: todos, ingresos o gastos
  var resYear = null;      // Resumen anual: año elegido

  function $(id) { return document.getElementById(id); }
  function lnorm(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function todayIso() { var d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function monthLabel(ym) { var p = ym.split('-'); return MESES[parseInt(p[1], 10) - 1] + ' ' + p[0]; }
  function shiftMonth(ym, d) {
    var p = ym.split('-');
    var n = parseInt(p[0], 10) * 12 + parseInt(p[1], 10) - 1 + d;
    return Math.floor(n / 12) + '-' + p2(n % 12 + 1);
  }
  function isoToEs(iso) { var p = String(iso).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; }
  function eur(c) { return GF.formatCents(c); }
  function uid() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function norm(t) {
    var s = String(t || '').toLowerCase();
    if (typeof s.normalize === 'function') s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return s.replace(/\s+/g, ' ').trim();
  }
  // Clave de comercio: primeras 3 palabras con letras (para recordar categorías).
  function normKey(t) {
    return norm(t).replace(/[^a-z ]+/g, ' ').split(' ').filter(function (w) { return w.length > 2; }).slice(0, 3).join(' ');
  }
  function say(msg, isErr) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast show' + (isErr ? ' error' : '');
    clearTimeout(say.timer);
    say.timer = setTimeout(function () { t.className = 'toast'; }, 3500);
  }

  // ---------- datos (solo en este dispositivo) ----------
  function storeKey() { return 'gf_personal_v1_' + uidKey; }
  function emptyData() { return { movements: [], fixed: [], extras: [], rules: {}, uploads: [], naranja: [] }; }
  // Las comisiones ("Cobro por comisión…") son siempre un gasto; algunos PDF antiguos las imprimen sin el signo menos.
  function fixSign(concept, cents) {
    return /^cobro por comision/.test(norm(concept)) && cents > 0 ? -cents : cents;
  }
  function load() {
    try {
      var r = JSON.parse(localStorage.getItem(storeKey()) || 'null');
      if (r && typeof r === 'object') {
        var d = Object.assign(emptyData(), r);
        // Corrige movimientos ya guardados con una comisión en positivo.
        (d.movements || []).forEach(function (m) {
          var c = fixSign(m.concept, m.cents);
          if (c !== m.cents) { m.cents = c; m.type = 'gasto'; }
          // Un gasto retenido aún no está descontado: cuenta en el mes actual, no en el de su fecha.
          if (m.pending && m.date.slice(0, 7) < todayIso().slice(0, 7)) m.date = todayIso();
        });
        return d;
      }
    } catch (e) { /* datos corruptos: empieza vacío */ }
    return emptyData();
  }
  function save() {
    try { localStorage.setItem(storeKey(), JSON.stringify(data)); }
    catch (e) { say('No se pudo guardar en este dispositivo.', true); }
  }

  // ---------- clasificación ----------
  function guessCategory(concept) {
    var n = norm(concept);
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(n)) return RULES[i][1];
    return 'Otros';
  }
  // Subcategoría según el tipo de negocio del comercio, para cuando ING solo dice "(otros)" o no dice nada.
  var SUB_RULES = [
    [/linea directa|mapfre|sanitas|allianz|axa |generali|seguro/, 'Seguros'],
    [/alquiler de coche|enterprise rent|rent a car|meetcars|carsharing|cabify|taxi|uber(?! ?eats)|renfe|metro|bus |emel/, 'Transporte y taxi'],
    [/parking|park-o|bkt-mad|telpark|easypark|ora parque|estacionamiento|placegar|movilidad acm|aparcamiento/, 'Parking'],
    [/repsol|cepsa|cedipsa|galp|plenoil|gasolin|carburante|\bbp\b|shell/, 'Gasolina'],
    [/estanco|tabac/, 'Tabaco y estanco'],
    [/playstation|steam|xbox|nintendo/, 'Videojuegos'],
    [/ray ban|vision company|optic/, 'Óptica'],
    [/trenes\.com|renfe|ouigo|iryo|alsa|flixbus/, 'Transporte público'],
    [/cur energia|energia|energy/, 'Suministros y teléfono'],
    [/traspaso interno/, 'Traspasos internos'],
    [/autopista|peaje|telepeaje|elvis/, 'Peajes'],
    [/talleres|argamotor|taller|rocal automocion|itv|suzuki/, 'Taller y coche'],
    [/mercadona|carrefour|lidl|aldi|consum|alcampo|eroski|supermerc/, 'Supermercado'],
    [/yelmo|kinepolis|cinesa|cines|cine |cinemas|multicines|cinema/, 'Cine'],
    [/tagliatella|vips|foster|100 montaditos|rodilla|burger king|kfc|starbucks|100 montaditos|goiko|nh |trattoria|pizzeria|sushi|kebab|wok|domino|rodizio|taco|pans|bocatta|panini|areas madrid|areas /, 'Restaurantes y bares'],
    [/restaurante|asador|cafeter|bar |bistro|taberna|pizza|burger|mcdonald|telepizza|dominos|glovo|just ?eat|uber ?eats|circo massimo|ottaviano|bakery|panader|doca|gate gourmet|dulce/, 'Restaurantes y bares'],
    [/amazon|amzn|aliexpress|alipay/, 'Compras online'],
    [/netflix|spotify|hbo|disney|youtube|icloud|apple\.com|prime video|amazon prime/, 'Suscripciones'],
    [/kiabi|zara|primark|h&m|mango|shein|el corte|decathlon|leroy|primor|perfumeria|sephora|dufry/, 'Tiendas y ropa'],
    [/karting|10k|sportograf|running|motocross|motor|gimnasio|padel|cine|teatro|museo|entradas|eventos|sports|avaibook/, 'Ocio y deporte'],
    [/motorpress|libro|prensa|revista/, 'Libros y prensa'],
    [/hotel|airbnb|booking|ryanair|vueling|iberia|aeropuerto|airport|avolta|alliance vending|terme|basilica|porta angelica|vila seca|palmas|marbella|sofia/, 'Viajes'],
    [/farmacia|optic|gabinete|clinica|medic|dentist|hospital/, 'Salud'],
    [/iberdrola|endesa|naturgy|canal isabel|vodafone|movistar|orange|digi|masmovil|yoigo|telefon/, 'Suministros y teléfono']
  ];
  function subGuess(concept) {
    var n = norm(concept);
    for (var i = 0; i < SUB_RULES.length; i++) if (SUB_RULES[i][0].test(n)) return SUB_RULES[i][1];
    return null;
  }
  function subFor(m) {
    var generic = !m.sub || /\(otros\)$|^Otros gastos$|^Cargo en cuenta$/.test(m.sub);
    if (!generic) return m.sub;
    return subGuess(m.concept) || 'Sin identificar';
  }
  // Categorías principales de ING: en el PDF la subcategoría va justo detrás.
  var ING_TOP = ['Compras', 'Ocio y viajes', 'Alimentación', 'Vehículo y transporte', 'Educación y salud',
    'Otros gastos', 'Otros ingresos', 'Vivienda', 'Hogar', 'Ingresos', 'Salud', 'Viajes'];
  function subOf(raw) {
    var t = String(raw || '').trim();
    for (var i = 0; i < ING_TOP.length; i++) {
      if (t.indexOf(ING_TOP[i]) === 0) return t.slice(ING_TOP[i].length).trim();
    }
    return t;
  }
  function ingCategory(c) {
    var n = norm(c);
    for (var i = 0; i < ING_CATS.length; i++) if (ING_CATS[i][0].test(n)) return ING_CATS[i][1];
    return null;
  }
  // Por signo: todo lo que sale de la cuenta es gasto (también traspasos a cuentas nómina u otras),
  // todo lo que entra es ingreso. Las transferencias entre cuentas solo se marcan a mano.
  function classify(concept, cents, ingCat) {
    var k = normKey(concept);
    var type = cents >= 0 ? 'ingreso' : 'gasto';
    var cat = guessCategory(concept);
    if (cat === 'Otros' && ingCategory(ingCat)) cat = ingCategory(ingCat);
    var r = k && data.rules[k];
    if (r) {
      if (r.type) type = r.type;
      if (r.category) cat = r.category;
    }
    return { type: type, category: cat };
  }
  // Recuerda el cambio para este comercio y lo aplica a sus movimientos ya guardados.
  function learn(m, patch) {
    var k = normKey(m.concept);
    if (!k) return;
    data.rules[k] = Object.assign({}, data.rules[k] || {}, patch);
    data.movements.forEach(function (x) {
      if (normKey(x.concept) === k) Object.assign(x, patch);
    });
  }

  // ---------- lectura de extractos ----------
  function splitLine(line, d) {
    var out = [], cur2 = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (ch === '"') {
        if (q && line.charAt(i + 1) === '"') { cur2 += '"'; i++; } else { q = !q; }
      } else if (ch === d && !q) {
        out.push(cur2); cur2 = '';
      } else {
        cur2 += ch;
      }
    }
    out.push(cur2);
    return out.map(function (s) { return s.trim(); });
  }
  // Orden de una fecha dd/mm/aaaa o mm/dd/aa: se mira todo el archivo (el Excel de ING viene como mm/dd/aa).
  function detectOrder(strs) {
    var mdy = 0, dmy = 0;
    strs.forEach(function (s) {
      var m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-]\d{2,4}$/.exec(String(s).trim());
      if (!m) return;
      if (parseInt(m[1], 10) > 12) dmy++;
      if (parseInt(m[2], 10) > 12) mdy++;
    });
    return mdy > dmy ? 'mdy' : 'dmy';
  }
  function parseDate(s, order) {
    s = String(s || '').trim();
    var m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/.exec(s);
    if (m) {
      var a = parseInt(m[1], 10), b = parseInt(m[2], 10);
      var y = m[3].length === 2 ? '20' + m[3] : m[3];
      var d = order === 'mdy' ? b : a, mo = order === 'mdy' ? a : b;
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
      return y + '-' + p2(mo) + '-' + p2(d);
    }
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    return m ? m[0] : null;
  }
  // "-1.234,56 €" (Excel español) o "-2,795.97" (ING) -> céntimos. El último separador es el decimal.
  function parseCents(s) {
    s = String(s || '').replace(/[€\s]/g, '').replace(/EUR/i, '');
    if (!s) return null;
    var lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc >= 0 && ld >= 0) {
      s = ld > lc ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    } else if (lc >= 0) {
      s = s.replace(',', '.');
    }
    if (!/^[-+]?\d+(\.\d+)?$/.test(s)) return null;
    return Math.round(parseFloat(s) * 100);
  }
  function parseStatement(text) {
    var lines = text.replace(/\r/g, '').split('\n').filter(function (l) { return l.trim() !== ''; });
    var hdr = -1, d = ';';
    for (var i = 0; i < Math.min(lines.length, 40); i++) {
      var low = norm(lines[i]);
      if (/importe/.test(low) && /(concepto|descripcion|fecha|f\. ?valor)/.test(low)) {
        hdr = i;
        var best = -1;
        [';', '\t', ','].forEach(function (x) {
          var c = lines[i].split(x).length;
          if (c > best) { best = c; d = x; }
        });
        break;
      }
    }
    if (hdr < 0) return { error: 'No encuentro las columnas de fecha, concepto e importe. Sube el extracto de ING tal cual.' };
    var cols = splitLine(lines[hdr], d).map(norm);
    function col(re) { for (var j = 0; j < cols.length; j++) if (re.test(cols[j])) return j; return -1; }
    var iD = col(/fecha|f\. ?valor/), iC = col(/concepto|descripcion/), iA = col(/importe/), iB = col(/saldo/), iK = col(/categoria/);
    var iSb = col(/subcategoria/);
    if (iD < 0 || iA < 0) return { error: 'No encuentro la fecha o el importe en el archivo.' };
    var raw = [];
    for (var k = hdr + 1; k < lines.length; k++) {
      var p = splitLine(lines[k], d);
      raw.push({ p: p, ds: p[iD], cents: parseCents(p[iA]) });
    }
    var order = detectOrder(raw.map(function (r) { return r.ds; }));
    var rows = [];
    raw.forEach(function (r) {
      var date = parseDate(r.ds, order);
      if (!date || r.cents === null) return;
      rows.push({
        date: date,
        concept: iC >= 0 ? (r.p[iC] || '') : '',
        cents: r.cents,
        balance: iB >= 0 ? parseCents(r.p[iB]) : null,
        cat: iK >= 0 ? (r.p[iK] || '') : '',
        sub: iSb >= 0 ? (r.p[iSb] || '') : ''
      });
    });
    return { rows: rows };
  }
  function readAs(file, enc, cb) {
    var reader = new FileReader();
    reader.onload = function () { cb(reader.result); };
    reader.onerror = function () { say('No se pudo leer el archivo.', true); };
    if (enc) reader.readAsText(file, enc); else reader.readAsText(file);
  }
  // Excel de ING: la librería se carga solo la primera vez que se usa.
  function loadXlsxLib(cb) {
    if (window.XLSX) return cb();
    var s = document.createElement('script');
    s.src = XLSX_URL;
    s.onload = function () { cb(); };
    s.onerror = function () { say('No se pudo cargar el lector de Excel. Revisa la conexión.', true); };
    document.body.appendChild(s);
  }
  function xlsxToCsv(buf) {
    var wb = window.XLSX.read(buf, { type: 'array' });
    return window.XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]], { FS: ';' });
  }
  // Lee un archivo (PDF, Excel, CSV o TXT) y devuelve sus movimientos con cb(error, rows).
  function readRows(f, cb) {
    var name = String(f.name || ''), low = name.toLowerCase();
    if (/\.pdf$/.test(low)) {
      if (!window.GFCommon || typeof GFCommon.readPdf !== 'function') { cb(new Error('No puedo leer el PDF ahora. Recarga la app.')); return; }
      GFCommon.readPdf(f).then(function (rows) {
        cb(null, rows.filter(function (x) { return !/^saldo/i.test(String(x.concept || '').trim()); })
          .map(function (x) { return { date: x.date, concept: cleanConcept(x.concept), raw: String(x.concept || ''), cents: x.cents, balance: null, cat: x.cat || '', sub: subOf(x.cat) }; }));
      }).catch(function (e) { cb(new Error('No pude leer el PDF: ' + (e && e.message ? e.message : 'error'))); });
      return;
    }
    if (/\.xlsx?$/.test(low)) {
      var r2 = new FileReader();
      r2.onload = function () {
        loadXlsxLib(function () {
          try {
            var res = parseStatement(xlsxToCsv(r2.result));
            if (res.error) cb(new Error(res.error)); else cb(null, res.rows);
          } catch (e) { cb(new Error('No pude leer el Excel. Prueba a guardarlo como CSV.')); }
        });
      };
      r2.readAsArrayBuffer(f);
      return;
    }
    readAs(f, null, function (txt) {
      // Si el archivo no es UTF-8 (algunos CSV vienen en Windows-1252), se vuelve a leer.
      var go = function (t) { var res = parseStatement(t); if (res.error) cb(new Error(res.error)); else cb(null, res.rows); };
      if (txt.indexOf('\uFFFD') >= 0) readAs(f, 'windows-1252', go); else go(txt);
    });
  }
  // Une varios archivos: si dos se solapan (mismo día, importe y texto), la línea se cuenta una sola vez.
  function mergeFiles(list) {
    var out = [], seen = {};
    list.forEach(function (fl) {
      var inFile = {};
      fl.rows.forEach(function (r) {
        var k = r.date + '|' + r.cents + '|' + norm(r.concept).slice(0, 60);
        inFile[k] = (inFile[k] || 0) + 1;
        if (inFile[k] > (seen[k] || 0)) out.push(r);
      });
      Object.keys(inFile).forEach(function (k) { seen[k] = Math.max(seen[k] || 0, inFile[k]); });
    });
    return out;
  }
  // Varios archivos a la vez: se leen en orden y se muestra una sola vista previa.
  function onFile(input) {
    var files = Array.prototype.slice.call(input.files || []);
    input.value = '';
    if (!files.length) return;
    var list = [], idx = 0;
    function next() {
      if (idx >= files.length) {
        var rows = mergeFiles(list);
        var name = list.length === 1 ? list[0].name : list.length + ' archivos: ' + list.map(function (x) { return x.name; }).join(', ');
        preview(name, rows);
        return;
      }
      var f = files[idx++];
      say(files.length > 1 ? 'Leyendo ' + idx + ' de ' + files.length + '…' : 'Leyendo…');
      readRows(f, function (err, rows) {
        if (err) { say(err.message, true); return; }
        rows.forEach(function (r) { r.src = String(f.name || ''); if (r.raw === undefined) r.raw = r.concept; });
        list.push({ name: String(f.name || ''), rows: rows });
        next();
      });
    }
    next();
  }
  function previewText(name, txt) {
    var res = parseStatement(txt);
    if (res.error) { say(res.error, true); return; }
    preview(name, res.rows);
  }
  // Antes de guardar: muestra cuántos movimientos son nuevos y espera a que confirmes.
  function preview(name, rows) {
    if (!rows.length) { say('No encuentro movimientos en el archivo.', true); return; }
    rows.forEach(function (r) { r.cents = fixSign(r.concept, r.cents); });
    var dates = rows.map(function (r) { return r.date; }).sort();
    pending = { name: name, rows: rows, from: dates[0], to: dates[dates.length - 1] };
    render();
  }
  // Clave de cada movimiento: fecha, importe y concepto, más el número de repetición dentro del archivo
  // (dos cargos iguales el mismo día cuentan los dos; al volver a subir el mismo archivo, no se duplican).
  // Versiones anteriores guardaron la clave sin número: la primera repetición se sigue reconociendo así.
  // Se compara el principio del concepto (12 letras): así el PDF y el Excel del mismo extracto coinciden.
  function rowKeys(rows) {
    var seen = {};
    return rows.map(function (r) {
      var base = r.date + '|' + r.cents + '|' + norm(r.concept).slice(0, 12);
      var base60 = r.date + '|' + r.cents + '|' + norm(r.concept).slice(0, 60);
      seen[base] = (seen[base] || 0) + 1;
      return { key: base + '#' + seen[base], base: base, base60: base60, n: seen[base] };
    });
  }
  function haveMap() {
    var have = {};
    data.movements.forEach(function (m) { have[m.key] = true; });
    return have;
  }
  // Quita el pie y la cabecera que el PDF pega al concepto (páginas, textos legales, saldo final).
  function cleanConcept(c) {
    var t = String(c || '');
    var cut = t.search(/P[áa]gina \d+ de|CRT MOV|ING BANK NV|Reciba un cordial|Saldo final|Fecha operaci|Movimientos:|Certificado de/i);
    if (cut > 0) t = t.slice(0, cut);
    return t.replace(/\s+/g, ' ').trim();
  }
  // Nombre reducido para comparar: sin verbos del banco, códigos, países ni signos (Pago en X = Pago X = X).
  var CANON_STOP = { pago:1, en:1, transferencia:1, traspaso:1, bizum:1, emitida:1, emitido:1, recibida:1, recibido:1,
    a:1, de:1, del:1, la:1, el:1, luxembourg:1, lu:1, es:1, esp:1, espagne:1 };
  function canon(t) {
    return norm(t).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(function (w) {
      return w && !/\d/.test(w) && w.length > 1 && !CANON_STOP[w];
    }).join(' ');
  }
  // Parecido entre dos textos de 0 a 1. Sin nombre en uno de los dos (p. ej. Bizum sin persona) basta importe y fecha.
  // Códigos de pedido (p. ej. Amazon.es*BM7OY9BH5): si dos textos tienen códigos distintos son compras distintas.
  function codesOf(t) {
    var m = String(t || '').toUpperCase().match(/[A-Z0-9]{7,}/g) || [];
    return m.filter(function (w) { return /[A-Z]/.test(w) && /\d/.test(w); });
  }
  function similar(a, b) {
    var ca = codesOf(a), cb = codesOf(b);
    if (ca.length && cb.length && !ca.some(function (x) { return cb.indexOf(x) >= 0; })) return 0;
    var A = canon(a), B = canon(b);
    // Sin nombre en uno de los dos solo se empareja si ambos son Bizum (mismo importe y fecha).
    if (!A || !B) return (/bizum/i.test(String(a)) && /bizum/i.test(String(b))) ? 0.6 : 0;
    if (A === B) return 1;
    function grams(x) { var g = {}, n = 0; for (var i = 0; i < x.length - 1; i++) { var q = x.substr(i, 2); g[q] = (g[q] || 0) + 1; n++; } return { g: g, n: n }; }
    var GA = grams(A), GB = grams(B), common = 0;
    Object.keys(GA.g).forEach(function (q) { if (GB.g[q]) common += Math.min(GA.g[q], GB.g[q]); });
    var dice = (GA.n + GB.n) ? (2 * common) / (GA.n + GB.n) : 0;
    // Si uno es parte del otro (MERCADONA dentro de MERCADONA VALDELARCIPRESTA…), cuenta como parecido.
    var short = Math.min(GA.n, GB.n), cont = short >= 6 ? common / short : 0;
    return Math.max(dice, cont * 0.9);
  }
  // Para cada línea del archivo: 'exacto', 'parecido' (mismo importe, fecha cercana y texto casi igual) o null.
  // Cada movimiento guardado sirve para una sola línea.
  function presentMap(rows) {
    var have = haveMap(), keys = rowKeys(rows), res = [], used = {}, who = [];
    keys.forEach(function (k, i) {
      if (isPresent(have, k)) {
        res[i] = 'exacto'; used[k.key] = true; used[k.base] = true;
        who[i] = data.movements.filter(function (m) { return m.key === k.key; })[0] ||
          (k.n === 1 ? data.movements.filter(function (m) { return m.key === k.base || m.key === k.base60; })[0] : null);
      }
    });
    rows.forEach(function (r, i) {
      if (res[i]) return;
      var best = null, bestS = 0.6;
      data.movements.forEach(function (m) {
        if (used[m.key] || m.cents !== r.cents || m.pending) return;
        if (Math.abs(dayDiff(m.date, r.date)) > 3) return;
        var sc = similar(m.concept, r.concept);
        if (sc >= bestS) { bestS = sc; best = m; }
      });
      if (best) { used[best.key] = true; res[i] = 'parecido'; who[i] = best; }
    });
    res.who = who;
    return res;
  }
  function isPresent(have, k) { return !!(have[k.key] || (k.n === 1 && (have[k.base] || have[k.base60]))); }
  function countNew(rows) {
    var pm = presentMap(rows), n = 0;
    rows.forEach(function (r, i) { if (!pm[i]) n++; });
    return n;
  }
  // Nuevo movimiento con la misma fecha e importe que otro ya guardado, pero con otro texto: se marca en rojo para verificar.
  // Solo cuenta si el guardado ya no aparece en el archivo nuevo (así los Bizum distintos del mismo día no salen en rojo).
  function sameAmountDay(r, fileSet) {
    return data.movements.filter(function (m) {
      return m.date === r.date && m.cents === r.cents && norm(m.concept) !== norm(r.concept) &&
        !fileSet[m.date + '|' + m.cents + '|' + norm(m.concept).slice(0, 60)];
    });
  }
  function fileSetOf(rows) {
    var set = {};
    rows.forEach(function (r) { set[r.date + '|' + r.cents + '|' + norm(r.concept).slice(0, 60)] = true; });
    return set;
  }
  function countSimilar(rows) {
    return presentMap(rows).filter(function (x) { return x === 'parecido'; }).length;
  }
  function countSuspect(rows) {
    var pm = presentMap(rows), n = 0, fset = fileSetOf(rows);
    rows.forEach(function (r, i) {
      if (!pm[i] && sameAmountDay(r, fset).length) n++;
    });
    return n;
  }
  // Guarda de qué archivo y con qué texto original viene un movimiento (sin repetir el mismo archivo).
  function addSource(m, r) {
    m.sources = m.sources || [];
    var f = r.src || '', raw = r.raw !== undefined ? r.raw : r.concept;
    if (!m.sources.some(function (x) { return x.file === f && x.raw === raw; })) m.sources.push({ file: f, raw: raw });
  }
  function importRows(rows) {
    var added = 0, skipped = 0, alerts = 0, reconciled = 0, fset = fileSetOf(rows);
    var present = presentMap(rows), keys = rowKeys(rows);
    rows.forEach(function (r, i) {
      var k = keys[i];
      if (present[i]) {
        skipped++;
        var wm = present.who ? present.who[i] : null;
        if (wm) addSource(wm, r);
        if (wm && !wm.reviewed && present[i] === 'parecido' && canon(wm.concept) !== canon(r.concept)) { wm.review = true; wm.reviewNote = r.concept; }
        return;
      }
      // Si había un gasto retenido con el mismo importe y fecha cercana, este es su cargo real: se sustituye.
      var pi = -1;
      for (var j = 0; j < data.movements.length; j++) {
        var pm = data.movements[j];
        if (pm.pending && pm.cents === r.cents && Math.abs(dayDiff(pm.date, r.date)) <= 7) { pi = j; break; }
      }
      if (pi >= 0) { data.movements.splice(pi, 1); reconciled++; }
      var c = classify(r.concept, r.cents, r.cat);
      var sus = sameAmountDay(r, fset);
      if (sus.length) alerts++;
      var newM = { id: k.key, key: k.key, date: r.date, concept: r.concept, cents: r.cents,
        balance: r.balance, ord: i, type: c.type, category: c.category, sub: r.sub || '',
        alert: sus.length > 0, alertOf: sus.length ? sus[0].concept : '' };
      addSource(newM, r);
      data.movements.push(newM);
      added++;
    });
    return { added: added, skipped: skipped, alerts: alerts, reconciled: reconciled };
  }
  // Saldo del banco: el SALDO de la última fila del extracto hasta esa fecha (ING lista lo más nuevo primero).
  function bankAt(limitIso) {
    var best = null;
    data.movements.forEach(function (m) {
      if (m.balance === null || m.balance === undefined || m.date > limitIso) return;
      if (!best || m.date > best.date || (m.date === best.date && (m.ord !== undefined ? m.ord : 1e9) < (best.ord !== undefined ? best.ord : 1e9))) best = m;
    });
    return best;
  }
  function confirmUpload() {
    if (!pending) return;
    var p = pending;
    pending = null;
    var r = importRows(p.rows);
    var up = { name: p.name, at: todayIso(), lines: p.rows.length, added: r.added, skipped: r.skipped, alerts: r.alerts, reconciled: r.reconciled, from: p.from, to: p.to };
    data.uploads = (data.uploads || []).concat([up]);
    save();
    cur = p.to.slice(0, 7);
    lastResult = up;
    render();
  }
  function cancelUpload() { pending = null; render(); }

  // ---------- cálculos del mes ----------
  function movsOf(ym) {
    return data.movements.filter(function (m) { return m.date.slice(0, 7) === ym; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }
  function extrasOf(ym) { return data.extras.filter(function (e) { return e.date.slice(0, 7) === ym; }); }
  // Fijos activos en el mes. Si el extracto tiene un cargo que contiene el texto del fijo, cuenta ese cargo (no se duplica).
  function fixedStatus(ym) {
    var gastos = movsOf(ym).filter(function (m) { return m.type === 'gasto'; });
    var used = {};
    return data.fixed.filter(function (f) { return f.start <= ym; }).map(function (f) {
      var needle = norm(f.match || f.name);
      var hit = null;
      for (var i = 0; i < gastos.length; i++) {
        if (!used[gastos[i].id] && needle && norm(gastos[i].concept).indexOf(needle) >= 0) {
          hit = gastos[i]; used[hit.id] = true; break;
        }
      }
      return { f: f, hit: hit, cents: hit ? -hit.cents : f.cents };
    });
  }
  function summary(ym) {
    var movs = movsOf(ym).filter(function (m) { return m.type !== 'ignorar'; });
    var fs = fixedStatus(ym);
    var matched = {};
    fs.forEach(function (x) { if (x.hit) matched[x.hit.id] = true; });
    var ingresos = 0, gastosSt = 0, transf = 0, byCat = {};
    function addCat(c, v) { var k = c || 'Otros'; byCat[k] = (byCat[k] || 0) + v; }
    movs.forEach(function (m) {
      if (m.type === 'ingreso') ingresos += m.cents;
      else if (m.type === 'transferencia') transf += m.cents;
      else if (m.type === 'gasto' && !matched[m.id]) { gastosSt += -m.cents; addCat(m.category, -m.cents); }
    });
    var fijos = 0;
    fs.forEach(function (x) { fijos += x.cents; addCat(x.f.category, x.cents); });
    var ext = extrasOf(ym);
    var extras = 0;
    ext.forEach(function (e) { extras += e.cents; addCat(e.category, e.cents); });
    var gastos = gastosSt + fijos + extras;
    return { movs: movs, fs: fs, ext: ext, matched: matched, ingresos: ingresos, gastos: gastos, fijos: fijos,
      extras: extras, transf: transf, saldo: ingresos - gastos, byCat: byCat };
  }
  // Todos los gastos de una categoría en el mes, con su subcategoría (para el detalle).
  function catItems(ym, cat) {
    var s = summary(ym), out = [];
    s.movs.forEach(function (m) {
      if (m.type !== 'gasto' || s.matched[m.id]) return;
      if ((m.category || 'Otros') !== cat) return;
      out.push({ sub: subFor(m), name: m.concept, date: m.date, cents: -m.cents });
    });
    s.fs.forEach(function (x) {
      if ((x.f.category || 'Otros') === cat) out.push({ sub: 'Fijo', name: x.f.name, date: x.hit ? x.hit.date : '', cents: x.cents });
    });
    s.ext.forEach(function (e) {
      if ((e.category || 'Otros') === cat) out.push({ sub: 'Extra', name: e.desc, date: e.date, cents: e.cents });
    });
    return out;
  }
  function catDetailHtml(cat) {
    var items = catItems(cur, cat);
    var total = items.reduce(function (t, x) { return t + x.cents; }, 0);
    var groups = {};
    items.forEach(function (x) { (groups[x.sub] = groups[x.sub] || []).push(x); });
    var html = '<div class="pers-modal-box pers-detail"><h3>' + esc(cat) + '</h3>' +
      '<p class="muted">' + esc(monthLabel(cur)) + ' · ' + items.length + ' gastos · total <b class="neg">' + eur(total) + '</b></p>';
    html += Object.keys(groups).map(function (k) {
      return { k: k, rows: groups[k], sum: groups[k].reduce(function (t, x) { return t + x.cents; }, 0) };
    }).sort(function (a, b) { return b.sum - a.sum; }).map(function (g) {
      return '<h4>' + esc(g.k) + ' <small class="muted">' + eur(g.sum) + '</small></h4><ul class="pers-list">' +
        g.rows.sort(function (a, b) { return (a.date || '') < (b.date || '') ? -1 : 1; }).map(function (x) {
          return '<li><span>' + esc(x.name) + '<br><small class="muted">' + esc(isoToEs(x.date)) + '</small></span><b class="neg">' + eur(x.cents) + '</b></li>';
        }).join('') + '</ul>';
    }).join('');
    html += '<div class="item-actions"><button type="button" class="btn primary" data-pact="cat-close">Cerrar</button></div></div>';
    return html;
  }

  // Mismo movimiento con el nombre cortado o ampliado (el PDF corta el texto): el comienzo de uno es el del otro.
  function sameByPrefix(m) {
    if (!m.review || !m.reviewNote) return false;
    var a = canon(m.concept), b = canon(m.reviewNote);
    // Bizum sin nombre en el extracto ("Transferencia BIZUM recibida") es el mismo Bizum que el guardado con nombre.
    if (!a || !b) return /bizum/i.test(String(m.concept)) && /bizum/i.test(String(m.reviewNote));
    var short = a.length <= b.length ? a : b;
    if (short.length < 5) return false;
    return a.indexOf(b) === 0 || b.indexOf(a) === 0;
  }
  function revisarHtml() {
    var list = data.movements.filter(revMatch).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    var autoN = list.filter(sameByPrefix).length;
    var scopeName = revScope === 'mes' ? monthLabel(cur) : revScope === 'ano' ? 'el año ' + cur.slice(0, 4) : 'todo el histórico';
    var html = '<div class="card pers-card pers-filters">' +
      '<label>Ver<select data-pchange="lkind">' +
      [['todos', 'Gastos'], ['fijos', 'Fijos'], ['extras', 'Extras'], ['extracto', 'Extracto (sin fijos)'], ['ingresos', 'Ingresos'], ['revisar', 'Para revisar']].map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === listKind ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('') + '</select></label>' +
      '<label>Periodo<select data-pchange="rscope">' +
      [['mes', 'Mes'], ['ano', 'Año'], ['todo', 'Histórico']].map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === revScope ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('') + '</select></label></div>';
    html += '<p class="muted">' + list.length + ' para revisar en ' + esc(scopeName) + '.</p>';
    if (!list.length) return html + '<p class="muted">No hay movimientos para revisar en este periodo.</p>';
    if (autoN) html += '<button type="button" class="btn block pers-card" data-pact="rev-auto">Dejar una línea con el nombre más completo (' + autoN + ')</button>';
    html += '<button type="button" class="btn block pers-card" data-pact="ok-all">Verificar todos (' + list.length + ')</button>';
    html += list.map(function (m) {
      return '<div class="pers-rev">' +
        '<div class="pers-rev-top"><div class="pers-rev-text"><b>' + esc(m.concept) + '</b><br><small class="muted">' + esc(isoToEs(m.date)) + ' · ' +
        esc(m.type === 'gasto' ? (m.category || 'Otros') : 'Ingreso') + '</small>' +
        (m.alert ? '<br><small class="pers-warn">mismo día e importe que "' + esc(m.alertOf) + '"</small>' : '') +
        (m.review && m.reviewNote ? '<br><small class="pers-warn">en el extracto: "' + esc(m.reviewNote) + '"</small>' : '') +
        '</div><b class="' + (m.cents < 0 ? 'neg' : 'pos') + '">' + eur(m.cents) + '</b></div>' +
        '<div class="pers-rev-btns"><button type="button" class="btn" data-pact="info" data-id="' + esc(m.id) + '">Origen</button>' +
        '<button type="button" class="btn danger" data-pact="rev-del" data-id="' + esc(m.id) + '">Borrar</button>' +
        '<button type="button" class="btn primary" data-pact="ok-alert" data-id="' + esc(m.id) + '">Verificado</button></div></div>';
    }).join('');
    return html;
  }
  function dayDiff(a, b) { return (Date.parse(a) - Date.parse(b)) / 86400000; }
  // Movimientos de la cuenta común (solo lectura, vienen de la app ya abierta).
  function commonMovs() {
    var g = window.GFCommon;
    if (!g || typeof g.movements !== 'function') return null;
    return g.movements().filter(function (c) { return !c.member_id; });
  }
  // Cada transferencia del extracto se busca en la cuenta común: mismo importe (en valor absoluto) y ±3 días.
  function reviewTransfers(s) {
    var common = commonMovs();
    var list = s.movs.filter(function (m) { return m.type === 'transferencia'; });
    var used = {};
    return { noLink: common === null, rows: list.map(function (t) {
      var hit = null;
      if (common) {
        common.forEach(function (c) {
          if (hit || used[c.id]) return;
          if (Math.abs(c.amount_cents) !== Math.abs(t.cents)) return;
          if (Math.abs(dayDiff(c.movement_date, t.date)) > 3) return;
          hit = c; used[c.id] = true;
        });
      }
      return { t: t, hit: hit };
    }) };
  }

  var PEN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/></svg>';
  var TRASH_SVG_P = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';

  // ---------- pantallas ----------
  function tile(label, cents, cls) {
    return '<div class="pers-tile"><span>' + esc(label) + '</span><b class="' + cls + '">' + eur(cents) + '</b></div>';
  }
  function catOptions(selected) {
    return CATS.map(function (c) {
      return '<option' + (c === selected ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
  }
  // Saldo en tu banco ahora: último saldo del extracto + gastos/ingresos manuales posteriores (no retenidos).
  function bankNowCents(nowB) {
    var total = nowB ? nowB.balance : 0;
    data.movements.forEach(function (m) {
      if (m.balance !== null && m.balance !== undefined) return;
      if (m.type === 'ignorar' || m.pending) return;
      if (nowB && m.date <= nowB.date) return;
      total += m.cents;
    });
    return total;
  }
  // Saldo disponible ahora: saldo en tu banco menos los gastos retenidos.
  // Solo hay saldo disponible distinto del banco si existe algún retenido.
  function hasPending() {
    return data.movements.some(function (m) { return m.pending && m.type !== 'ignorar'; });
  }
  function availableCents(nowB) {
    var total = bankNowCents(nowB);
    data.movements.forEach(function (m) {
      if (m.pending && m.type !== 'ignorar') total += m.cents;
    });
    return total;
  }
  function balanceHtml() {
    var s = summary(cur);
    if (!s.movs.length && !s.fs.length && !s.ext.length) {
      return '<p class="muted">Todavía no hay datos de ' + esc(monthLabel(cur)) + '. Sube el extracto de ING en la pestaña Extracto, o añade fijos y extras.</p>';
    }
    var nowB = bankAt('9999-12-31'), monB = bankAt(cur + '-31');
    var tileFix = function (label, cents) {
      return '<div class="pers-tile pers-tile-fixed"><span>' + esc(label) + '</span><b class="' + (cents >= 0 ? 'pos' : 'neg') + '">' + eur(cents) + '</b></div>';
    };
    var html = '';
    if (nowB) {
      html += '<div class="pers-tiles pers-tiles-fixed">' +
        tileFix('Saldo en tu banco ahora (' + isoToEs(nowB.date) + ', con tus gastos)', bankNowCents(nowB)) +
        (hasPending() ? tileFix('Saldo disponible ahora (con gastos y retenidos)', availableCents(nowB)) : '') + '</div>';
    }
    var tileGo = function (label, cents, cls, lk) {
      return '<button type="button" class="pers-tile pers-tile-go" data-pact="goto-list" data-lk="' + lk + '"><span>' + esc(label) + '</span><b class="' + cls + '">' + eur(cents) + '</b></button>';
    };
    html += '<div class="pers-tiles pers-tiles-3">' +
      tileGo('Ingresos', s.ingresos, 'pos', 'ingresos') +
      tileGo('Gastos', s.gastos, 'neg', 'todos') +
      tile('Saldo del mes', s.saldo, s.saldo >= 0 ? 'pos' : 'neg') + '</div>';
    if (monB) {
      html += '<div class="pers-tiles">' + tile('Saldo del banco a fin de ' + monthLabel(cur), monB.balance, monB.balance >= 0 ? 'pos' : 'neg') + '</div>';
    }
    if (s.transf) {
      html += '<div class="pers-tiles">' + tile('Transferencias con la cuenta común (neto)', s.transf, s.transf >= 0 ? 'pos' : 'neg') + '</div>';
    }
    html += '<details class="pers-info"><summary>ⓘ Qué significa</summary><p class="muted">Saldo del mes = ingresos menos gastos del mes. Saldo del banco a fin de mes = lo que trae el extracto hasta ese mes. Las transferencias con la cuenta común no cuentan como ingreso ni gasto: solo aparecen aquí si hay alguna.</p></details>';
    var cats = Object.keys(s.byCat).map(function (k) { return { k: k, v: s.byCat[k] }; })
      .filter(function (x) { return x.v > 0; }).sort(function (a, b) { return b.v - a.v; });
    var max = cats.length ? cats[0].v : 1;
    html += '<h3>Gastos por categoría <small class="muted">(pulsa una para ver el detalle)</small></h3>';
    html += cats.length ? cats.map(function (x) {
      var pct = Math.max(2, Math.round(x.v * 100 / max));
      return '<div class="pers-bar" data-pact="catdetail" data-cat="' + esc(x.k) + '"><span>' + esc(x.k) + '</span><div><i style="width:' + pct + '%"></i></div><b>' + eur(x.v) + '</b></div>';
    }).join('') : '<p class="muted">Sin gastos este mes.</p>';
    html += '<h3>Gastos fijos del mes</h3>';
    html += s.fs.length ? '<ul class="pers-list">' + s.fs.map(function (x) {
      return '<li><span>' + esc(x.f.name) + (x.hit ? ' <small class="pers-ok">cargado en el extracto</small>' : ' <small class="muted">previsto</small>') +
        '</span><b>' + eur(x.cents) + '</b></li>';
    }).join('') + '</ul>' : '<p class="muted">No tienes gastos fijos activos en este mes.</p>';
    html += '<h3>Revisión de transferencias con la cuenta común</h3>';
    var rv = reviewTransfers(s);
    if (rv.noLink) {
      html += '<details class="pers-info"><summary>ⓘ Qué significa</summary><p class="muted">No puedo leer la cuenta común ahora. Abre la app con la sesión iniciada y vuelve a entrar aquí.</p></details>';
    } else if (!rv.rows.length) {
      html += '<details class="pers-info"><summary>ⓘ Qué significa</summary><p class="muted">No hay transferencias entre cuentas este mes. Si una sale como gasto o ingreso, cámbiala en Extracto a "Transferencia entre cuentas".</p></details>';
    } else {
      var okN = rv.rows.filter(function (x) { return x.hit; }).length;
      html += '<p class="muted">' + okN + ' de ' + rv.rows.length + ' coinciden con la cuenta común (mismo importe, ±3 días).</p>';
      html += '<ul class="pers-list">' + rv.rows.map(function (x) {
        var t = x.t;
        var st = x.hit
          ? '<small class="pers-ok">Coincide: ' + esc(x.hit.description || 'cuenta común') + ' (' + esc(x.hit.movement_date) + ')</small>'
          : '<small class="pers-warn">No aparece en la cuenta común</small>';
        return '<li><span>' + esc(isoToEs(t.date)) + ' · ' + esc(t.concept) + '<br>' + st + '</span><b class="' + (t.cents >= 0 ? 'pos' : 'neg') + '">' + eur(t.cents) + '</b></li>';
      }).join('') + '</ul>';
    }
    return html;
  }
  function uploadsHtml() {
    var all = data.uploads || [];
    if (!all.length) return '';
    return '<p class="muted">Extractos subidos: ' + all.length + '. Últimos:</p><ul class="pers-list">' +
      all.slice().reverse().slice(0, 5).map(function (u) {
        return '<li><span>' + esc(u.name) + '<br><small class="muted">' + esc(isoToEs(u.from)) + ' a ' + esc(isoToEs(u.to)) +
          ' · ' + u.lines + ' líneas · ' + u.added + ' nuevas</small></span></li>';
      }).join('') + '</ul>';
  }
  function extractoHtml() {
    var movsAll = movsOf(cur);
    var movs = movsAll.filter(function (m) {
      if (extFilter === 'ingresos') return m.type === 'ingreso';
      if (extFilter === 'gastos') return m.type === 'gasto';
      return true;
    });
    var tIn = movsAll.filter(function (m) { return m.type === 'ingreso'; }).reduce(function (t, m) { return t + m.cents; }, 0);
    var tGa = movsAll.filter(function (m) { return m.type === 'gasto'; }).reduce(function (t, m) { return t - m.cents; }, 0);
    var reviewAllN = data.movements.filter(function (m) { return !m.pending && (m.alert || m.review); }).length;
    var reviewMonthN = data.movements.filter(function (m) { return !m.pending && (m.alert || m.review) && m.date.slice(0, 7) === cur; }).length;
    var html = '';
    if (reviewAllN) {
      html += '<button type="button" class="btn block pers-card" data-pact="goto-review">Para revisar: ' + reviewAllN +
        ' en todo el histórico (' + reviewMonthN + ' en este mes). Pulsa para verlos</button>';
    }
    html += '<div class="card pers-card"><h3>Subir extracto de ING</h3>' +
      '<details class="pers-info"><summary>ⓘ Qué significa</summary><p class="muted">Sube el PDF, el Excel (.xlsx) o el CSV de ING tal cual. Antes de guardar te enseño cuántos movimientos son nuevos. Los que ya estén guardados no se duplican.</p></details>' +
      '<input type="file" id="pers-file" multiple accept=".pdf,.xlsx,.xls,.csv,.txt"></div>';
    html += uploadsHtml();
    html += dupHtml();
    if (data.movements.some(function (m) { return !m.pending; })) {
      html += delBtn('stmt1', 'clear-statements', 'Borrar extractos guardados', 'Se borran todos los movimientos de ING importados. Los fijos, extras y retenidos no se tocan.');
    }
    var penList = data.movements.filter(function (m) { return m.pending && m.date.slice(0, 7) === cur; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var penHtml = penList.length ? '<h3>Retenidos de ' + esc(monthLabel(cur)) + ' (' + penList.length + ')</h3>' +
      penList.map(function (m) {
        return '<div class="pers-mov"><div class="pers-mov-top"><div><b>' + esc(m.concept) + '</b><small>' + esc(isoToEs(m.date)) + '</small></div>' +
          '<b class="neg">' + eur(m.cents) + '</b></div>' +
          '<button type="button" class="btn mini" data-pact="pen-done" data-id="' + esc(m.id) + '">Pasar a gasto de hoy</button> ' +
          '<button type="button" class="btn mini danger" data-pact="del-mov" data-id="' + esc(m.id) + '">Quitar</button></div>';
      }).join('') : '';
    html += '<details class="card pers-card pers-collapse"' + (penList.length ? ' open' : '') + '><summary class="btn primary block">Gasto retenido (aún no descontado)' +
      (penList.length ? ' · ' + penList.length + ' este mes' : '') + '</summary>' + penHtml +
      '<form class="form" data-pform="pending">' +
      '<details class="pers-info"><summary>ⓘ Qué significa</summary><p class="muted">Cargos que el banco ya muestra pero aún no están en el extracto. Cuando suba el extracto con el cargo real, este se sustituye.</p></details>' +
      '<label>Fecha<input name="date" type="date" value="' + esc(cur === todayIso().slice(0, 7) ? todayIso() : cur + '-01') + '" required></label>' +
      '<label>Concepto<input name="desc" type="text" maxlength="120" required></label>' +
      '<label>Importe (€)<input name="amount" type="text" inputmode="decimal" placeholder="0,00" required></label>' +
      '<button type="submit" class="btn primary block">Añadir retenido</button></form></details>';
    html += '<h3>Movimientos de ' + esc(monthLabel(cur)) + '</h3>';
    html += '<div class="filters pers-filters"><label>Ver<select data-pchange="efilter">' +
      [['todos', 'Ingresos y gastos'], ['ingresos', 'Solo ingresos'], ['gastos', 'Solo gastos']].map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === extFilter ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('') + '</select></label>' +
      '<p class="muted">Ingresos del mes: <b class="pos">' + eur(tIn) + '</b> · Gastos del mes: <b class="neg">' + eur(tGa) + '</b></p></div>';
    html += '<p class="muted">' + movs.length + ' movimientos</p>';
    if (!movs.length) return html + '<p class="muted">No hay movimientos este mes.</p>';
    html += movs.map(function (m) {
      var id = esc(m.id);
      var typeSel = '<select data-pchange="type" data-id="' + id + '" aria-label="Tipo">' +
        Object.keys(TYPE_LABEL).map(function (k) {
          return '<option value="' + k + '"' + (k === m.type ? ' selected' : '') + '>' + esc(TYPE_LABEL[k]) + '</option>';
        }).join('') + '</select>';
      var catSel = '<select data-pchange="cat" data-id="' + id + '" aria-label="Categoría"' + (m.type === 'gasto' ? '' : ' disabled') + '>' +
        catOptions(m.category) + '</select>';
      var alertHtml = m.alert ? '<div class="pers-alert"><small>Verifica: mismo día e importe que "' + esc(m.alertOf) +
        '". ¿Es el mismo movimiento?</small> <button type="button" class="btn mini" data-pact="ok-alert" data-id="' + id + '">Verificado</button></div>'
        : (m.review ? '<div class="pers-alert"><small>Nombre distinto en el extracto: "' + esc(m.reviewNote) +
        '"</small> <button type="button" class="btn mini" data-pact="ok-alert" data-id="' + id + '">Verificado</button></div>' : '');
      var penTag = m.pending ? ' <small class="pers-warn">retenido</small>' : '';
      var pencilM = ' <button type="button" class="btn mini" data-pact="mov-edit" data-id="' + id + '" aria-label="Editar nombre e importe" title="Editar">✎</button>';
      var movForm = movEdit === m.id ?
        '<form class="form pers-card" data-pform="mov-edit" data-id="' + id + '"><label>Concepto<input name="name" type="text" maxlength="120" value="' + esc(m.concept) + '"></label>' +
        '<label>Importe (€)<input name="amount" type="text" inputmode="decimal" value="' + esc(String(Math.abs(m.cents) / 100).replace('.', ',')) + '"></label>' +
        '<p class="muted">Si no guardas, no cambia nada.</p>' +
        '<button type="submit" class="btn primary block">Guardar cambios</button>' +
        '<button type="button" class="btn block" data-pact="mov-edit-cancel">Cancelar, no cambiar nada</button></form>' : '';
      return '<div class="pers-mov' + (m.alert ? ' pers-mov-red' : (m.review ? ' pers-mov-review' : '')) + '">' + alertHtml + movForm + '<div class="pers-mov-top"><div><b>' + esc(m.concept) + '</b>' + penTag + pencilM + ' <button type="button" class="btn mini" data-pact="info" data-id="' + id + '">Origen</button>' + '<small>' + esc(isoToEs(m.date)) +
        (m.balance !== null && m.balance !== undefined ? ' · saldo ' + eur(m.balance) : '') + '</small></div>' +
        '<b class="' + (m.cents >= 0 ? 'pos' : 'neg') + '">' + eur(m.cents) + '</b></div>' +
        '<div class="pers-mov-sel">' + typeSel + catSel + '</div>' +
        '<button type="button" class="btn mini danger" data-pact="del-mov" data-id="' + id + '">Quitar</button></div>';
    }).join('');
    return html;
  }
  function formFixedHtml() {
    return '<form class="form" data-pform="fixed">' +
      '<h3>Nuevo gasto fijo personal</h3>' +
      '<label>Nombre<input name="name" type="text" maxlength="60" required></label>' +
      '<label>Importe al mes (€)<input name="amount" type="text" inputmode="decimal" placeholder="0,00" required></label>' +
      '<label>Desde el mes<input name="start" type="month" value="' + esc(cur) + '" required></label>' +
      '<label>Texto del extracto que lo identifica (opcional)<input name="match" type="text" maxlength="60" placeholder="Si vacío, usa el nombre"></label>' +
      '<label>Categoría<select name="category">' + catOptions('Otros') + '</select></label>' +
      '<button type="submit" class="btn primary block">Añadir fijo</button></form>';
  }
  function formExtraHtml() {
    var dflt = cur === todayIso().slice(0, 7) ? todayIso() : cur + '-01';
    return '<form class="form" data-pform="extra">' +
      '<h3>Nuevo gasto extra personal</h3>' +
      '<label>Fecha<input name="date" type="date" value="' + esc(dflt) + '" required></label>' +
      '<label>Descripción<input name="desc" type="text" maxlength="120" required></label>' +
      '<label>Importe (€)<input name="amount" type="text" inputmode="decimal" placeholder="0,00" required></label>' +
      '<label>Categoría<select name="category">' + catOptions('Otros') + '</select></label>' +
      '<button type="submit" class="btn primary block">Añadir extra</button></form>';
  }
  // Años con datos (extracto o extras).
  function yearsWithData() {
    var ys = {};
    data.movements.forEach(function (m) { ys[m.date.slice(0, 4)] = true; });
    data.extras.forEach(function (e) { ys[e.date.slice(0, 4)] = true; });
    return Object.keys(ys).sort();
  }
  // Totales de cada mes del año que tiene datos (extracto o extras). Los fijos cuentan solo en esos meses.
  function yearMonths(y) {
    var out = [];
    for (var m = 1; m <= 12; m++) {
      var ym = y + '-' + p2(m);
      if (!movsOf(ym).length && !extrasOf(ym).length) continue;
      var s = summary(ym);
      out.push({ ym: ym, ingresos: s.ingresos, gastos: s.gastos, saldo: s.saldo });
    }
    return out;
  }
  // Traspasos entre tus cuentas de un año (no cuentan en ingresos ni gastos).
  function trOf(y) {
    var out = 0, inn = 0;
    data.movements.forEach(function (m) {
      if (m.type !== 'transferencia' || m.date.slice(0, 4) !== y) return;
      if (m.cents < 0) out += -m.cents; else inn += m.cents;
    });
    return { out: out, inn: inn, net: inn - out };
  }
  function resumenHtml() {
    var ys = yearsWithData();
    if (!ys.length) return '<p class="muted">Todavía no hay datos. Sube un extracto de ING.</p>';
    if (!resYear || ys.indexOf(resYear) < 0) {
      // Por defecto, el último año con al menos 6 meses de datos (así no sale solo enero de un año nuevo).
      resYear = ys[ys.length - 1];
      for (var i = ys.length - 1; i >= 0; i--) if (yearMonths(ys[i]).length >= 6) { resYear = ys[i]; break; }
    }
    var html = '<div class="pers-tabs">' + ys.map(function (y) {
      return '<button type="button" class="pers-tab' + (y === resYear ? ' active' : '') + '" data-pact="year" data-y="' + y + '">' + y + '</button>';
    }).join('') + '</div>';
    var rows = yearMonths(resYear);
    var tIn = 0, tGa = 0;
    html += '<h3>' + esc(resYear) + ', mes a mes</h3><ul class="pers-list">' + rows.map(function (r) {
      tIn += r.ingresos; tGa += r.gastos;
      return '<li><span>' + esc(monthLabel(r.ym)) + '<br><small class="muted">ingresos ' + eur(r.ingresos) + ' · gastos ' + eur(r.gastos) + '</small></span>' +
        '<b class="' + (r.saldo >= 0 ? 'pos' : 'neg') + '">' + eur(r.saldo) + '</b></li>';
    }).join('') + '</ul>';
    var bal = tIn - tGa;
    html += '<div class="pers-tiles">' + tile('Ingresos ' + resYear, tIn, 'pos') + tile('Gastos ' + resYear, tGa, 'neg') +
      tile('Balance ' + resYear, bal, bal >= 0 ? 'pos' : 'neg') +
      '<div class="pers-tile"><span>Meses con datos</span><b>' + rows.length + '</b></div></div>';
    // Tabla pequeña: entrada, salida y balance por año, y una fila con el histórico completo.
    var tIH = 0, tGH = 0;
    var tbl = '<table class="pers-table"><thead><tr><th>Año</th><th>Entrada</th><th>Salida</th><th>Balance</th></tr></thead><tbody>';
    ys.forEach(function (y) {
      var rs = yearMonths(y);
      var a2 = rs.reduce(function (t, r) { return t + r.ingresos; }, 0);
      var b2 = rs.reduce(function (t, r) { return t + r.gastos; }, 0);
      tIH += a2; tGH += b2;
      tbl += '<tr><td>' + esc(y) + '</td><td class="pos">' + eur(a2) + '</td><td class="neg">' + eur(b2) +
        '</td><td class="' + (a2 - b2 >= 0 ? 'pos' : 'neg') + '">' + eur(a2 - b2) + '</td></tr>';
    });
    tbl += '<tr class="pers-table-total"><td>Histórico</td><td class="pos">' + eur(tIH) + '</td><td class="neg">' + eur(tGH) +
      '</td><td class="' + (tIH - tGH >= 0 ? 'pos' : 'neg') + '">' + eur(tIH - tGH) + '</td></tr></tbody></table>';
    var firstD = data.movements.length ? data.movements.map(function (m) { return m.date; }).sort()[0] : '';
    html += '<h3>Todos los años</h3>' + tbl;
    html += '<p class="muted">Histórico desde ' + esc(isoToEs(firstD)) + ' hasta hoy. Los gastos fijos solo cuentan en los meses que tienen extracto o extras.</p>';
    return html;
  }

  // Listado de todos los gastos del mes (fijos, extras y gastos del extracto), por categoría, con filtros.
  // Movimientos a revisar dentro del alcance elegido (mes, año o histórico) y la categoría.
  function revMatch(m) {
    if (!(m.alert || m.review)) return false;
    if (listCat && (m.category || 'Otros') !== listCat) return false;
    if (revScope === 'mes') return m.date.slice(0, 7) === cur;
    if (revScope === 'ano') return m.date.slice(0, 4) === cur.slice(0, 4);
    return true;
  }
  function listadoHtml() {
    if (listKind === 'revisar') return revisarHtml();
    var addMenu = '<details class="pers-card pers-collapse"><summary class="btn primary block">+ Añadir gasto fijo o extra</summary>' +
      formFixedHtml() + formExtraHtml() + '</details>';
    var s = summary(cur);
    var items = [];
    s.fs.forEach(function (x) {
      items.push({ kind: 'fijos', ref: x.f.id, kindLabel: 'Fijo', name: x.f.name, date: x.hit ? x.hit.date : '',
        note: x.hit ? 'cargado en el extracto' : 'previsto', cents: x.cents, cat: x.f.category || 'Otros' });
    });
    s.ext.forEach(function (e) {
      items.push({ kind: 'extras', ref: e.id, kindLabel: 'Extra', name: e.desc, date: e.date, note: '', cents: e.cents, cat: e.category || 'Otros' });
    });
    s.movs.forEach(function (m) {
      if (m.type === 'ingreso') {
        items.push({ kind: 'ingresos', ref: m.id, kindLabel: 'Ingreso', name: m.concept, date: m.date, id: m.id,
          note: '', review: false, cents: m.cents, cat: m.category || 'Otros' });
        return;
      }
      if (m.type !== 'gasto' || s.matched[m.id]) return;
      items.push({ kind: 'extracto', ref: m.id, kindLabel: 'Extracto', name: m.concept, date: m.date, id: m.id,
        note: m.alert || m.review ? 'revisar' : '', review: !!(m.alert || m.review), cents: -m.cents, cat: m.category || 'Otros' });
    });
    var shown = items.filter(function (x) {
      if (listKind === 'revisar') return x.review && (!listCat || x.cat === listCat);
      if (listKind === 'todos') return x.kind !== 'ingresos' && (!listCat || x.cat === listCat);
      return x.kind === listKind && (!listCat || x.cat === listCat);
    });
    if (listQuery) shown = shown.filter(function (x) { return lnorm(x.name).indexOf(lnorm(listQuery)) >= 0; });
    var total = shown.reduce(function (t, x) { return t + x.cents; }, 0);
    var sortBar = '<div class="lis-bar">' +
      '<button type="button" class="btn' + (listSort === 'cat' ? ' primary' : '') + '" data-pact="lis-sort" data-s="cat">Por categoría</button>' +
      '<button type="button" class="btn' + (listSort === 'fecha' ? ' primary' : '') + '" data-pact="lis-sort" data-s="fecha">Por fecha' + (listSort === 'fecha' ? ' ↓' : '') + '</button>' +
      '<label class="lis-search"><input id="lis-q" data-psearch="1" type="search" placeholder="Buscar" aria-label="Buscar gasto" value="' + esc(listQuery) + '">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg></label></div>';
    var html = addMenu + sortBar + '<div class="filters pers-filters">' +
      '<label>Ver<select data-pchange="lkind">' +
      [['todos', 'Gastos'], ['fijos', 'Fijos'], ['extras', 'Extras'], ['extracto', 'Extracto (sin fijos)'], ['ingresos', 'Ingresos'], ['revisar', 'Para revisar']].map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === listKind ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('') + '</select></label>' +
      '<label>Categoría<select data-pchange="lcat"><option value="">Todas</option>' +
      CATS.map(function (c) { return '<option' + (c === listCat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
      '</select></label></div>';
    html += '<p class="muted">' + shown.length + ' gastos · total ' + eur(total) + '</p>';
    if (listKind === 'revisar' && shown.length) {
      html += '<button type="button" class="btn block pers-card" data-pact="ok-all">Verificar todos (' + shown.length + ')</button>';
    }
    if (!shown.length) return html + '<p class="muted">No hay gastos con este filtro en ' + esc(monthLabel(cur)) + '.</p>';
    var groups = {};
    shown.forEach(function (x) { var gk = listSort === 'fecha' ? 'Todos' : x.cat; (groups[gk] = groups[gk] || []).push(x); });
    Object.keys(groups).map(function (k) {
      return { k: k, rows: groups[k], sum: groups[k].reduce(function (t, x) { return t + x.cents; }, 0) };
    }).sort(function (a, b) { return Math.abs(b.sum) - Math.abs(a.sum); }).forEach(function (g) {
      var byDate = function (x, y) { return listSort === 'fecha' ? ((x.date || '') < (y.date || '') ? 1 : -1) : ((x.date || '') < (y.date || '') ? -1 : 1); };
      html += (listSort === 'fecha' ? '' : '<h3 class="cat-head">' + esc(g.k) + ' <small class="muted">(' + eur(Math.abs(g.sum)) + ')</small></h3>') +
        g.rows.sort(byDate).map(function (x) {
          var lk = x.kind + '|' + x.ref, lke = esc(lk);
          if (confirmDel === 'lis|' + lk) {
            return '<div class="gx-row pers-confirm"><p>¿Borrar "' + esc(x.name) + '"?</p>' +
              '<button type="button" class="btn danger" data-pact="lis-del-yes" data-k="' + lke + '">Sí, borrar</button> ' +
              '<button type="button" class="btn" data-pact="del-no">Cancelar</button></div>';
          }
          if (lisEdit === lk) {
            return '<div class="gx-row"><form class="form" data-pform="lis-edit" data-k="' + lke + '">' +
              '<label>Concepto<input name="name" type="text" maxlength="120" value="' + esc(x.name) + '"></label>' +
              '<label>Importe (€)<input name="amount" type="text" inputmode="decimal" value="' + esc(String(Math.abs(x.cents) / 100).replace('.', ',')) + '"></label>' +
              '<label>Categoría<select name="category">' + catOptions(x.cat) + '</select></label>' +
              '<button type="submit" class="btn primary block">Guardar cambios</button>' +
              '<button type="button" class="btn block" data-pact="lis-edit-cancel">Cancelar, no cambiar nada</button></form></div>';
          }
          var meta = '<span class="gx-tag">' + esc(x.kindLabel) + '</span>' +
            (x.date ? '<span class="gx-date">' + esc(isoToEs(x.date)) + '</span>' : '') +
            (x.note ? '<span class="gx-date">' + esc(x.note) + '</span>' : '');
          var ok = x.review && x.id ? '<button type="button" class="btn mini" data-pact="ok-alert" data-id="' + esc(x.id) + '">Verificado</button>' : '';
          return '<div class="gx-row' + (x.review ? ' pers-mov-review' : '') + (lisOpen === lk ? ' open' : '') + '"><div class="gx-top"><div class="gx-main" data-pact="lis-open" data-k="' + lke + '">' +
            '<div class="gx-title">' + esc(x.name) + '</div><div class="gx-meta">' + meta + '</div>' + (ok ? '<div class="gx-meta">' + ok + '</div>' : '') + '</div>' +
            '<span class="gx-amount ' + (x.cents >= 0 ? 'pos' : 'neg') + '">' + eur(x.cents) + '</span>' +
            '<button type="button" class="gx-pen" data-pact="lis-edit" data-k="' + lke + '" aria-label="Editar" title="Editar">' + PEN_SVG + '</button>' +
            '<button type="button" class="gx-pen" data-pact="lis-del" data-k="' + lke + '" aria-label="Borrar" title="Borrar">' + TRASH_SVG_P + '</button>' +
            '</div></div>';
        }).join('');
    });
    return html;
  }

  // Ventanas de aviso: antes de subir (confirmar) y después (resultado).
  function modalHtml() {
    if (pending) {
      var n = countNew(pending.rows);
      if (!n) {
        return '<div class="pers-modal-box"><h3>Nada nuevo</h3><p>' + esc(pending.name) + ' ya estaba subido: sus ' +
          pending.rows.length + ' líneas ya están guardadas.</p>' +
          '<p class="muted">Si quieres ver de qué archivo viene cada movimiento, pulsa Registrar origen.</p>' +
          '<div class="item-actions"><button type="button" class="btn primary" data-pact="confirm-up">Registrar origen</button>' +
          '<button type="button" class="btn" data-pact="cancel-up">Cerrar</button></div></div>';
      }
      return '<div class="pers-modal-box"><h3>Subir extracto</h3>' +
        '<p><b>' + esc(pending.name) + '</b></p>' +
        '<p>Líneas leídas: <b>' + pending.rows.length + '</b><br>Del ' + esc(isoToEs(pending.from)) + ' al ' + esc(isoToEs(pending.to)) + '</p>' +
        '<p>Nuevas: <b>' + n + '</b> · Ya guardadas: <b>' + (pending.rows.length - n) + '</b></p>' +
        (countSimilar(pending.rows) ? '<p class="muted">De las ya guardadas, <b>' + countSimilar(pending.rows) +
          '</b> tienen el nombre escrito distinto (misma fecha e importe). Se consideran la misma compra y no se duplican.</p>' : '') +
        (countSuspect(pending.rows) ? '<p class="pers-warn">Posibles cambios de texto: <b>' + countSuspect(pending.rows) +
          '</b>. Misma fecha e importe que otro movimiento. Se marcarán en rojo para verificar.</p>' : '') +
        '<div class="item-actions"><button type="button" class="btn primary" data-pact="confirm-up">Subir ' + n + ' nuevas</button>' +
        '<button type="button" class="btn" data-pact="cancel-up">Cancelar</button></div></div>';
    }
    if (catDetail) return catDetailHtml(catDetail);
    if (movInfo) return movInfoHtml(movInfo);
    if (lastResult) {
      var u = lastResult;
      return '<div class="pers-modal-box"><h3>Extracto subido</h3>' +
        '<p>Ficheros subidos en total: <b>' + (data.uploads || []).length + '</b></p>' +
        '<p>Este archivo: <b>' + esc(u.name) + '</b><br>Líneas leídas: <b>' + u.lines + '</b><br>' +
        'Nuevas guardadas: <b>' + u.added + '</b><br>Ya estaban: <b>' + u.skipped + '</b>' +
        (u.alerts ? '<br><span class="pers-warn">Para verificar (en rojo): <b>' + u.alerts + '</b></span>' : '') +
        (u.reconciled ? '<br>Retenidos ya descontados (sustituidos): <b>' + u.reconciled + '</b>' : '') + '</p>' +
        '<div class="item-actions"><button type="button" class="btn primary" data-pact="ok-result">Entendido</button></div></div>';
    }
    return '';
  }

  // ---------- Cuenta Naranja (hucha): subcuenta interna ----------
  // Sus movimientos van aparte (data.naranja): no cambian Balance, Resumen anual ni Extracto ING.
  function narSaldoAt(limit) {
    var s = 0;
    (data.naranja || []).forEach(function (r) { if (r.date <= limit) s += r.cents; });
    return s;
  }
  // Un traspaso de Naranja "coincide" si ING tiene el mismo importe en sentido contrario, con ±3 días.
  function narMatch(r) {
    return data.movements.some(function (m) {
      return !m.pending && m.cents === -r.cents && Math.abs(dayDiff(m.date, r.date)) <= 3;
    });
  }
  function narYears() {
    var ys = {};
    (data.naranja || []).forEach(function (r) {
      var y = r.date.slice(0, 4);
      var o = ys[y] || (ys[y] = { ent: 0, sal: 0, int: 0 });
      if (r.cents >= 0) o.ent += r.cents; else o.sal += r.cents;
      if (/intereses/i.test(r.concept)) o.int += r.cents;
    });
    return Object.keys(ys).sort().map(function (y) {
      return { year: y, ent: ys[y].ent, sal: ys[y].sal, int: ys[y].int, saldo: narSaldoAt(y + '-12-31') };
    });
  }
  // Sube los extractos de Naranja. Las líneas que ya están guardadas no se duplican (misma regla que ING).
  function onNarFile(input) {
    var files = Array.prototype.slice.call(input.files || []);
    input.value = '';
    if (!files.length) return;
    var list = [], idx = 0;
    function finish() {
      var stored = data.naranja || [];
      // Se compara con el nombre original: así un movimiento renombrado no se duplica al volver a subir.
      var keyed = stored.map(function (r) { return { date: r.date, cents: r.cents, concept: r.orig || r.concept, raw: r.raw, src: r.src }; });
      var out = mergeFiles([{ name: 'guardado', rows: keyed }].concat(list));
      var add = out.slice(stored.length);
      data.naranja = stored.concat(add);
      save();
      say(add.length ? add.length + ' movimientos nuevos de Naranja.' : 'No hay movimientos nuevos de Naranja.');
      render();
    }
    function next() {
      if (idx >= files.length) return finish();
      var f = files[idx++];
      say('Leyendo Naranja…');
      readRows(f, function (err, rows) {
        if (err) { say(err.message, true); return; }
        list.push({ name: String(f.name || ''), rows: rows.map(function (r) {
          return { date: r.date, cents: r.cents, concept: r.concept, raw: r.raw || r.concept, src: String(f.name || '') };
        }) });
        next();
      });
    }
    next();
  }
  // Botón de borrar con confirmación dentro de la app (sin ventanas del navegador).
  function delBtn(key, act, label, question) {
    if (confirmDel === key || (key === 'stmt1' && confirmDel === 'stmt2')) {
      var stage2 = confirmDel === 'stmt2';
      return '<div class="pers-card pers-confirm"><p>' + esc(stage2 ? 'Segunda confirmación: ' + question.toLowerCase() : question) + '</p>' +
        '<button type="button" class="btn danger" data-pact="' + act + '-yes">' + (stage2 ? 'Sí, borrar' : 'Sí, continuar') + '</button> ' +
        '<button type="button" class="btn" data-pact="del-no">Cancelar</button></div>';
    }
    return '<p class="pers-card"><button type="button" class="btn danger" data-pact="' + act + '">' + esc(label) + '</button></p>';
  }
  function narHtml() {
    var html = '<div class="card pers-card"><h3>Cuenta Naranja (hucha)</h3>' +
      '<details class="pers-info"><summary>ⓘ Qué significa</summary><p class="muted">Subcuenta interna. Sus movimientos no cuentan en Balance, Resumen anual ni en Extracto ING. Sirve para ver cómo se mueve la hucha y si sus traspasos cuadran con ING.</p></details>' +
      '<input type="file" id="nar-file" multiple accept=".pdf,.xlsx,.xls,.csv,.txt"></div>';
    var rows = data.naranja || [];
    if (!rows.length) return html + '<p class="muted">Todavía no hay movimientos de Naranja. Sube los extractos.</p>';
    html += '<h3>Todos los años</h3><table class="pers-table"><thead><tr><th>Año</th><th>Entrada</th><th>Salida</th><th>Intereses</th><th>Saldo a 31/12</th></tr></thead><tbody>' +
      narYears().map(function (y) {
        return '<tr><td>' + y.year + '</td><td>' + eur(y.ent) + '</td><td>' + eur(y.sal) + '</td><td>' + eur(y.int) + '</td><td>' + eur(y.saldo) + '</td></tr>';
      }).join('') + '</tbody></table>';
    var mine = rows.map(function (r, i) { return { r: r, i: i }; }).filter(function (x) { return x.r.date.slice(0, 7) === cur; })
      .sort(function (a, b) { return a.r.date < b.r.date ? -1 : a.r.date > b.r.date ? 1 : 0; });
    var parts = cur.split('-');
    var lastDay = cur + '-' + p2(new Date(parseInt(parts[0], 10), parseInt(parts[1], 10), 0).getDate());
    html += '<h3>' + esc(monthLabel(cur)) + '</h3>';
    html += '<p class="muted">Saldo a fin de mes (' + esc(isoToEs(lastDay)) + '): <b>' + eur(narSaldoAt(lastDay)) + '</b></p>';
    if (!mine.length) return html + '<p class="muted">Sin movimientos de Naranja este mes.</p>';
    html += '<ul>' + mine.map(function (x) {
      var r = x.r;
      var tag = /intereses/i.test(r.concept) ? 'interés' :
        (/traspaso|transferencia/i.test(r.concept) ? (narMatch(r) ? 'traspaso, coincide con ING' : 'traspaso, no está en ING') : 'solo en Naranja');
      var pencil = ' <button type="button" class="btn mini" data-pact="nar-edit" data-i="' + x.i + '" aria-label="Cambiar nombre" title="Cambiar nombre">✎</button>';
      var edit = narEdit === x.i ?
        '<form class="form" data-pform="nar-name" data-i="' + x.i + '"><input name="name" type="text" maxlength="120" value="' + esc(r.concept) + '" required>' +
        '<button type="submit" class="btn primary">Guardar nombre</button> <button type="button" class="btn" data-pact="nar-edit-cancel">Cancelar</button></form>' : '';
      return '<li><span>' + esc(isoToEs(r.date)) + ' · ' + esc(r.concept) + (narEdit === x.i ? '' : pencil) + '<br><small class="muted">' + esc(tag) + '</small></span>' +
        '<b>' + eur(r.cents) + '</b><br><small class="muted">saldo al cierre del día ' + eur(narSaldoAt(r.date)) + '</small>' + edit + '</li>';
    }).join('') + '</ul>';
    return html + delBtn('nar', 'clear-nar', 'Borrar datos de Naranja', 'Se borran solo los movimientos de Naranja. Los de ING no se tocan.');
  }
  function render() {
    if (!data) return;
    var tabs = [['balance', 'Balance'], ['resumen', 'Resumen anual'], ['listado', 'Listado'], ['naranja', 'Naranja'], ['extracto', 'Extractos bancarios']];
    if (tabs.every(function (t) { return t[0] !== tab; })) tab = 'listado';
    var TAB_ICON = {
      balance: '<path d="M12 4v16M6 20h12M4 8h16M7 8l-3 6h6zM17 8l-3 6h6z"/>',
      resumen: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
      listado: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
      naranja: '<path d="M5 11c0-3 2.5-5 6-5h2c3 0 6 2 6 5 0 1-.3 1.8-1 2.5V18h-2.5v-2h-3v2H7v-2.5C5.6 16.3 5 14.8 5 11z"/>' +'<path d="M16 10.5h2.2"/><circle cx="14" cy="9.5" r=".6" fill="currentColor"/><path d="M10 5.5V4h3.5v1.5"/>',
      extracto: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>'
    };
    $('pers-tabs').innerHTML = tabs.map(function (t) {
      return '<button type="button" class="pers-tab' + (t[0] === tab ? ' active' : '') + '" data-pact="tab" data-ptab="' + t[0] + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true">' + TAB_ICON[t[0]] + '</svg><span>' + esc(t[1]) + '</span></button>';
    }).join('');
    $('pers-month').value = cur;
    var body = tab === 'balance' ? balanceHtml() : tab === 'resumen' ? resumenHtml() : tab === 'listado' ? listadoHtml() :
      tab === 'extracto' ? extractoHtml() : tab === 'naranja' ? narHtml() : listadoHtml();
    $('pers-body').innerHTML = (flash ? '<p class="pers-flash">' + esc(flash) + '</p>' : '') + body;
    flash = '';
    var mo = modalHtml();
    var modal = $('pers-modal');
    modal.innerHTML = mo;
    modal.classList.toggle('hidden', !mo);
  }
  function openView() {
    uidKey = (window.GFCommon && typeof GFCommon.userId === 'function' && GFCommon.userId()) || 'anon';
    data = load();
    if (!cur) cur = todayIso().slice(0, 7);
    $('view-personal').classList.remove('hidden');
    $('pers-body').scrollTop = 0;
    render();
  }
  function closeView() { $('view-personal').classList.add('hidden'); }

  // Posibles duplicados guardados: mismo día, mismo importe y nombre parecido (p. ej. el mismo extracto subido en dos formatos).
  // Dos líneas de un mismo archivo son dos movimientos reales del banco, nunca un duplicado.
  function onlyOneFile(a, b) {
    if (!a.sources || !b.sources || !a.sources.length || !b.sources.length) return false;
    var files = {};
    a.sources.concat(b.sources).forEach(function (x) { files[x.file] = true; });
    return Object.keys(files).length === 1;
  }
  // Si un mismo archivo (o el mismo extracto en Excel/PDF) trae dos líneas parecidas el mismo día e importe,
  // el banco las tiene repetidas: no son duplicados de la app.
  function bankShowsTwo(g, a) {
    var perFile = {};
    g.forEach(function (m) {
      if (!(similar(m.concept, a.concept) >= 0.6)) return;
      var seenF = {};
      (m.sources || []).forEach(function (s) {
        if (seenF[s.file]) return;
        seenF[s.file] = true;
        perFile[s.file] = (perFile[s.file] || 0) + 1;
      });
    });
    return Object.keys(perFile).some(function (f) { return perFile[f] >= 2; });
  }
  function dupPairs() {
    var groups = {}, out = [];
    data.movements.forEach(function (m) {
      if (m.pending) return;
      var k = m.date + '|' + m.cents;
      (groups[k] = groups[k] || []).push(m);
    });
    Object.keys(groups).forEach(function (k) {
      var g = groups[k];
      if (g.length < 2) return;
      for (var i = 0; i < g.length; i++) for (var j = i + 1; j < g.length; j++) {
        if (onlyOneFile(g[i], g[j])) continue;
        if (bankShowsTwo(g, g[i])) continue;
        if (similar(g[i].concept, g[j].concept) >= 0.6) {
          var pr = [g[i], g[j]];
          pr.ok = !!(g[i].dupOk && g[j].dupOk);
          out.push(pr);
        }
      }
    });
    return out;
  }
  function movInfoHtml(id) {
    var m = findMov(id);
    if (!m) { movInfo = null; return ''; }
    // Todas las líneas guardadas de ese mismo día e importe: aquí eliges cuál borrar.
    // El Excel usa la fecha de valor y el PDF la de operación: se busca con hasta 3 días de diferencia.
    var copies = data.movements.filter(function (x) { return !x.pending && x.cents === m.cents && Math.abs(dayDiff(x.date, m.date)) <= 3; });
    var body = copies.map(function (c, i) {
      var src = c.sources || [];
      var origin = src.length ? src.map(function (x) {
        return '<div class="pers-src"><small class="muted">Archivo: ' + esc(x.file || 'desconocido') + '</small><div>' + esc(x.raw || '') + '</div></div>';
      }).join('') : '<p class="muted">Sin registro de origen (guardado antes de la 2.63).</p>';
      return '<div class="pers-copy"><b>Línea ' + (i + 1) + ': ' + esc(c.concept) + '</b>' + origin +
        '<div class="pers-dup-actions"><button type="button" class="btn danger" data-pact="rev-del" data-id="' + esc(c.id) + '">Borrar esta línea</button></div></div>';
    }).join('');
    return '<div class="pers-modal-box pers-detail"><h3>Origen del movimiento</h3>' +
      '<p class="muted">' + esc(isoToEs(m.date)) + ' · ' + eur(m.cents) + '. Elige cuál de las ' + copies.length + ' líneas quieres borrar; la otra se queda.</p>' +
      body +
      '<div class="item-actions"><button type="button" class="btn primary" data-pact="info-close">Cerrar</button></div></div>';
  }
  // Duplicado claro: mismo día e importe, uno viene del Excel y el otro del PDF (archivos distintos) y un nombre
  // es el comienzo del otro (el PDF lo corta). Se borra el nombre más corto.
  function clearLoser(pr) {
    var a = pr[0], b = pr[1];
    if (!a.sources || !b.sources || !a.sources.length || !b.sources.length) return null;
    var fa = {}, fb = {};
    a.sources.forEach(function (x) { fa[x.file] = true; });
    b.sources.forEach(function (x) { fb[x.file] = true; });
    if (Object.keys(fa).some(function (f) { return fb[f]; })) return null;
    var ca = canon(a.concept), cb = canon(b.concept);
    if (!ca || !cb) return null;
    var shortOne = ca.length <= cb.length ? ca : cb;
    if (shortOne.length < 5) return null;
    if (ca.indexOf(cb) === 0 || cb.indexOf(ca) === 0) return ca.length < cb.length ? a : b;
    return null;
  }
  function clearDupes() {
    var losers = {}, n = 0;
    dupPairs().forEach(function (pr) {
      var l = clearLoser(pr);
      if (l && !losers[l.id]) { losers[l.id] = true; n++; }
    });
    return { losers: losers, n: n };
  }
  function dupHtml() {
    var pairs = dupPairs();
    var clear = clearDupes().n;
    if (!pairs.length) return '';
    var todo = pairs.filter(function (p) { return !p.ok; });
    var done = pairs.filter(function (p) { return p.ok; });
    var html = '<div class="card pers-card pers-dups"><h3>Posibles duplicados (' + todo.length + ')</h3>' +
      '<details class="pers-info"><summary>ⓘ Qué significa</summary><p class="muted">Mismo día, mismo importe y nombre parecido. Si es el mismo movimiento, borra uno de los dos. Si son compras distintas, pulsa Válido.</p></details>';
    if (clear) html += '<button type="button" class="btn danger block" data-pact="dup-clear">Borrar duplicados claros (' + clear + ')</button>';
    if (todo.length) html += '<button type="button" class="btn block" data-pact="dup-all-ok">Validar todos (' + todo.length + ')</button>';
    html += todo.slice(0, 60).map(function (p) {
      return '<div class="pers-dup"><small>' + esc(isoToEs(p[0].date)) + ' · ' + eur(p[0].cents) + '</small>' +
        '<div class="pers-dup-line"><button type="button" class="pers-dup-num" data-pact="info" data-id="' + esc(p[0].id) + '">1</button><span>' + esc(p[0].concept) + '</span></div>' +
        '<div class="pers-dup-line"><button type="button" class="pers-dup-num" data-pact="info" data-id="' + esc(p[1].id) + '">2</button><span>' + esc(p[1].concept) + '</span></div>' +
        '<div class="pers-dup-actions"><button type="button" class="btn danger" data-pact="dup-del" data-id="' + esc(p[1].id) + '">Borrar el 2</button>' +
        '<button type="button" class="btn primary pers-dup-ok-btn" data-pact="dup-ok" data-id="' + esc(p[0].id) + '" data-id2="' + esc(p[1].id) + '">Válido</button></div></div>';
    }).join('');
    if (todo.length > 60) html += '<p class="muted">Se muestran 60 de ' + todo.length + '.</p>';
    if (done.length) {
      html += '<p class="pers-dup-ok">✓ Validados: ' + done.length + '</p>' + done.slice(0, 20).map(function (p) {
        return '<div class="pers-dup pers-dup-done"><small>' + esc(isoToEs(p[0].date)) + ' · ' + eur(p[0].cents) + '</small>' +
          '<div>1. ' + esc(p[0].concept) + '</div><div>2. ' + esc(p[1].concept) + '</div>' +
          '<div class="pers-dup-actions"><button type="button" class="btn mini" data-pact="dup-undo" data-id="' + esc(p[0].id) + '" data-id2="' + esc(p[1].id) + '">✓ Validado (deshacer)</button></div></div>';
      }).join('');
    }
    return html + '</div>';
  }
  function findMov(id) {
    for (var i = 0; i < data.movements.length; i++) if (data.movements[i].id === id) return data.movements[i];
    return null;
  }

  function buildOverlay() {
    var el = document.createElement('div');
    el.id = 'view-personal';
    el.className = 'sheet hidden';
    el.innerHTML = '<div class="sheet-bar"><b>Gastos personales</b><div class="sheet-btns">' +
      '<button type="button" class="btn small" data-pact="close">Cerrar</button></div></div>' +
      '<div class="pers-tools">' +
      '<div class="month-nav pers-monthbar">' +
      '<button type="button" class="btn" data-pact="prev" aria-label="Mes anterior">‹ Anterior</button>' +
      '<div class="month-mid"><input type="month" id="pers-month" class="pers-month-input" aria-label="Mes">' +
      '<button type="button" class="btn mini month-today" data-pact="today">Mes actual</button></div>' +
      '<button type="button" class="btn" data-pact="next" aria-label="Mes siguiente">Siguiente ›</button></div></div>' +
      '<div class="sheet-scroll pers-body" id="pers-body"></div>' +
      '<nav class="pers-bottom-nav" id="pers-tabs" aria-label="Secciones de gastos personales"></nav>' +
      '<div class="pers-modal hidden" id="pers-modal"></div>';
    document.body.appendChild(el);
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest('[data-pact]') : null;
    if (!el) return;
    var act = el.getAttribute('data-pact');
    var id = el.getAttribute('data-id');
    if (act === 'open') return openView();
    if (act === 'close') return closeView();
    if (act === 'tab') { tab = el.getAttribute('data-ptab'); return render(); }
    if (act === 'prev') { cur = shiftMonth(cur, -1); return render(); }
    if (act === 'next') { cur = shiftMonth(cur, 1); return render(); }
    if (act === 'today') { cur = todayIso().slice(0, 7); return render(); }
    if (act === 'confirm-up') return confirmUpload();
    if (act === 'cancel-up') return cancelUpload();
    if (act === 'ok-result') { lastResult = null; return render(); }
    if (act === 'year') { resYear = el.getAttribute('data-y'); return render(); }
    if (act === 'catdetail') { catDetail = el.getAttribute('data-cat'); return render(); }
    if (act === 'info') { movInfo = el.getAttribute('data-id'); return render(); }
    if (act === 'rev-del') {
      if (!window.confirm('¿Borrar este movimiento? Si vuelves a subir ese extracto, volverá a aparecer.')) return;
      data.movements = data.movements.filter(function (m) { return m.id !== id; });
      save();
      say('Movimiento borrado.');
      return render();
    }
    if (act === 'goto-review') { tab = 'listado'; listKind = 'revisar'; revScope = 'todo'; return render(); }
    if (act === 'info-close') { movInfo = null; return render(); }
    if (act === 'cat-close') { catDetail = null; return render(); }
    if (act === 'dup-ok') {
      [el.getAttribute('data-id'), el.getAttribute('data-id2')].forEach(function (x) { var mm = findMov(x); if (mm) mm.dupOk = true; });
      save();
      say('Validado: no se cuenta como duplicado.');
      return render();
    }
    if (act === 'dup-clear') {
      var cl = clearDupes();
      if (!window.confirm('¿Borrar ' + cl.n + ' duplicados? Se queda la versión del Excel (el nombre completo).')) return;
      data.movements = data.movements.filter(function (m) { return !cl.losers[m.id]; });
      save();
      say('Duplicados borrados: ' + cl.n + '.');
      return render();
    }
    if (act === 'dup-undo') {
      [el.getAttribute('data-id'), el.getAttribute('data-id2')].forEach(function (x) { var mm = findMov(x); if (mm) mm.dupOk = false; });
      save();
      say('Validación deshecha.');
      return render();
    }
    if (act === 'dup-all-ok') {
      dupPairs().forEach(function (pr) { pr[0].dupOk = true; pr[1].dupOk = true; });
      save();
      say('Todos validados.');
      return render();
    }
    if (act === 'dup-del') {
      data.movements = data.movements.filter(function (m) { return m.id !== id; });
      save();
      say('Movimiento borrado.');
      return render();
    }
    if (act === 'del-no') { confirmDel = null; return render(); }
    if (act === 'nar-edit') { narEdit = parseInt(el.getAttribute('data-i'), 10); return render(); }
    if (act === 'nar-edit-cancel') { narEdit = null; return render(); }
    if (act === 'mov-edit') { movEdit = id; return render(); }
    if (act === 'mov-edit-cancel') { movEdit = null; return render(); }
    if (act === 'lis-edit') { lisEdit = el.getAttribute('data-k'); confirmDel = null; return render(); }
    if (act === 'lis-edit-cancel') { lisEdit = null; return render(); }
    if (act === 'lis-open') { lisOpen = lisOpen === el.getAttribute('data-k') ? null : el.getAttribute('data-k'); return render(); }
    if (act === 'lis-sort') { listSort = el.getAttribute('data-s'); return render(); }
    if (act === 'goto-list') {
      tab = 'listado'; listKind = el.getAttribute('data-lk'); listCat = ''; listQuery = ''; listSearchOpen = false; lisOpen = null;
      return render();
    }
    if (act === 'lis-search') { listSearchOpen = !listSearchOpen; if (!listSearchOpen) listQuery = ''; return render(); }
    if (act === 'lis-del') { confirmDel = 'lis|' + el.getAttribute('data-k'); lisEdit = null; return render(); }
    if (act === 'lis-del-yes') {
      var lk = el.getAttribute('data-k'), ci = lk.indexOf('|'), lkind = lk.slice(0, ci), lref = lk.slice(ci + 1);
      if (lkind === 'extracto') data.movements = data.movements.filter(function (m) { return m.id !== lref; });
      else if (lkind === 'extras') data.extras = data.extras.filter(function (e) { return e.id !== lref; });
      else if (lkind === 'fijos') data.fixed = data.fixed.filter(function (f) { return f.id !== lref; });
      confirmDel = null;
      save();
      say('Gasto borrado.');
      return render();
    }
    if (act === 'pen-done') {
      var pm = findMov(id);
      if (!pm || !pm.pending) return;
      // El cargo ya está descontado en ING: pasa a gasto normal con la fecha de hoy.
      pm.pending = false;
      pm.date = todayIso();
      save();
      say('Retenido pasado a gasto de hoy.');
      return render();
    }
    if (act === 'clear-nar') { confirmDel = 'nar'; return render(); }
    if (act === 'clear-nar-yes') {
      confirmDel = null;
      data.naranja = [];
      save();
      say('Datos de Naranja borrados.');
      return render();
    }
    if (act === 'clear-statements') { confirmDel = 'stmt1'; return render(); }
    if (act === 'clear-statements-yes') {
      if (confirmDel === 'stmt1') { confirmDel = 'stmt2'; return render(); }
      confirmDel = null;
      data.movements = data.movements.filter(function (m) { return m.pending; });
      data.uploads = [];
      save();
      say('Extractos borrados. Sube el Excel completo.');
      return render();
    }
    if (act === 'rev-auto') {
      // Un solo movimiento por pago: se queda con el nombre más completo (el del extracto si es más largo).
      var nAuto = 0;
      data.movements.forEach(function (m) {
        if (!(revMatch(m) && sameByPrefix(m))) return;
        if (String(m.reviewNote || '').length > String(m.concept || '').length) m.concept = m.reviewNote;
        m.alert = false; m.review = false; m.reviewed = true; nAuto++;
      });
      save();
      say('Nombres completados en ' + nAuto + ' movimientos.');
      return render();
    }
    if (act === 'ok-all') {
      data.movements.forEach(function (m) {
        if (revMatch(m)) { m.alert = false; m.review = false; m.reviewed = true; }
      });
      save();
      return render();
    }
    if (act === 'ok-alert') {
      var am = findMov(id);
      if (am) { am.alert = false; am.review = false; am.reviewed = true; save(); render(); }
      return;
    }
    if (act === 'del-mov') {
      data.movements = data.movements.filter(function (m) { return m.id !== id; });
    } else if (act === 'del-fixed') {
      if (!window.confirm('¿Quitar este gasto fijo personal?')) return;
      data.fixed = data.fixed.filter(function (f) { return f.id !== id; });
    } else if (act === 'del-extra') {
      data.extras = data.extras.filter(function (e) { return e.id !== id; });
    } else {
      return;
    }
    save();
    render();
  });

  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t || t.getAttribute('data-psearch') === null) return;
    listQuery = t.value;
    render();
    var q = $('lis-q');
    if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  });

  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute) return;
    if (t.id === 'pers-file') return onFile(t);
    if (t.id === 'nar-file') return onNarFile(t);
    if (t.id === 'pers-month') { cur = t.value || cur; return render(); }
    var what = t.getAttribute('data-pchange');
    if (!what) return;
    if (what === 'lkind') { listKind = t.value; return render(); }
    if (what === 'lcat') { listCat = t.value; return render(); }
    if (what === 'rscope') { revScope = t.value; return render(); }
    if (what === 'efilter') { extFilter = t.value; return render(); }
    var m = findMov(t.getAttribute('data-id'));
    if (!m) return;
    if (what === 'type') learn(m, { type: t.value });
    if (what === 'cat') learn(m, { category: t.value });
    save();
    render();
  });

  document.addEventListener('submit', function (ev) {
    var f = ev.target;
    var kind = f && f.getAttribute ? f.getAttribute('data-pform') : null;
    if (!kind) return;
    ev.preventDefault();
    var fd = new FormData(f);
    if (kind === 'mov-edit') {
      var em = findMov(f.getAttribute('data-id'));
      var ename = String(fd.get('name') || '').trim();
      var eabs = GF.parseEuros(fd.get('amount'));
      if (!em || !ename || eabs === null || eabs <= 0) { say('Pon un concepto y un importe válido.', true); return; }
      // Mantiene el signo del movimiento: un gasto sigue siendo negativo.
      em.cents = (em.cents < 0 ? -1 : 1) * eabs;
      em.concept = ename;
      movEdit = null;
      save();
      say('Movimiento actualizado.');
      return render();
    }
    if (kind === 'lis-edit') {
      var lk2 = f.getAttribute('data-k'), ci2 = lk2.indexOf('|'), lkind2 = lk2.slice(0, ci2), lref2 = lk2.slice(ci2 + 1);
      var lname = String(fd.get('name') || '').trim();
      var labs = GF.parseEuros(fd.get('amount'));
      if (!lname || labs === null || labs <= 0) { say('Pon un concepto y un importe válido.', true); return; }
      var lcat = String(fd.get('category') || 'Otros');
      if (lkind2 === 'extracto') {
        var lm = findMov(lref2);
        if (lm) {
          lm.cents = (lm.cents < 0 ? -1 : 1) * labs; lm.concept = lname;
          // Misma regla que en Extracto: la categoría se recuerda para los gastos con el mismo nombre.
          if (lm.category !== lcat) learn(lm, { category: lcat });
          lm.category = lcat;
        }
      } else if (lkind2 === 'extras') {
        var le = data.extras.filter(function (e) { return e.id === lref2; })[0];
        if (le) { le.desc = lname; le.cents = labs; le.category = lcat; }
      } else if (lkind2 === 'fijos') {
        var lf = data.fixed.filter(function (x) { return x.id === lref2; })[0];
        if (lf) { lf.name = lname; lf.cents = labs; lf.category = lcat; }
      }
      lisEdit = null;
      save();
      say('Gasto actualizado.');
      return render();
    }
    if (kind === 'nar-name') {
      var ni = parseInt(f.getAttribute('data-i'), 10), nm = String(fd.get('name') || '').trim();
      if (!nm || !data.naranja[ni]) { say('Pon un nombre.', true); return; }
      var nr = data.naranja[ni];
      nr.orig = nr.orig || nr.concept;
      nr.concept = nm;
      narEdit = null;
      save();
      say('Nombre cambiado.');
      return render();
    }
    var cents = GF.parseEuros(fd.get('amount'));
    if (cents === null || cents <= 0) { say('Importe no válido.', true); return; }
    if (kind === 'fixed') {
      var name = String(fd.get('name') || '').trim();
      if (!name) { say('Pon un nombre.', true); return; }
      data.fixed.push({ id: uid(), name: name, cents: cents, start: String(fd.get('start') || cur),
        match: String(fd.get('match') || '').trim(), category: String(fd.get('category') || 'Otros') });
      say('Gasto fijo añadido.');
    } else if (kind === 'pending') {
      var pk = 'pend|' + uid();
      // Retenido: cuenta en el mes actual aunque el cargo sea de meses atrás.
      var pdate = String(fd.get('date') || todayIso());
      if (pdate.slice(0, 7) < todayIso().slice(0, 7)) pdate = todayIso();
      data.movements.push({ id: pk, key: pk, date: pdate,
        concept: String(fd.get('desc') || '').trim() || 'Gasto retenido', cents: -cents, balance: null,
        type: 'gasto', category: guessCategory(String(fd.get('desc') || '')), pending: true });
      say('Retenido añadido.');
    } else if (kind === 'extra') {
      data.extras.push({ id: uid(), date: String(fd.get('date') || todayIso()), desc: String(fd.get('desc') || '').trim(),
        cents: cents, category: String(fd.get('category') || 'Otros') });
      say('Extra añadido.');
    }
    save();
    render();
  });

  function init() {
    if (!$('view-personal')) buildOverlay();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
