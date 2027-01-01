/* Gastos personales: módulo aparte de los gastos comunes (ver Ajustes > GASTOS PERSONALES).
 * - Extracto de ING (CSV): se lee en este dispositivo, cada movimiento se clasifica (gasto, ingreso, transferencia).
 * - Gastos fijos personales y gastos extra personales: solo de esta cuenta.
 * - Balance del mes y revisión de transferencias entre tu cuenta y la cuenta común (solo lectura de la común).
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
  // Un concepto que habla de traspasos con la cuenta común se marca como transferencia entre cuentas.
  var TRANSFER_RE = /traspaso|transferencia.*(comun|pareja|familia|conjunta)|a cuenta comun|desde cuenta comun/;

  var data = null;      // { movements, fixed, extras, rules }
  var uidKey = 'anon';
  var cur = null;       // mes visible, YYYY-MM
  var tab = 'balance';
  var flash = '';

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function todayIso() { var d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function monthLabel(ym) { var p = ym.split('-'); return MESES[parseInt(p[1], 10) - 1] + ' ' + p[0]; }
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
  function emptyData() { return { movements: [], fixed: [], extras: [], rules: {} }; }
  function load() {
    try {
      var r = JSON.parse(localStorage.getItem(storeKey()) || 'null');
      if (r && typeof r === 'object') return Object.assign(emptyData(), r);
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
  // Categoría de ING (columna CATEGORÍA del extracto) -> las nuestras, por si las palabras clave no bastan.
  var ING_CATS = [
    [/supermercado|alimentacion/, 'Supermercado'], [/cafeter|restaurante|ocio/, 'Restaurantes y ocio'],
    [/vehiculo|transporte|gasolina/, 'Transporte y coche'], [/educacion|salud|deporte/, 'Salud'],
    [/suscripcion/, 'Suscripciones'], [/compras|ropa/, 'Ropa y compras'], [/seguro/, 'Seguros']
  ];
  function ingCategory(c) {
    var n = norm(c);
    for (var i = 0; i < ING_CATS.length; i++) if (ING_CATS[i][0].test(n)) return ING_CATS[i][1];
    return null;
  }
  function classify(concept, cents, ingCat) {
    var k = normKey(concept);
    var type = TRANSFER_RE.test(norm(concept)) ? 'transferencia' : (cents >= 0 ? 'ingreso' : 'gasto');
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

  // ---------- lectura del CSV de ING ----------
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
  function parseDate(s) {
    s = String(s || '').trim();
    var m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(s);
    if (m) return m[3] + '-' + p2(parseInt(m[2], 10)) + '-' + p2(parseInt(m[1], 10));
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    return m ? m[0] : null;
  }
  // "-1.234,56 €" -> -123456 ; "-12.30" -> -1230
  function parseCents(s) {
    s = String(s || '').replace(/[€\s]/g, '').replace(/EUR/i, '');
    if (!s) return null;
    var lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc >= 0 && ld >= 0) {
      // Dos separadores: el último es el decimal.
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
    if (hdr < 0) return { error: 'No encuentro las columnas de fecha, concepto e importe. Exporta el extracto como CSV de ING.' };
    var cols = splitLine(lines[hdr], d).map(norm);
    function col(re) { for (var j = 0; j < cols.length; j++) if (re.test(cols[j])) return j; return -1; }
    var iD = col(/fecha|f\. ?valor/), iC = col(/concepto|descripcion/), iA = col(/importe/), iB = col(/saldo/);
    if (iD < 0 || iA < 0) return { error: 'No encuentro la fecha o el importe en el archivo.' };
    var rows = [];
    for (var k = hdr + 1; k < lines.length; k++) {
      var p = splitLine(lines[k], d);
      var date = parseDate(p[iD]);
      var cents = parseCents(p[iA]);
      if (!date || cents === null) continue;
      rows.push({
        date: date,
        concept: iC >= 0 ? (p[iC] || '') : '',
        cents: cents,
        balance: iB >= 0 ? parseCents(p[iB]) : null
      });
    }
    return { rows: rows };
  }
  function importRows(rows) {
    var have = {};
    data.movements.forEach(function (m) { have[m.key] = true; });
    var added = 0, skipped = 0;
    rows.forEach(function (r) {
      var key = r.date + '|' + r.cents + '|' + norm(r.concept).slice(0, 60);
      if (have[key]) { skipped++; return; }
      have[key] = true;
      var c = classify(r.concept, r.cents, r.cat);
      data.movements.push({ id: key, key: key, date: r.date, concept: r.concept, cents: r.cents,
        balance: r.balance, type: c.type, category: c.category });
      added++;
    });
    save();
    return { added: added, skipped: skipped };
  }
  function readAs(file, enc, cb) {
    var reader = new FileReader();
    reader.onload = function () { cb(reader.result); };
    reader.onerror = function () { say('No se pudo leer el archivo.', true); };
    if (enc) reader.readAsText(file, enc); else reader.readAsText(file);
  }
  // Excel de ING: la librería se carga solo la primera vez que se usa.
  var XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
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
  function onFile(input) {
    var f = input.files && input.files[0];
    if (!f) return;
    var name = String(f.name || '').toLowerCase();
    if (/\.pdf$/.test(name)) {
      input.value = '';
      if (!window.GFCommon || typeof GFCommon.readPdf !== 'function') { say('No puedo leer el PDF ahora. Recarga la app.', true); return; }
      say('Leyendo el PDF…');
      GFCommon.readPdf(f).then(function (rows) {
        processRows(rows.map(function (x) { return { date: x.date, concept: x.concept, cents: x.cents, balance: null, cat: x.cat || '' }; }));
      }).catch(function (e) { say('No pude leer el PDF: ' + (e && e.message ? e.message : 'error'), true); });
      return;
    }
    if (/\.xlsx?$/.test(name)) {
      var r2 = new FileReader();
      r2.onload = function () {
        loadXlsxLib(function () {
          try { processText(xlsxToCsv(r2.result)); }
          catch (e) { say('No pude leer el Excel. Prueba a guardarlo como CSV.', true); }
        });
      };
      r2.readAsArrayBuffer(f);
      input.value = '';
      return;
    }
    // Si el archivo no es UTF-8 (ING a veces lo guarda en Windows-1252), se vuelve a leer.
    readAs(f, null, function (txt) {
      if (txt.indexOf('\uFFFD') >= 0) readAs(f, 'windows-1252', processText);
      else processText(txt);
    });
    input.value = '';
  }
  function processText(txt) {
    var res = parseStatement(txt);
    if (res.error) { say(res.error, true); return; }
    processRows(res.rows);
  }
  function processRows(rows) {
    if (!rows.length) { say('No encuentro movimientos en el archivo.', true); return; }
    var r = importRows(rows);
    var newest = rows.map(function (x) { return x.date; }).sort().pop();
    cur = newest.slice(0, 7);
    flash = 'Extracto leído: ' + r.added + ' movimientos nuevos, ' + r.skipped + ' ya estaban guardados.';
    render();
  }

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
    return { movs: movs, fs: fs, ext: ext, ingresos: ingresos, gastos: gastos, fijos: fijos,
      extras: extras, transf: transf, saldo: ingresos - gastos, byCat: byCat };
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

  // ---------- pantallas ----------
  function tile(label, cents, cls) {
    return '<div class="pers-tile"><span>' + esc(label) + '</span><b class="' + cls + '">' + eur(cents) + '</b></div>';
  }
  function catOptions(selected) {
    return CATS.map(function (c) {
      return '<option' + (c === selected ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
  }
  function balanceHtml() {
    var s = summary(cur);
    if (!s.movs.length && !s.fs.length && !s.ext.length) {
      return '<p class="muted">Todavía no hay datos de ' + esc(monthLabel(cur)) + '. Sube el extracto de ING en la pestaña Extracto, o añade fijos y extras.</p>';
    }
    var html = '<div class="pers-tiles">' +
      tile('Ingresos', s.ingresos, 'pos') +
      tile('Gastos', s.gastos, 'neg') +
      tile('Saldo del mes', s.saldo, s.saldo >= 0 ? 'pos' : 'neg') +
      tile('Entre cuentas (neto)', s.transf, s.transf >= 0 ? 'pos' : 'neg') +
      '</div>';
    var cats = Object.keys(s.byCat).map(function (k) { return { k: k, v: s.byCat[k] }; })
      .filter(function (x) { return x.v > 0; }).sort(function (a, b) { return b.v - a.v; });
    var max = cats.length ? cats[0].v : 1;
    html += '<h3>Gastos por categoría</h3>';
    html += cats.length ? cats.map(function (x) {
      var pct = Math.max(2, Math.round(x.v * 100 / max));
      return '<div class="pers-bar"><span>' + esc(x.k) + '</span><div><i style="width:' + pct + '%"></i></div><b>' + eur(x.v) + '</b></div>';
    }).join('') : '<p class="muted">Sin gastos este mes.</p>';
    html += '<h3>Gastos fijos del mes</h3>';
    html += s.fs.length ? '<ul class="pers-list">' + s.fs.map(function (x) {
      return '<li><span>' + esc(x.f.name) + (x.hit ? ' <small class="pers-ok">cargado en el extracto</small>' : ' <small class="muted">previsto</small>') +
        '</span><b>' + eur(x.cents) + '</b></li>';
    }).join('') + '</ul>' : '<p class="muted">No tienes gastos fijos activos en este mes.</p>';
    html += '<h3>Revisión de transferencias con la cuenta común</h3>';
    var rv = reviewTransfers(s);
    if (rv.noLink) {
      html += '<p class="muted">No puedo leer la cuenta común ahora. Abre la app con la sesión iniciada y vuelve a entrar aquí.</p>';
    } else if (!rv.rows.length) {
      html += '<p class="muted">No hay transferencias entre cuentas este mes. Si una sale como gasto o ingreso, cámbiala en Extracto a "Transferencia entre cuentas".</p>';
    } else {
      var okN = rv.rows.filter(function (x) { return x.hit; }).length;
      html += '<p class="muted">' + okN + ' de ' + rv.rows.length + ' coinciden con la cuenta común (mismo importe, ±3 días).</p>';
      html += '<ul class="pers-list">' + rv.rows.map(function (x) {
        var t = x.t;
        var st = x.hit
          ? '<small class="pers-ok">Coincide: ' + esc(x.hit.description || 'cuenta común') + ' (' + esc(x.hit.movement_date) + ')</small>'
          : '<small class="pers-warn">No aparece en la cuenta común</small>';
        return '<li><span>' + esc(t.date) + ' · ' + esc(t.concept) + '<br>' + st + '</span><b class="' + (t.cents >= 0 ? 'pos' : 'neg') + '">' + eur(t.cents) + '</b></li>';
      }).join('') + '</ul>';
    }
    return html;
  }
  function extractoHtml() {
    var movs = movsOf(cur);
    var html = '<div class="card pers-card"><h3>Subir extracto de ING</h3>' +
      '<p class="muted">Sube el PDF o el Excel (.xlsx) de ING tal cual. También vale CSV. ' +
      'Los movimientos que ya estén guardados no se duplican.</p>' +
      '<input type="file" id="pers-file" accept=".pdf,.xlsx,.xls,.csv,.txt"></div>';
    html += '<h3>Movimientos de ' + esc(monthLabel(cur)) + ' (' + movs.length + ')</h3>';
    if (!movs.length) return html + '<p class="muted">No hay movimientos este mes.</p>';
    html += movs.map(function (m) {
      var id = esc(m.id);
      var typeSel = '<select data-pchange="type" data-id="' + id + '" aria-label="Tipo">' +
        Object.keys(TYPE_LABEL).map(function (k) {
          return '<option value="' + k + '"' + (k === m.type ? ' selected' : '') + '>' + esc(TYPE_LABEL[k]) + '</option>';
        }).join('') + '</select>';
      var catSel = '<select data-pchange="cat" data-id="' + id + '" aria-label="Categoría"' + (m.type === 'gasto' ? '' : ' disabled') + '>' +
        catOptions(m.category) + '</select>';
      return '<div class="pers-mov"><div class="pers-mov-top"><div><b>' + esc(m.concept) + '</b><small>' + esc(m.date) +
        (m.balance !== null && m.balance !== undefined ? ' · saldo ' + eur(m.balance) : '') + '</small></div>' +
        '<b class="' + (m.cents >= 0 ? 'pos' : 'neg') + '">' + eur(m.cents) + '</b></div>' +
        '<div class="pers-mov-sel">' + typeSel + catSel + '</div>' +
        '<button type="button" class="btn mini danger" data-pact="del-mov" data-id="' + id + '">Quitar</button></div>';
    }).join('');
    return html;
  }
  function fijosHtml() {
    var html = '<form class="card form pers-card" data-pform="fixed">' +
      '<h3>Nuevo gasto fijo personal</h3>' +
      '<label>Nombre<input name="name" type="text" maxlength="60" required></label>' +
      '<label>Importe al mes (€)<input name="amount" type="text" inputmode="decimal" placeholder="0,00" required></label>' +
      '<label>Desde el mes<input name="start" type="month" value="' + esc(cur) + '" required></label>' +
      '<label>Texto del extracto que lo identifica (opcional)<input name="match" type="text" maxlength="60" placeholder="Si vacío, usa el nombre"></label>' +
      '<label>Categoría<select name="category">' + catOptions('Otros') + '</select></label>' +
      '<button type="submit" class="btn primary block">Añadir fijo</button></form>';
    html += '<h3>Gastos fijos activos en ' + esc(monthLabel(cur)) + '</h3>';
    var fs = fixedStatus(cur);
    html += fs.length ? '<ul class="pers-list">' + fs.map(function (x) {
      return '<li><span>' + esc(x.f.name) + '<br><small class="muted">desde ' + esc(monthLabel(x.f.start)) + ' · ' + esc(x.f.category || 'Otros') + '</small></span>' +
        '<b>' + eur(x.f.cents) + '</b>' +
        '<button type="button" class="btn mini danger" data-pact="del-fixed" data-id="' + esc(x.f.id) + '">Quitar</button></li>';
    }).join('') + '</ul>' : '<p class="muted">Sin gastos fijos todavía.</p>';
    return html;
  }
  function extrasHtml() {
    var dflt = cur === todayIso().slice(0, 7) ? todayIso() : cur + '-01';
    var html = '<form class="card form pers-card" data-pform="extra">' +
      '<h3>Nuevo gasto extra personal</h3>' +
      '<label>Fecha<input name="date" type="date" value="' + esc(dflt) + '" required></label>' +
      '<label>Descripción<input name="desc" type="text" maxlength="120" required></label>' +
      '<label>Importe (€)<input name="amount" type="text" inputmode="decimal" placeholder="0,00" required></label>' +
      '<label>Categoría<select name="category">' + catOptions('Otros') + '</select></label>' +
      '<button type="submit" class="btn primary block">Añadir extra</button></form>';
    var ext = extrasOf(cur).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    html += '<h3>Extras de ' + esc(monthLabel(cur)) + '</h3>';
    html += ext.length ? '<ul class="pers-list">' + ext.map(function (e) {
      return '<li><span>' + esc(e.desc) + '<br><small class="muted">' + esc(e.date) + ' · ' + esc(e.category) + '</small></span>' +
        '<b class="neg">' + eur(e.cents) + '</b>' +
        '<button type="button" class="btn mini danger" data-pact="del-extra" data-id="' + esc(e.id) + '">Quitar</button></li>';
    }).join('') + '</ul>' : '<p class="muted">No hay extras este mes.</p>';
    return html;
  }

  function render() {
    if (!data) return;
    var tabs = [['balance', 'Balance'], ['extracto', 'Extracto ING'], ['fijos', 'Fijos'], ['extras', 'Extras']];
    $('pers-tabs').innerHTML = tabs.map(function (t) {
      return '<button type="button" class="pers-tab' + (t[0] === tab ? ' active' : '') + '" data-pact="tab" data-ptab="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    $('pers-month').value = cur;
    var body = tab === 'balance' ? balanceHtml() : tab === 'extracto' ? extractoHtml() : tab === 'fijos' ? fijosHtml() : extrasHtml();
    $('pers-body').innerHTML = (flash ? '<p class="pers-flash">' + esc(flash) + '</p>' : '') + body;
    flash = '';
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
      '<div class="pers-tools"><div class="pers-tabs" id="pers-tabs"></div>' +
      '<input type="month" id="pers-month" aria-label="Mes"></div>' +
      '<div class="sheet-scroll pers-body" id="pers-body"></div>';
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

  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute) return;
    if (t.id === 'pers-file') return onFile(t);
    if (t.id === 'pers-month') { cur = t.value || cur; return render(); }
    var what = t.getAttribute('data-pchange');
    if (!what) return;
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
    var cents = GF.parseEuros(fd.get('amount'));
    if (cents === null || cents <= 0) { say('Importe no válido.', true); return; }
    if (kind === 'fixed') {
      var name = String(fd.get('name') || '').trim();
      if (!name) { say('Pon un nombre.', true); return; }
      data.fixed.push({ id: uid(), name: name, cents: cents, start: String(fd.get('start') || cur),
        match: String(fd.get('match') || '').trim(), category: String(fd.get('category') || 'Otros') });
      say('Gasto fijo añadido.');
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
    // Botón "GASTOS PERSONALES" en Ajustes: ya está en index.html con data-pact="open".
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
