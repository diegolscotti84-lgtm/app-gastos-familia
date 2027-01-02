/* Gastos Familia: interfaz y acceso a Supabase.
 * Estilo ES5 (var/function) para Chrome antiguo. Sin build. */
(function () {
  'use strict';

  var sb = null;
  var S = {
    session: null,
    user: null,
    householdId: null,
    casaWarnFilter: null, // filtro de Gastos Fijos que abre el aviso de Balance
    household: null,
    members: [],
    children: [],
    expenses: [],
    settlements: [],
    debts: [],
    debtPayments: [],
    editingDebtId: null,
    payDebtId: null,
    payDebtFull: false,
    agenda: null,
    agendaError: '',
    agendaRows: [],
    agendaCells: [],
    agendaEvents: [],
    agendaMissing: false,
    agendaWeeks: [],
    agendaWeeksMissing: true,
    budgetCycles: [],
    cycleEdit: false,
    agendaEdit: null,
    agendaView: null,
    weekStart: null,
    agendaDate: null, // día abierto en la vista Diaria (null = hoy)
    installments: [],
    movements: [],
    openDebtId: null,
    movementKind: null,
    houseItems: [],
    housePayments: [],
    housePayItem: null,
    shoppingItems: [],
    shopBuyId: null,
    shopEditId: null,
    shopOpen: { compra: false, extra: false },
    shopFinishOpen: false,
    houseSchedule: [],
    houseEditId: null,
    houseDraft: null, // datos de un gasto extra copiado a Gastos fijos ("Copiar a Gastos fijos")
    movementCopyId: null, // gasto extra con el selector "Copiar a otro mes" abierto
    ticketItemId: null,
    ticketEditId: null,
    ticketListOpen: {}, // listado de compras del supermercado desplegado (por gasto)
    ticketRead: null,
    welcomeShown: false,
    geminiModels: null,
    debtLedger: [],
    debtPlans: [],
    planItems: [],
    planPayments: [],
    planAllocs: [],
    ledgerPayments: [],
    houseChangeLog: [],
    transferOpen: false,
    infoCasa: false,
    houseOpen: {},
    movOpen: {},
    balInfo: {},
    balTile: null,
    balOpen: {},
    debtForgiveness: [],
    transferPicks: [],
    ticketTargetId: null,
    viewMonth: null,
    tab: 'casa',
    editingId: null,
    filterMonth: null,
    filterChild: '',
    showSettlement: false,
    authMode: 'login'
  };
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
    'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var toastTimer = null;

  // ---------- utilidades ----------
  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function currentMonth() { return todayIso().slice(0, 7); }

  function monthLabel(ym) {
    var p = ym.split('-');
    return MESES[parseInt(p[1], 10) - 1] + ' ' + p[0];
  }

  function fmtDate(iso) {
    var p = iso.split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }

  function errMsg(e) {
    var m = (e && e.message) ? e.message : 'Ha ocurrido un error';
    if (/Invalid login credentials/i.test(m)) return 'Email o contraseña incorrectos';
    if (/already registered/i.test(m)) return 'Ese email ya está registrado';
    if (/Password should be/i.test(m)) return 'La contraseña debe tener al menos 6 caracteres';
    return m;
  }

  function toast(msg, isError) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast'; }, 3500);
  }

  function showView(name) {
    ['loading', 'auth', 'setup', 'main'].forEach(function (v) {
      $('view-' + v).classList.toggle('hidden', v !== name);
    });
  }

  function setBusy(form, busy) {
    var btns = form.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) btns[i].disabled = busy;
  }

  function failForm(form, e) {
    setBusy(form, false);
    if (/for_who/.test(errMsg(e))) { toast('Para guardar "Para quién" falta ejecutar el SQL 33 en Supabase', true); return; }
    if (/split_tbd/.test(errMsg(e))) { toast('Para usar "A determinar" falta ejecutar el SQL 31 en Supabase', true); return; }
    if (/agenda_events_kind_check/.test(errMsg(e))) { toast('Para guardar citas y cumpleaños falta ejecutar el SQL 44 en Supabase', true); return; }
    if (/todo_items/.test(errMsg(e))) { toast('Para usar Tareas falta ejecutar el SQL 43 en Supabase', true); return; }
    if (/house_items_group_name_check/.test(errMsg(e))) { toast('Para usar los gastos personales falta ejecutar el SQL 37 en Supabase', true); return; }
    toast(errMsg(e), true);
  }

  function displayNameFromSession() {
    var m = S.user && S.user.user_metadata;
    return (m && m.display_name) ? m.display_name : 'Yo';
  }

  // ---------- datos y helpers ----------
  function meId() { return S.user ? S.user.id : null; }

  function memberRow(uid) {
    for (var i = 0; i < S.members.length; i++) {
      if (S.members[i].user_id === uid) return S.members[i];
    }
    return null;
  }

  function partnerRow() {
    for (var i = 0; i < S.members.length; i++) {
      if (S.members[i].user_id !== meId()) return S.members[i];
    }
    return null;
  }

  // Nombres de la pareja que se muestran de otra forma en mi usuario.
  var PARTNER_ALIASES = { 'florys': 'Florencia' };

  function partnerAlias(n) {
    var k = String(n || '').trim().toLowerCase();
    return PARTNER_ALIASES[k] || n;
  }

  // Nombre guardado (p. ej. en la agenda) -> nombre que veo yo.
  function shownName(n) {
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (m.real_name && m.real_name === n) return m.display_name;
    }
    return n;
  }

  // Nombre que veo yo -> nombre guardado, para que la otra persona lo siga viendo a su manera.
  function storedName(n) {
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (m.real_name && m.display_name === n) return m.real_name;
    }
    return n;
  }

  function memberName(uid) {
    var r = memberRow(uid);
    return r ? r.display_name : 'Pareja';
  }

  function partnerName() {
    var p = partnerRow();
    return p ? p.display_name : 'Pareja';
  }

  function otherId(uid) {
    if (uid === meId()) {
      var p = partnerRow();
      return p ? p.user_id : null;
    }
    return meId();
  }

  function childName(id) {
    if (!id) return 'General';
    for (var i = 0; i < S.children.length; i++) {
      if (S.children[i].id === id) return S.children[i].name;
    }
    return 'General';
  }

  function splitText(e) {
    if (e.split_pct === 50) return '50% / 50%';
    var other = otherId(e.split_member);
    return memberName(e.split_member) + ' ' + e.split_pct + '% · ' +
      (other ? memberName(other) : 'Pareja') + ' ' + (100 - e.split_pct) + '%';
  }

  // Pagos de Casa y niños como filas de Gastos (fuente única: house_payments, no se copian).
  function houseAsExpenses(month) {
    var out = [];
    S.housePayments.forEach(function (hp) {
      // Se cuenta en el mes en que se pagó (fecha de pago), igual que el filtro de Gastos.
      if (month && payMonth(hp) !== month) return;
      if (houseOnCard(hp)) return; // con tarjeta de crédito: se reparte cuando se pague la deuda
      var it = S.houseItems.filter(function (i) { return i.id === hp.item_id; })[0];
      if (!it) return;
      out.push({
        _house: true, _group: houseGroupKey(it), _groupLabel: houseGroupLabel(it),
        id: 'hp-' + hp.id, description: it.name,
        category: houseGroupLabel(it),
        expense_date: hp.paid_on, amount_cents: hp.amount_cents,
        paid_by: hp.paid_by, payment_method: hp.payment_method, receipt_path: hp.receipt_path || null,
        split_pct: it.split_pct, split_member: it.split_member, child_id: null
      });
    });
    return out;
  }

  function filteredExpenses() {
    var real = S.expenses.filter(function (e) {
      if (S.filterMonth && cycleMonthOf(e.expense_date) !== S.filterMonth) return false;
      return GF.matchesFilter(e, null, S.filterChild);
    });
    if (S.filterChild && S.filterChild !== 'general') return real;
    return real.concat(houseAsExpenses(S.filterMonth));
  }

  function sumCents(list) {
    var t = 0;
    list.forEach(function (e) { t += e.amount_cents; });
    return t;
  }

  function loadAll() {
    // loadAllBase devuelve si hay hogar; loadChangeLog no debe cambiar ese valor.
    return loadAllBase().then(function (hasHousehold) {
      return loadChangeLog().then(function () { return hasHousehold; });
    });
  }

  // Registro de cambios en gastos fijos (tabla house_change_log). Si falta la tabla, no rompe nada.
  function loadChangeLog() {
    if (!S.householdId) return Promise.resolve();
    return sb.from('house_change_log').select('*').eq('household_id', S.householdId)
      .order('created_at', { ascending: false }).limit(30).then(function (r) {
        S.houseChangeLog = r.error ? [] : (r.data || []);
      }).catch(function () { S.houseChangeLog = []; });
  }

  // Lo que tiene que aportar cada uno en un mes, según los gastos fijos actuales.
  function houseImpact(month) {
    var o = {};
    S.members.forEach(function (m) { o[m.user_id] = transferTotalFor(m.user_id, month); });
    return o;
  }

  // Guarda una línea en el registro cuando cambia un gasto fijo: qué cambió y cuánto cambia cada aportación.
  function writeHouseLog(name, prevIt, before, payload, isNew) {
    var parts = [];
    if (isNew) parts.push('gasto nuevo');
    if (payload.note) parts.push(payload.note);
    if (prevIt && payload.amount_cents != null && payload.amount_cents !== prevIt.amount_cents) {
      parts.push('importe ' + GF.formatCents(prevIt.amount_cents) + ' → ' + GF.formatCents(payload.amount_cents));
    }
    if (prevIt && payload.split_pct != null && payload.split_pct !== prevIt.split_pct) {
      parts.push('reparto ' + prevIt.split_pct + ' % → ' + payload.split_pct + ' %');
    }
    if (prevIt && payload.group_name && payload.group_name !== prevIt.group_name) parts.push('grupo cambiado');
    if (!parts.length) return Promise.resolve();
    var month = viewMonth();
    var after = houseImpact(month);
    var impact = {};
    S.members.forEach(function (m) {
      impact[m.user_id] = { before: before[m.user_id] || 0, after: after[m.user_id] || 0 };
    });
    return sb.from('house_change_log').insert({
      household_id: S.householdId, created_by: meId(), item_name: name,
      summary: parts.join(' · '), month: month, impact: impact
    }).then(function () { return loadChangeLog(); }).catch(function () {});
  }

  function loadAllBase() {
    return sb.from('household_members').select('user_id, household_id, display_name, monthly_contribution_cents').then(function (r) {
      if (r.error) throw r.error;
      var rows = r.data || [];
      var mine = null;
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].user_id === meId()) mine = rows[i];
      }
      if (!mine) return false;
      S.householdId = mine.household_id;
      // Cada usuario ve a su pareja con el nombre que prefiera (sin tocar el nombre
      // que la pareja tiene puesto para sí misma): se cambia solo en la vista local.
      rows.forEach(function (m) {
        m.real_name = m.display_name;
        if (m.user_id !== meId()) m.display_name = partnerAlias(m.display_name);
      });
      S.members = rows;
      var hid = S.householdId;
      return Promise.all([
        sb.from('households').select('*').eq('id', hid).single(),
        sb.from('children').select('*').eq('household_id', hid).order('position', { ascending: true }),
        sb.from('expenses').select('*').eq('household_id', hid)
          .order('expense_date', { ascending: false }).order('created_at', { ascending: false }),
        sb.from('settlements').select('*').eq('household_id', hid)
          .order('paid_on', { ascending: false }).order('created_at', { ascending: false }),
        sb.from('debts').select('*').eq('household_id', hid).order('created_at', { ascending: true }),
        sb.from('debt_payments').select('*').eq('household_id', hid)
          .order('paid_on', { ascending: false }).order('created_at', { ascending: false }),
        sb.from('debt_installments').select('*').eq('household_id', hid).order('number', { ascending: true }),
        sb.from('account_movements').select('*').eq('household_id', hid)
          .order('movement_date', { ascending: false }).order('created_at', { ascending: false }),
        sb.from('house_items').select('*').eq('household_id', hid).order('name', { ascending: true }),
        sb.from('house_payments').select('*').eq('household_id', hid),
        sb.from('shopping_items').select('*').eq('household_id', hid).order('created_at', { ascending: true }),
        sb.from('house_schedule').select('*').eq('household_id', hid).order('due_month', { ascending: true }),
        sb.from('transfer_picks').select('*').eq('household_id', hid)
      ]).then(function (res) {
        for (var j = 0; j < res.length; j++) {
          if (res[j].error) throw res[j].error;
        }
        S.household = res[0].data;
        S.children = res[1].data || [];
        S.expenses = res[2].data || [];
        S.settlements = res[3].data || [];
        S.debts = res[4].data || [];
        S.debtPayments = res[5].data || [];
        S.installments = res[6].data || [];
        S.movements = (res[7].data || []).map(readMovement);
        S.houseItems = res[8].data || [];
        S.housePayments = res[9].data || [];
        S.shoppingItems = res[10].data || [];
        S.houseSchedule = res[11].data || [];
        S.transferPicks = res[12].data || [];
        // Tablas nuevas (archivos 15 y 16): si aún no existen, la app sigue funcionando sin ellas.
        return Promise.all([
          sb.from('debt_ledger').select('*').eq('household_id', S.householdId),
          sb.from('debt_forgiveness').select('*').eq('household_id', S.householdId),
          sb.from('agenda_rows').select('*').eq('household_id', S.householdId).order('line', { ascending: true }),
          sb.from('agenda_cells').select('*').eq('household_id', S.householdId),
          sb.from('agenda_events').select('*').eq('household_id', S.householdId).order('start_date', { ascending: true }),
          sb.from('budget_cycles').select('*').eq('household_id', S.householdId),
          sb.from('agenda_weeks').select('*').eq('household_id', S.householdId),
          sb.from('payment_methods').select('*').eq('household_id', S.householdId).order('position', { ascending: true }),
          sb.from('todo_items').select('*').eq('household_id', S.householdId).order('created_at', { ascending: true }),
          sb.from('month_closings').select('*').eq('household_id', S.householdId),
          sb.from('debt_plans').select('*').eq('household_id', S.householdId),
          sb.from('debt_plan_items').select('*').eq('household_id', S.householdId),
          sb.from('debt_plan_payments').select('*').eq('household_id', S.householdId),
          sb.from('debt_plan_allocs').select('*').eq('household_id', S.householdId),
          sb.from('debt_ledger_payments').select('*').eq('household_id', S.householdId)
        ]).then(function (r) {
          // Cierres de mes de "Cuentas entre vosotros" (archivo 49).
          S.closingsMissing = !!r[9].error;
          S.monthClosings = r[9].error ? [] : (r[9].data || []);
          // Lista To-Do de la agenda (archivo 43).
          S.todoMissing = !!r[8].error;
          S.todoItems = r[8].error ? [] : (r[8].data || []);
          // Formas de pago (archivo 29).
          S.payMethodsMissing = !!r[7].error;
          S.payMethods = r[7].error ? null : (r[7].data || []);
          // Semanas validadas (archivo 27). Sin esa tabla no se marca nada como sin confirmar.
          S.agendaWeeksMissing = !!r[6].error;
          S.agendaWeeks = r[6].error ? [] : (r[6].data || []).map(function (w) { return w.week_start; });
          S.budgetCycles = r[5].error ? [] : (r[5].data || []);
          S.debtLedger = r[0].error ? [] : (r[0].data || []);
          S.debtForgiveness = r[1].error ? [] : (r[1].data || []);
          // Planes de pago de las diferencias (versión 225, archivo 56). Sin tablas, la app sigue igual.
          S.debtPlans = r[10].error ? [] : (r[10].data || []);
          S.planItems = r[11].error ? [] : (r[11].data || []);
          S.planPayments = r[12].error ? [] : (r[12].data || []);
          S.planAllocs = r[13].error ? [] : (r[13].data || []);
          S.ledgerPayments = r[14].error ? [] : (r[14].data || []);
          // Agenda semanal (archivo 22).
          S.agendaMissing = !!(r[2].error || r[3].error || r[4].error);
          S.agendaRows = r[2].error ? [] : (r[2].data || []);
          S.agendaCells = r[3].error ? [] : (r[3].data || []);
          S.agendaEvents = r[4].error ? [] : (r[4].data || []);
          return syncCardCharges().then(syncTicketSplits).then(syncPayWhen).then(function () { return true; });
        });
      });
    });
  }

  function route() {
    if (!S.session) {
      S.user = null;
      showView('auth');
      return Promise.resolve();
    }
    S.user = S.session.user;
    return loadAll().then(function (hasHousehold) {
      if (!hasHousehold) {
        // Si llegó con un enlace de invitación, entra directamente al hogar.
        return tryJoinWithInvite().then(function (ok) { if (ok) return route(); showView('setup'); });
      }
      showView('main');
      renderAll();
      // Contraseña temporal: si la cuenta lo tiene marcado, se ofrece cambiarla (o mantenerla) antes de nada.
      if (S.user && S.user.user_metadata && S.user.user_metadata.must_change_password && !isKids()) {
        S.welcomeShown = true;
        openPasswordChange();
        return;
      }
      if (!S.welcomeShown && !isKids()) {
        S.welcomeShown = true;
        renderWelcome();
      }
    }).catch(function (e) {
      $('loading-text').textContent = errMsg(e);
      showView('loading');
    });
  }

  // ---------- renderizado ----------
  function renderAll() {
    var tv = document.getElementById('top-version');
    if (tv) tv.textContent = 'v' + verLabel(APP_VERSION);
    applyKidsMode();
    // Título: imagen 'Family Management App' (clara u oscura según el tema); en modo niños, texto.
    $('household-title').classList.toggle('is-kids', isKids());
    $('title-kids').classList.toggle('hidden', !isKids());
    if (S.tab === 'form') S.tab = 'gastos';
    setTab(S.tab);
  }

  // La barra superior queda fija siempre (versión 151): ya no se esconde al hacer scroll ni al tocar.

  function setTab(tab) {
    if (isKids() && KIDS_TABS.indexOf(tab) < 0) tab = 'agenda';
    if (tab !== 'casa') S.casaWarnFilter = null;
    if (tab !== 'gastos') S.extraTbdOnly = false;
    S.tab = tab;
    document.body.classList.toggle('on-agenda', tab === 'agenda');
    document.body.classList.toggle('on-listas', tab === 'listas');
    $('sheet-open').classList.toggle('hidden', isKids() || ['casa', 'gastos', 'balance', 'saldo', 'resumen', 'listas', 'deudas'].indexOf(tab) < 0);
    $('charts-open').classList.toggle('hidden', isKids() || CHART_TABS.indexOf(tab) < 0);
    if ($('charts')) $('charts').classList.add('hidden');
    var map = { gastos: 'tab-gastos', resumen: 'tab-resumen', saldo: 'tab-saldo', deudas: 'tab-deudas', agenda: 'tab-agenda', casa: 'tab-casa', balance: 'tab-balance', listas: 'tab-listas', ajustes: 'tab-ajustes', form: 'tab-form' };
    Object.keys(map).forEach(function (k) {
      $(map[k]).classList.toggle('hidden', k !== tab);
    });
    var btns = document.querySelectorAll('.bottom-nav [data-tab]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute('data-tab') === tab);
    }
    // Gastos Extra usa el selector de mes común (como Gastos Fijos y Balance); la barra de filtros queda para Resumen.
    $('filter-bar').classList.toggle('hidden', tab !== 'resumen');
    renderTab();
    window.scrollTo(0, 0);
  }

  function renderTab() {
    if (!S.household) return;
    if (S.tab === 'gastos' || S.tab === 'resumen') renderFilters();
    if (S.tab === 'gastos') renderGastos();
    else if (S.tab === 'resumen') renderResumen();
    else if (S.tab === 'saldo') renderSaldo();
    else if (S.tab === 'deudas') renderDeudas();
    else if (S.tab === 'agenda') renderAgenda();
    else if (S.tab === 'casa') renderCasa();
    else if (S.tab === 'balance') renderBalance();
    else if (S.tab === 'listas') renderListas();
    else if (S.tab === 'ajustes') renderAjustes();
  }

  function renderFilters() {
    if (S.filterMonth === null) S.filterMonth = budgetMonth();
    var months = GF.monthsFrom(S.expenses.concat(houseAsExpenses(null)).map(function (e) {
      return { expense_date: cycleMonthOf(e.expense_date) + '-01' };
    }), budgetMonth());
    if (S.filterMonth && months.indexOf(S.filterMonth) < 0) {
      months.push(S.filterMonth);
      months.sort();
      months.reverse();
    }
    var mh = '<option value="">Todos los meses</option>';
    months.forEach(function (m) {
      mh += '<option value="' + m + '"' + (m === S.filterMonth ? ' selected' : '') + '>' + esc(monthLabel(m)) + '</option>';
    });
    $('filter-month').innerHTML = mh;

    var ch = '<option value="">Todos los hijos</option>' +
      '<option value="general"' + (S.filterChild === 'general' ? ' selected' : '') + '>General</option>';
    S.children.forEach(function (c) {
      ch += '<option value="' + esc(c.id) + '"' + (c.id === S.filterChild ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    });
    $('filter-child').innerHTML = ch;
  }

  function expenseItemHtml(e) {
    if (e._house) {
      return '<div class="item list-row grp-row"><div class="item-main">' +
        '<div class="item-title"><span class="grp-tag grp-tag-' + e._group + '">' + esc(e._groupLabel) + '</span>' +
        esc(e.description) + '</div>' +
        '<div class="item-sub">' + fmtDate(e.expense_date) + ' · Pagó: ' +
        (e.paid_by ? esc(memberName(e.paid_by)) : 'Cuenta común') + (e.payment_method ? ' · ' + esc(e.payment_method) : '') + '</div>' +
        '<div class="item-sub">Reparto: ' + esc(splitText(e)) + '</div></div>' +
        '<div class="item-amount">' + GF.formatCents(e.amount_cents) + '</div>' +
        (e.receipt_path ? '<button type="button" class="btn" data-action="view-receipt" data-path="' + esc(e.receipt_path) + '">Ticket</button>' : '') + '</div>';
    }
    // Línea de gasto con lápiz para editarla (como en la lista de compra).
    return '<div class="item list-row">' +
      '<div class="item-main">' +
      '<div class="item-title">' + esc(e.description) + '</div>' +
      '<div class="item-sub">' + fmtDate(e.expense_date) + ' · ' + esc(e.category) + ' · ' + esc(childName(e.child_id)) + '</div>' +
      '<div class="item-sub">Pagó: ' + esc(memberName(e.paid_by)) + ' · Reparto: ' + esc(splitText(e)) + '</div>' +
      '</div>' +
      '<div class="item-amount">' + GF.formatCents(e.amount_cents) + '</div>' +
      '<button type="button" class="btn" data-action="edit-expense" data-id="' + esc(e.id) + '" aria-label="Editar gasto">✎</button>' +
      '</div>';
  }

  // Bloques de Gastos: 70/30 juntos, 50/50 juntos, 100 % pareja y 100 % yo. Dentro, agrupados por categoría.
  var EXP_BLOCKS = ['b70', 'b50', 'bpartner', 'bme'];
  function expenseBlock(e) {
    if (e.split_pct === 50) return 'b50';
    if (e.split_pct === 100) return e.split_member === meId() ? 'bme' : 'bpartner';
    return 'b70';
  }
  function expenseBlockTitle(k) {
    if (k === 'b50') return 'Reparto 50 / 50';
    if (k === 'bpartner') return '100 % ' + partnerName();
    if (k === 'bme') return '100 % ' + memberName(meId());
    return 'Reparto 70 / 30';
  }
  function expenseCat(e) { return e.category || 'Sin categoría'; }

  function expenseBlocksHtml(list) {
    var html = '';
    EXP_BLOCKS.forEach(function (k) {
      var inBlock = list.filter(function (e) { return expenseBlock(e) === k; });
      if (!inBlock.length) return;
      html += '<h3>' + esc(expenseBlockTitle(k)) + ' · ' + GF.formatCents(sumCents(inBlock)) + '</h3>';
      var cats = [];
      inBlock.forEach(function (e) { if (cats.indexOf(expenseCat(e)) < 0) cats.push(expenseCat(e)); });
      cats.sort(function (x, y) { return x.localeCompare(y, 'es'); });
      cats.forEach(function (c) {
        var items = inBlock.filter(function (e) { return expenseCat(e) === c; });
        html += '<p class="cat-head">' + esc(c) + ' · ' + GF.formatCents(sumCents(items)) + '</p>';
        html += items.map(expenseItemHtml).join('');
      });
    });
    return html;
  }

  function renderGastos() {
    renderCuenta();
    // Lista antigua (gastos entre personas de la tabla expenses): solo se muestra si hay alguno ese mes.
    var month = S.filterMonth;
    var legacy = S.expenses.filter(function (e) { return cycleMonthOf(e.expense_date) === month; });
    $('gastos-total').classList.toggle('hidden', !legacy.length);
    $('list-expenses').classList.toggle('hidden', !legacy.length);
    if (!legacy.length) return;
    var list = filteredExpenses();
    $('gastos-total').textContent = list.length + (list.length === 1 ? ' gasto' : ' gastos') +
      ' · total ' + GF.formatCents(sumCents(list));
    if (!list.length) {
      $('list-expenses').innerHTML = '<p class="empty">No hay gastos con este filtro.</p>';
      return;
    }
    $('list-expenses').innerHTML = expenseBlocksHtml(list);
  }

  function renderResumen() {
    var list = filteredExpenses();
    var groups = S.children.map(function (c) { return { id: c.id, name: c.name }; });
    groups.push({ id: null, name: 'General' });

    var html = '<h3>Por hijo</h3><table class="table"><thead><tr><th>Hijo</th>' +
      '<th class="num">Gastos</th><th class="num">Importe</th></tr></thead><tbody>';
    groups.forEach(function (g) {
      var sub = list.filter(function (e) { return (e.child_id || null) === g.id; });
      html += '<tr><td>' + esc(g.name) + '</td><td class="num">' + sub.length + '</td><td class="num">' +
        GF.formatCents(sumCents(sub)) + '</td></tr>';
    });
    html += '<tr><th>Total</th><th class="num">' + list.length + '</th><th class="num">' +
      GF.formatCents(sumCents(list)) + '</th></tr></tbody></table>';

    var paidMe = 0, paidPartner = 0, shareMe = 0, sharePartner = 0;
    list.forEach(function (e) {
      var s = GF.splitAmount(e.amount_cents, e.split_pct);
      if (e.paid_by === meId()) paidMe += e.amount_cents;
      else paidPartner += e.amount_cents;
      if (e.split_member === meId()) { shareMe += s.bearer; sharePartner += s.rest; }
      else { sharePartner += s.bearer; shareMe += s.rest; }
    });
    html += '<h3>Reparto del periodo</h3><table class="table"><tbody>' +
      '<tr><td>Pagado por ti</td><td class="num">' + GF.formatCents(paidMe) + '</td></tr>' +
      '<tr><td>Pagado por ' + esc(partnerName()) + '</td><td class="num">' + GF.formatCents(paidPartner) + '</td></tr>' +
      '<tr><td>Te corresponde a ti</td><td class="num">' + GF.formatCents(shareMe) + '</td></tr>' +
      '<tr><td>Le corresponde a ' + esc(partnerName()) + '</td><td class="num">' + GF.formatCents(sharePartner) + '</td></tr>' +
      '</tbody></table>';
    $('resumen-content').innerHTML = html;
  }

  function renderSaldo() {
    var p = partnerRow();
    if (!p) {
      $('saldo-content').innerHTML = '<div class="card"><p>Tu pareja aún no se ha unido al hogar. ' +
        'Cuando se una, aquí verás quién debe a quién.</p><p>Código de invitación: <span class="code">' +
        esc(S.household.invite_code) + '</span></p></div>';
      return;
    }
    var r = GF.computeBalance(S.expenses, S.settlements, meId(), p.user_id);
    var html = '';
    if (!r.amount) {
      S.showSettlement = false;
      html += '<div class="card"><p class="big">Estáis en paz</p><p class="muted">No hay deudas pendientes.</p></div>';
    } else {
      html += '<div class="card"><p class="big">' + esc(memberName(r.debtorId)) + ' debe a ' +
        esc(memberName(r.creditorId)) + '</p><p class="huge">' + GF.formatCents(r.amount) + '</p>' +
        '<button type="button" class="btn primary block" data-action="toggle-settlement">' +
        (S.showSettlement ? 'Cerrar' : 'Registrar liquidación') + '</button></div>';
    }

    if (r.amount && S.showSettlement) {
      html += '<form id="settlement-form" class="card form">' +
        '<p class="big">' + (r.debtorId === meId()
          ? 'Vas a pagar a ' + esc(memberName(r.creditorId))
          : esc(memberName(r.debtorId)) + ' te paga a ti') + '</p>' +
        '<label>Importe (€)<input name="amount" inputmode="decimal" value="' + GF.centsToInput(r.amount) + '" required></label>' +
        '<label>Fecha<input name="date" type="date" value="' + todayIso() + '" required></label>' +
        '<label>Nota (opcional)<input name="note" maxlength="120" placeholder="Ej: transferencia"></label>' +
        '<input type="hidden" name="from" value="' + esc(r.debtorId) + '">' +
        '<input type="hidden" name="to" value="' + esc(r.creditorId) + '">' +
        '<button type="submit" class="btn primary block">Guardar liquidación</button>' +
        '</form>';
    }

    html += '<h3>Liquidaciones registradas</h3>';
    if (!S.settlements.length) html += '<p class="empty">Todavía no hay liquidaciones.</p>';
    S.settlements.forEach(function (st) {
      html += '<div class="item"><div class="item-main">' +
        '<div class="item-title">' + esc(memberName(st.from_member)) + ' pagó a ' + esc(memberName(st.to_member)) + '</div>' +
        '<div class="item-sub">' + fmtDate(st.paid_on) + (st.note ? ' · ' + esc(st.note) : '') + '</div>' +
        '</div><div class="item-amount">' + GF.formatCents(st.amount_cents) + '</div>' +
        trashBtnHtml('delete-settlement', st.id) +
        '</div>';
    });
    $('saldo-content').innerHTML = html;
  }

  function renderAjustes() {
    var v = document.getElementById('app-version');
    if (v) v.textContent = verLabel(APP_VERSION);
    var us = document.getElementById('update-status');
    if (us) {
      var um = null;
      try { um = localStorage.getItem('gf_update_msg'); } catch (e) { um = null; }
      us.textContent = (um ? um + ' · ' : '') + 'Versión instalada: ' + verLabel(APP_VERSION);
    }
    var me = memberRow(meId());
    $('profile-name').value = me ? me.display_name : '';
    $('profile-contrib').value = me ? GF.centsToInput(me.monthly_contribution_cents || 0) : '0,00';
    $('household-name').value = S.household.name;
    $('household-splits').value = splitRatiosText();
    $('methods-box').innerHTML = payMethodsAdminHtml();
    renderAgendaLinesForm();
    $('children-inputs').innerHTML = S.children.map(function (c, i) {
      return '<label class="inline">Hijo ' + (i + 1) + '<input id="child-name-' + (i + 1) + '" type="text" maxlength="40" value="' + esc(c.name) + '"></label>';
    }).join('') || '<p class="muted">Sin hijos todavía.</p>';
    // La invitación se ve siempre; si el hogar ya tiene dos miembros se avisa (solo caben dos).
    var pr = partnerRow();
    $('partner-name').value = pr ? pr.display_name : '';
    $('partner-name').disabled = !pr;
    $('invite-full').classList.toggle('hidden', !pr);
    if (pr) $('invite-full').textContent = 'El hogar ya tiene dos miembros (tú y ' + pr.display_name + '). Solo caben dos: para que entre otra persona hay que liberar ese hueco antes.';
    $('invite-code').textContent = S.household.invite_code;
  }

  // ---------- repartos (Ajustes > Hogar) ----------
  // Cada número es el reparto mayor: 50 = 50/50, 70 = 70/30, 60 = 60/40, 100 = 100/0.
  function splitRatios() {
    var o = S.household && S.household.split_options;
    var list = (o && o.length ? o : [50, 70, 100]).map(function (x) { return parseInt(x, 10); });
    return list.filter(function (x, i) { return x >= 50 && x <= 100 && list.indexOf(x) === i; })
      .sort(function (a, b) { return a - b; });
  }

  // Nombre corto para los textos de reparto (Florencia / Florys -> Flor).
  function shortName(n) {
    n = String(n || '').trim();
    if (/^flor/i.test(n)) return 'Flor';
    return n.split(/\s+/)[0] || 'pareja';
  }

  // Opciones de reparto para los formularios: [valor 'pct|miembro', texto, mi parte].
  function splitChoices(withHundred) {
    var me = meId();
    var p = partnerRow();
    var pn = shortName(p ? p.display_name : 'pareja');
    var out = [];
    splitRatios().forEach(function (r) {
      if (r === 50) out.push(['50|', '50% yo / 50% ' + pn, 50]);
      else if (r === 100) {
        if (!withHundred) return;
        out.push(['100|' + me, '100% yo', 100]);
        if (p) out.push(['100|' + p.user_id, '100% ' + pn, 0]);
      } else {
        var q = 100 - r;
        out.push([r + '|' + me, r + '% yo / ' + q + '% ' + pn, r]);
        out.push([q + '|' + me, q + '% yo / ' + r + '% ' + pn, q]);
      }
    });
    // "A determinar": se guarda como 50 / 50 provisional con split_tbd = true (SQL 31).
    out.push(['tbd|', 'A determinar', 'tbd']);
    return out;
  }

  // Valor del selector de reparto para un gasto guardado (tiene en cuenta "A determinar").
  function splitSelOf(x) {
    return x && x.split_tbd ? 'tbd|' : splitValueOf(x.split_pct, x.split_member);
  }

  // Convierte el valor del selector ("70|uid", "50|", "tbd|") en columnas para guardar.
  function splitPayload(val) {
    var parts = String(val || '50|').split('|');
    if (parts[0] === 'tbd') return { split_pct: 50, split_member: null, split_tbd: true };
    return { split_pct: parseInt(parts[0], 10), split_member: parts[1] || null, split_tbd: false };
  }

  // split_tbd solo se envía si se eligió "A determinar" o si la columna ya existe (SQL 31).
  function applySplit(payload, val, rows) {
    var sp = splitPayload(val);
    payload.split_pct = sp.split_pct;
    payload.split_member = sp.split_member;
    if (sp.split_tbd || (rows || []).some(function (x) { return 'split_tbd' in x; })) payload.split_tbd = sp.split_tbd;
    return payload;
  }

  // Valor canónico de un reparto guardado (siempre relativo a mí, salvo el 100 %).
  function splitValueOf(pct, member) {
    if (pct === 50) return '50|';
    if (pct === 100) return '100|' + member;
    if (pct === 0) return '100|' + otherId(member);
    return (member === meId() ? pct : 100 - pct) + '|' + meId();
  }

  function splitOptionsHtml(withHundred, selected) {
    var list = splitChoices(withHundred);
    if (selected && selected !== 'tbd|' && !list.some(function (o) { return o[0] === selected; })) {
      var mine = parseInt(selected.split('|')[0], 10);
      list.push([selected, mine + ' % yo / ' + (100 - mine) + ' %', mine]);
    }
    return list.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (o[0] === (selected || '50|') ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('');
  }

  // Texto de Ajustes: "50/50, 70/30, 100/0".
  function splitRatiosText() {
    return splitRatios().map(function (r) { return r + '/' + (100 - r); }).join(', ');
  }

  function parseSplitRatios(text) {
    var out = [];
    var bad = false;
    String(text || '').split(/[,;\s]+/).forEach(function (part) {
      if (!part) return;
      var a = parseInt(part.split(/[\/-]/)[0], 10);
      if (isNaN(a) || a < 0 || a > 100) { bad = true; return; }
      var r = Math.max(a, 100 - a);
      if (out.indexOf(r) < 0) out.push(r);
    });
    if (bad || !out.length) return null;
    return out.sort(function (x, y) { return x - y; });
  }

  // ---------- deudas ----------
  function memberOptions(selected, emptyLabel) {
    var html = '';
    if (emptyLabel) {
      html += '<option value=""' + (!selected ? ' selected' : '') + '>' + esc(emptyLabel) + '</option>';
    }
    S.members.forEach(function (m) {
      html += '<option value="' + esc(m.user_id) + '"' + (selected === m.user_id ? ' selected' : '') + '>' +
        esc(m.display_name) + '</option>';
    });
    return html;
  }

  function debtAssignedText(d) {
    return d.assigned_to ? 'Asignada a ' + esc(memberName(d.assigned_to)) : 'Compartida 50 / 50';
  }

  // Quién paga: la cuenta común (null en la base de datos) o un miembro.
  var COMMON_ACCOUNT = 'Cuenta común Santander';
  var PAY_METHODS = ['Domiciliado', 'Transferencia', 'Tarjeta Diego', 'Tarjeta Florencia', 'Tarjeta Común'];

  function payerName(uid) {
    return uid ? memberName(uid) : COMMON_ACCOUNT;
  }

  // Cuenta de un gasto extra (account_movements.member_id): vacío = cuenta común (Santander);
  // un miembro = lo pagó con su tarjeta ING personal.
  var PERSONAL_SPLIT_MODE = 'reparto'; // 'reparto' (según cada gasto), 'mitad' o 'totales'

  function accountLabel(uid) {
    return uid ? 'Tarjeta ING de ' + memberName(uid) : 'Cuenta común (Santander)';
  }

  function accountShort(uid) {
    return uid ? 'ING ' + memberName(uid) : 'Cuenta común';
  }

  function accountOptions(selected) {
    return '<option value=""' + (!selected ? ' selected' : '') + '>' + esc(accountLabel(null)) + '</option>' +
      S.members.map(function (m) {
        return '<option value="' + esc(m.user_id) + '"' + (selected === m.user_id ? ' selected' : '') + '>' + esc(accountLabel(m.user_id)) + '</option>';
      }).join('');
  }

  // Etiqueta de color con la cuenta: común, o la tarjeta personal de cada uno (un color por persona).
  function accountTagHtml(uid) {
    var idx = -1;
    S.members.forEach(function (m, i) { if (m.user_id === uid) idx = i; });
    return '<span class="acc-tag ' + (!uid ? 'comun' : 'p' + (idx < 0 ? 0 : idx % 2)) + '">' + esc(accountShort(uid)) + '</span>';
  }

  // Gasto extra privado (SQL 40): pagado con la tarjeta personal de alguien y 100 % suyo.
  // Solo lo ve quien lo pagó (la base de datos no se lo da a la otra persona).
  function isPrivateMovement(x) {
    if (!x || x.kind !== 'salida' || !x.member_id || x.split_tbd) return false;
    return (x.split_pct === 100 && x.split_member === x.member_id) ||
      (x.split_pct === 0 && !!x.split_member && x.split_member !== x.member_id);
  }

  var PRIVATE_TAG = '<span class="priv-tag" title="Solo lo ves tú">🔒 Solo tú</span>';
  // Gasto extra personal (100 % de quien lo pagó con su tarjeta). Desde la versión 179 lo ven los dos (SQL 51).
  var PERSONAL_TAG = '<span class="priv-tag" title="100 % de quien lo pagó">Personal</span>';

  // Balance: si los gastos de las tarjetas personales cuentan o no (se guarda en este dispositivo).
  // De momento las tarjetas personales no cuentan en ningún balance (interruptor y bloque ocultos).
  var SHOW_PERSONAL_CARDS = false;

  function hidePartnerPersonal() {
    try { return localStorage.getItem('gf_hide_partner_personal') === '1'; } catch (e) { return false; }
  }

  function balIncludePersonal() {
    if (!SHOW_PERSONAL_CARDS) return false;
    try { return localStorage.getItem('gf_bal_personal') === '1'; } catch (e) { return false; }
  }

  function payerOptions(selected) {
    var html = '<option value=""' + (!selected ? ' selected' : '') + '>' + esc(COMMON_ACCOUNT) + '</option>';
    S.members.forEach(function (m) {
      html += '<option value="' + esc(m.user_id) + '"' + (selected === m.user_id ? ' selected' : '') + '>' +
        esc(m.display_name) + '</option>';
    });
    return html;
  }

  // "Quién pagó" de un gasto fijo personal: además, "cuenta común, con el aporte de su dueño" (own_contribution, SQL 55).
  function housePayerOptions(it, selected, covered) {
    var owner = soleOwnerOf(it);
    if (!owner || !canCoverPayments()) return payerOptions(selected);
    return payerOptions(covered ? 'aporte' : selected) + '<option value="aporte"' + (covered ? ' selected' : '') + '>' +
      esc(COMMON_ACCOUNT) + ', con el aporte de ' + esc(memberName(owner)) + '</option>';
  }
  function canCoverPayments() {
    return S.housePayments.some(function (hp) { return 'own_contribution' in hp; });
  }

  // Formas de pago: las de Ajustes (tabla payment_methods, archivo 29) o, sin ella, la lista fija.
  function payMethods() {
    if (S.payMethods && S.payMethods.length) return S.payMethods;
    return PAY_METHODS.map(function (n) { return { name: n, last4: null, owner: null }; });
  }

  function payMethodByName(name) {
    return payMethods().filter(function (m) { return m.name === name; })[0] || null;
  }

  // Tarjeta de crédito que suma a una deuda (archivo 47): devuelve la deuda si el gasto con esa forma de pago
  // y esa fecha va a la deuda (y no a la cuenta común). null si no.
  function cardDebtFor(methodName, dateIso) {
    if (!methodName) return null;
    var m = payMethodByName(methodName);
    if (!m || !m.debt_id) return null;
    if (m.debt_since && dateIso && dateIso < m.debt_since) return null;
    return S.debts.filter(function (d) { return d.id === m.debt_id; })[0] || null;
  }
  function houseOnCard(hp) { return !!(hp && cardDebtFor(hp.payment_method, hp.paid_on)); }
  // Etiqueta "→ deuda <nombre>" para lo pagado con una tarjeta de crédito que suma a una deuda.
  function cardTagHtml(methodName, dateIso) {
    var d = cardDebtFor(methodName, dateIso);
    return d ? '<span class="acc-tag card" title="No es un gasto de este mes: se pagará con la deuda">→ ' + esc(d.name) + '</span>' : '';
  }
  // El pago de un gasto fijo en un mes va a la tarjeta de crédito (deuda), no a este mes.
  function houseMonthOnCard(itemId, month) { return houseOnCard(housePaymentOf(itemId, month)); }
  // Gastos que se pagan por fuera de la cuenta común (tarjeta de crédito personal): no entran en lo que se transfiere ni en el PDF.
  function outsideTransfer(it) {
    return /Tarjeta\s+Cr[eé]dito\s+ING/i.test(String(it.name || '')) && /para\s+Florencia/i.test(String(it.name || ''));
  }
  function notTransferred(it, month) { return houseMonthOnCard(it.id, month) || outsideTransfer(it); }
  // Ticket del súper (gasto fijo por tickets) pagado con una tarjeta de crédito (versión 178): el súper ya está en
  // "Lo que transfiero" de los dos, así que no suma a la deuda de la tarjeta (se pagaría dos veces). Cuenta como
  // salida de la cuenta común: el Santander devuelve ese dinero a la tarjeta con una transferencia (que no se apunta).
  function superCardTicket(x) {
    if (!x || x.kind !== 'salida' || !x.house_item_id) return false;
    var it = S.houseItems.filter(function (h) { return h.id === x.house_item_id; })[0];
    return !!(it && it.tickets && cardDebtFor(x.payment_method, x.movement_date));
  }
  // Gasto extra previsto (aún sin confirmar): no cuenta en el Balance de la cuenta común hasta que se valide.
  function isPrevisto(x) {
    return !x.validated && /\(previsto, pendiente de confirmar\)/.test(x.description || '');
  }
  function movOnCard(x) { return !!(x && x.kind === 'salida' && cardDebtFor(x.payment_method, x.movement_date) && !superCardTicket(x)); }
  // Gasto que sale de la cuenta común (o que el Santander tiene que devolver a una tarjeta de crédito).
  function paidByPerson(x) { return !!(x.member_id && !superCardTicket(x)); }

  // Los tickets del súper (y demás gastos fijos por tickets) siguen el reparto de su gasto fijo: si cambia el
  // reparto del gasto, los tickets del mes actual en adelante se ponen igual. Los meses pasados no se tocan.
  function syncTicketSplits() {
    var from = cycleMonthOf(todayIso());
    var ops = [];
    S.movements.forEach(function (x) {
      if (!x.house_item_id || movementMonth(x) < from) return;
      var it = S.houseItems.filter(function (h) { return h.id === x.house_item_id; })[0];
      if (!it || !it.tickets) return;
      if (x.split_pct === it.split_pct && (x.split_member || null) === (it.split_member || null) && !x.split_tbd) return;
      var upd = { split_pct: it.split_pct, split_member: it.split_member || null };
      if ('split_tbd' in x) upd.split_tbd = false;
      Object.assign(x, upd);
      ops.push(sb.from('account_movements').update(upd).eq('id', x.id));
    });
    if (!ops.length) return Promise.resolve(false);
    return Promise.all(ops).then(function (rs) {
      rs.forEach(function (r) { if (r.error) console.warn('reparto ticket', r.error); });
      return true;
    }).catch(function (e) { console.warn('reparto tickets', e); return false; });
  }

  // Gastos fijos sin fecha de pago (pay_when, SQL 22): se rellena con el día del último pago (versión 175),
  // para que "Lo que transfiero" sepa en qué tramo del mes entra. Si se cambia a mano, ya no se toca.
  function syncPayWhen() {
    var ops = [];
    S.houseItems.forEach(function (it) {
      if (!('pay_when' in it) || it.pay_when || it.tickets) return;
      var last = null;
      S.housePayments.forEach(function (hp) {
        if (hp.item_id === it.id && hp.paid_on && (!last || hp.paid_on > last)) last = hp.paid_on;
      });
      if (!last) return;
      var day = String(parseInt(last.slice(8, 10), 10));
      it.pay_when = day;
      ops.push(sb.from('house_items').update({ pay_when: day }).eq('id', it.id).is('pay_when', null));
    });
    if (!ops.length) return Promise.resolve(false);
    return Promise.all(ops).then(function () { return true; }, function () { return false; });
  }

  // Aviso de Balance: súper pagado con tarjeta de crédito este mes, que el Santander tiene que devolver a la tarjeta.
  function superCardNoticeHtml(month) {
    var by = {};
    S.movements.forEach(function (x) {
      if (movementMonth(x) !== month || !superCardTicket(x)) return;
      var k = x.payment_method;
      by[k] = (by[k] || 0) + x.amount_cents;
    });
    return Object.keys(by).map(function (k) {
      return '<div class="warn-link super-card">🛒 Súper pagado con <b>' + esc(k) + '</b>: <b>' + GF.formatCents(by[k]) + '</b>. ' +
        'Ya está en el presupuesto del súper, así que no suma a la deuda de la tarjeta. Transfiere esa cantidad del Santander a la tarjeta ' +
        '(esa transferencia no la apuntes: ya está restada aquí).</div>';
    }).join('');
  }

  // Mantiene los cargos de tarjeta en su deuda: uno por cada gasto fijo pagado o gasto extra hecho con una
  // forma de pago que suma a una deuda. Si el gasto cambia de importe, fecha o forma de pago, se ajusta.
  function syncCardCharges() {
    if (!S.payMethods || !S.payMethods.some(function (m) { return 'debt_id' in m; })) return Promise.resolve(false);
    var want = [];
    S.housePayments.forEach(function (hp) {
      var d = cardDebtFor(hp.payment_method, hp.paid_on);
      if (!d) return;
      var it = S.houseItems.filter(function (h) { return h.id === hp.item_id; })[0];
      want.push({ key: 'h' + hp.id, debt: d, house_payment_id: hp.id, movement_id: null, cents: hp.amount_cents,
        month: payMonth(hp), origin: (it ? it.name : 'Gasto fijo') + ' · ' + fmtDate(hp.paid_on) });
    });
    S.movements.forEach(function (x) {
      if (x.kind !== 'salida' || superCardTicket(x)) return;
      var d = cardDebtFor(x.payment_method, x.movement_date);
      if (!d) return;
      want.push({ key: 'm' + x.id, debt: d, house_payment_id: null, movement_id: x.id, cents: x.amount_cents,
        month: movementMonth(x), origin: (x.description || 'Gasto') + ' · ' + fmtDate(x.movement_date) });
    });
    var have = {};
    S.installments.forEach(function (x) {
      if (x.house_payment_id) have['h' + x.house_payment_id] = x;
      else if (x.movement_id) have['m' + x.movement_id] = x;
    });
    var ops = [];
    var nextNum = {};
    var numFor = function (debtId) {
      if (nextNum[debtId] === undefined) {
        nextNum[debtId] = instOf(debtId).reduce(function (mx, x) { return Math.max(mx, x.number); }, 0);
      }
      nextNum[debtId] += 1;
      return nextNum[debtId];
    };
    var wanted = {};
    want.forEach(function (w) {
      wanted[w.key] = true;
      var h = have[w.key];
      if (h && h.debt_id === w.debt.id) {
        if (h.amount_cents !== w.cents || h.due_month !== w.month || h.origin !== w.origin) {
          ops.push(sb.from('debt_installments').update({ amount_cents: w.cents, due_month: w.month, origin: w.origin }).eq('id', h.id));
        }
        return;
      }
      if (h) ops.push(sb.from('debt_installments').delete().eq('id', h.id));
      ops.push(sb.from('debt_installments').insert({
        debt_id: w.debt.id, household_id: S.householdId, number: numFor(w.debt.id), due_month: w.month,
        amount_cents: w.cents, house_payment_id: w.house_payment_id, movement_id: w.movement_id, origin: w.origin
      }));
    });
    Object.keys(have).forEach(function (k) {
      // Un cargo ya pagado no se borra (se perdería el pago).
      if (!wanted[k] && !have[k].paid_on) ops.push(sb.from('debt_installments').delete().eq('id', have[k].id));
    });
    if (!ops.length) return Promise.resolve(false);
    return Promise.all(ops).then(function (rs) {
      rs.forEach(function (r) { if (r.error && !/duplicate/i.test(r.error.message || '')) console.warn('cargo tarjeta', r.error); });
      return sb.from('debt_installments').select('*').eq('household_id', S.householdId).order('number', { ascending: true });
    }).then(function (r) {
      if (!r.error) S.installments = r.data || [];
      return true;
    }).catch(function (e) { console.warn('cargos tarjeta', e); return false; });
  }

  function methodOptions(selected) {
    var list = payMethods().slice();
    if (selected && !list.some(function (m) { return m.name === selected; })) list.push({ name: selected, last4: null });
    var first = list[0] ? list[0].name : '';
    return list.map(function (m) {
      return '<option value="' + esc(m.name) + '"' + (selected === m.name || (!selected && m.name === first) ? ' selected' : '') +
        '>' + esc(m.name + (m.last4 ? ' ·' + m.last4 : '')) + '</option>';
    }).join('');
  }

  // Ajustes > Formas de pago.
  function payMethodsAdminHtml() {
    if (S.payMethodsMissing) {
      return '<p class="muted">Para crear y editar formas de pago, ejecuta en Supabase <b>supabase/29_formas_de_pago.sql</b>.</p>';
    }
    var ownerOpts = function (sel) {
      return '<option value=""' + (!sel ? ' selected' : '') + '>Cuenta común</option>' + S.members.map(function (m) {
        return '<option value="' + esc(m.user_id) + '"' + (sel === m.user_id ? ' selected' : '') + '>Cuenta de ' + esc(m.display_name) + '</option>';
      }).join('');
    };
    var hasDebtCol = (S.payMethods || []).some(function (x) { return 'debt_id' in x; });
    var debtOpts = function (sel) {
      return '<option value=""' + (!sel ? ' selected' : '') + '>No suma a ninguna deuda</option>' + S.debts.map(function (d) {
        return '<option value="' + esc(d.id) + '"' + (sel === d.id ? ' selected' : '') + '>Suma a la deuda: ' + esc(d.name) + '</option>';
      }).join('');
    };
    var row = function (m) {
      return '<form class="pm-row" data-pm="' + esc(m ? m.id : 'new') + '">' +
        '<input name="pmname" maxlength="40" placeholder="Nombre (ej: Tarjeta Común Diego)" value="' + esc(m ? m.name : '') + '">' +
        '<div class="pm-line"><input name="pmlast4" inputmode="numeric" maxlength="4" placeholder="4 últimas" value="' + esc(m && m.last4 ? m.last4 : '') + '">' +
        '<select name="pmowner" aria-label="De qué cuenta sale">' + ownerOpts(m ? m.owner : null) + '</select></div>' +
        (hasDebtCol && S.debts.length
          ? '<div class="pm-line"><select name="pmdebt" aria-label="Tarjeta de crédito: suma a una deuda">' + debtOpts(m ? m.debt_id : null) + '</select>' +
            '<input name="pmsince" type="date" aria-label="Desde" title="Cuenta desde esta fecha" value="' + esc(m && m.debt_since ? m.debt_since : '') + '"></div>'
          : '') +
        '<div class="pm-line"><button type="submit" class="btn mini primary">' + (m ? 'Guardar' : 'Añadir') + '</button>' +
        (m ? '<button type="button" class="btn mini danger" data-action="pm-delete" data-id="' + esc(m.id) + '">Borrar</button>' : '') + '</div></form>';
    };
    return (S.payMethods || []).map(row).join('') + '<div class="tp-name">Nueva forma de pago</div>' + row(null);
  }

  function savePayMethod(form) {
    var id = form.getAttribute('data-pm');
    var name = form.elements.pmname.value.trim();
    var last4 = form.elements.pmlast4.value.trim();
    if (!name) { toast('Pon un nombre', true); return; }
    if (last4 && !/^\d{4}$/.test(last4)) { toast('Las últimas cifras son 4 números', true); return; }
    var payload = { name: name, last4: last4 || null, owner: form.elements.pmowner.value || null };
    if (form.elements.pmdebt) {
      payload.debt_id = form.elements.pmdebt.value || null;
      payload.debt_since = payload.debt_id ? (form.elements.pmsince.value || currentMonth() + '-01') : null;
    }
    var req = id === 'new'
      ? sb.from('payment_methods').insert(Object.assign({ household_id: S.householdId, position: (S.payMethods || []).length + 1 }, payload))
      : sb.from('payment_methods').update(payload).eq('id', id);
    req.then(function (r) {
      if (r.error) throw r.error;
      toast(id === 'new' ? 'Forma de pago añadida' : 'Forma de pago guardada');
      return loadAll();
    }).then(function () { renderAll(); setTab('ajustes'); }).catch(function (e) { toast(errMsg(e), true); });
  }

  function deletePayMethod(id) {
    if (!window.confirm('¿Borrar esta forma de pago? Los gastos ya guardados la conservan.')) return;
    sb.from('payment_methods').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      return loadAll();
    }).then(function () { renderAll(); setTab('ajustes'); }).catch(function (e) { toast(errMsg(e), true); });
  }

  function instOf(debtId) {
    return S.installments.filter(function (x) { return x.debt_id === debtId; });
  }

  // Cargo de tarjeta de crédito que se sumó a la deuda (archivo 47), no una cuota.
  function isCardCharge(x) { return !!(x.origin || x.house_payment_id || x.movement_id); }

  function debtPaymentsOf(debtId) {
    return S.debtPayments.filter(function (x) { return x.debt_id === debtId; });
  }

  // Total, saldado y lo que queda de una deuda, como el presupuesto del súper.
  // Total = importe de la deuda + cargos de tarjeta. Saldado = aportaciones + cuotas marcadas como pagadas antes de la v2.21.
  function debtSums(d) {
    var total = d.total_cents, paid = 0;
    instOf(d.id).forEach(function (x) {
      if (isCardCharge(x)) total += x.amount_cents;
      if (x.paid_on) paid += x.amount_cents;
    });
    debtPaymentsOf(d.id).forEach(function (x) { paid += x.amount_cents; });
    var rem = Math.max(0, total - paid);
    return { total: total, paid: paid, rem: rem, done: rem === 0,
      pct: rem === 0 ? 100 : Math.floor(paid * 100 / total) };
  }

  // ---------- plan de pagos único para varias diferencias entre vosotros (versión 225) ----------
  // Un plan agrupa diferencias de la misma pareja (quien debe y a quien cobra).
  // Cada aportación se reparte a partes iguales entre las diferencias del plan que aún deben algo;
  // lo que no cabe en una pasa a las demás. La cuota fija la transfiere quien debe, y quien cobra la resta de su aportación.
  function ledgerById(id) { return S.debtLedger.filter(function (x) { return x.id === id; })[0] || null; }
  function planById(id) { return (S.debtPlans || []).filter(function (p) { return p.id === id; })[0] || null; }
  function planItemsOf(planId) { return (S.planItems || []).filter(function (x) { return x.plan_id === planId; }); }
  function planLedgersOf(planId) {
    return planItemsOf(planId).map(function (x) { return ledgerById(x.ledger_id); }).filter(Boolean);
  }
  function planInAnyPlan(ledgerId) { return (S.planItems || []).some(function (x) { return x.ledger_id === ledgerId; }); }
  function planTotalOf(planId) { return planLedgersOf(planId).reduce(function (t, l) { return t + l.amount_cents; }, 0); }
  function planPaymentsOf(planId) { return (S.planPayments || []).filter(function (x) { return x.plan_id === planId; }); }
  function planPaidOf(planId) { return planPaymentsOf(planId).reduce(function (t, x) { return t + x.amount_cents; }, 0); }
  function ledgerPlanPaid(ledgerId) {
    return (S.planAllocs || []).filter(function (a) { return a.ledger_id === ledgerId; }).reduce(function (t, a) { return t + a.amount_cents; }, 0);
  }
  function ledgerOneOff(ledgerId) {
    return (S.ledgerPayments || []).filter(function (x) { return x.ledger_id === ledgerId; }).reduce(function (t, x) { return t + x.amount_cents; }, 0);
  }
  // Lo ya pagado de una diferencia: por el plan y por aportaciones puntuales.
  function ledgerPaid(ledgerId) { return ledgerPlanPaid(ledgerId) + ledgerOneOff(ledgerId); }
  function planPaidBefore(planId, ym) {
    return planPaymentsOf(planId).reduce(function (t, x) { return x.paid_on < ym + '-01' ? t + x.amount_cents : t; }, 0);
  }
  // Cuota de un mes: la fija, sin pasar de lo que quedaba del plan al empezar ese mes.
  function planQuotaFor(plan, ym) {
    if (ym < plan.start_month || ym >= shiftMonth(plan.start_month, plan.installments)) return 0;
    var owed = planTotalOf(plan.id) - planLedgersOf(plan.id).reduce(function (t, l) { return t + ledgerOneOff(l.id); }, 0) - planPaidBefore(plan.id, ym);
    return Math.max(0, Math.min(plan.monthly_cents, owed));
  }
  // Reparto a partes iguales de un importe entre filas { id, rem }; lo que una fila no admite pasa a las demás.
  function splitPlanAmount(amount, rows) {
    var out = {}, left = amount;
    var open = rows.filter(function (r) { return r.rem > 0; }).map(function (r) { return { id: r.id, rem: r.rem }; });
    while (left > 0 && open.length) {
      var share = Math.floor(left / open.length), extra = left - share * open.length, next = [];
      open.forEach(function (r, i) {
        var give = Math.min(share + (i < extra ? 1 : 0), r.rem);
        out[r.id] = (out[r.id] || 0) + give;
        r.rem -= give;
        left -= give;
        if (r.rem > 0) next.push(r);
      });
      open = next;
    }
    return out;
  }
  // Lo que los planes suman o restan en un mes para uid. q > 0: lo transfiere; q < 0: lo resta de su aportación.
  function planLinesFor(uid, month) {
    var out = [];
    (S.debtPlans || []).forEach(function (p) {
      var q = planQuotaFor(p, month);
      if (!q) return;
      var n = planLedgersOf(p.id).length;
      var name = p.name + ' (' + n + (n === 1 ? ' deuda' : ' deudas') + ')';
      if (p.debtor_id === uid) out.push({ name: name, text: 'Devolución a ' + memberName(p.creditor_id) + ' (plan de pagos)', q: q });
      else if (p.creditor_id === uid) out.push({ name: name, text: 'Devolución de ' + memberName(p.debtor_id) + ' (resta de tu aportación)', q: -q });
    });
    return out;
  }
  function planAdjustFor(uid, month) {
    return planLinesFor(uid, month).reduce(function (t, r) { return t + r.q; }, 0);
  }
  // Marca saldada cada diferencia del plan que ya está cubierta, y reabre las que dejan de estarlo.
  function settlePlan(planId, date) {
    var ops = [];
    planLedgersOf(planId).forEach(function (l) {
      var full = ledgerPaid(l.id) >= l.amount_cents;
      if (full && !l.settled_on) ops.push(sb.from('debt_ledger').update({ settled_on: date, settled_by: meId() }).eq('id', l.id));
      else if (!full && l.settled_on) ops.push(sb.from('debt_ledger').update({ settled_on: null, settled_by: null }).eq('id', l.id));
    });
    return Promise.all(ops.map(function (o) { return o.then(function (u) { if (u.error) throw u.error; }); }));
  }
  // Borrar el plan: sus cuotas y su reparto se quitan; las deudas siguen con lo ya pagado y lo que queda.
  function deletePlan(id) {
    var p = planById(id);
    if (!p || !window.confirm('¿Eliminar el plan «' + p.name + '»? Sus deudas siguen con lo ya pagado y lo que queda; las cuotas programadas dejan de contar.')) return;
    sb.from('debt_plans').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      S.planEditId = null; S.planPayOpenId = null;
      toast('Plan eliminado');
      return loadAll();
    }).then(function () { renderAll(); setTab('deudas'); })
      .catch(function (e) { toast(errMsg(e), true); });
  }

  // Aportación puntual a una diferencia sin plan: baja lo que queda, sin cuota.
  function ledgerPayFormHtml(l) {
    var rem = l.amount_cents - ledgerPaid(l.id);
    return '<form id="ledger-pay-form" class="card form compact"><b>Aportación puntual</b>' +
      '<input type="hidden" name="plid" value="' + esc(l.id) + '">' +
      '<label>Importe (€)<input name="plamount" inputmode="decimal" required value="' + GF.centsToInput(rem) + '"></label>' +
      '<label>Fecha<input name="pldate" type="date" required value="' + todayIso() + '"></label>' +
      '<label>Quién paga<select name="plpaidby"><option value="' + esc(l.debtor_id) + '">' + esc(memberName(l.debtor_id)) + '</option>' +
      '<option value="' + esc(l.creditor_id) + '">' + esc(memberName(l.creditor_id)) + '</option></select></label>' +
      '<p class="muted">Solo informativo: se ve en Gastos Extra, pero no cuenta en el Balance ni en las transferencias.</p>' +
      '<button type="submit" class="btn primary block">Guardar aportación</button>' +
      '<button type="button" class="btn block" data-action="ledger-pay-open" data-id="' + esc(l.id) + '">Cancelar</button></form>';
  }

  function saveLedgerPayment(form) {
    var l = ledgerById(form.elements.plid.value);
    if (!l) return;
    var cents = GF.parseEuros(form.elements.plamount.value);
    if (cents === null || cents <= 0) { toast('Importe no válido', true); return; }
    var date = form.elements.pldate.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha no válida', true); return; }
    var rem = l.amount_cents - ledgerPaid(l.id);
    if (cents > rem) { toast('Solo quedan ' + GF.formatCents(rem), true); return; }
    setBusy(form, true);
    sb.from('debt_ledger_payments').insert({ household_id: S.householdId, ledger_id: l.id, amount_cents: cents,
      paid_on: date, paid_by: form.elements.plpaidby.value, created_by: meId() })
      .then(function (r) {
        if (r.error) throw r.error;
        if (cents === rem) return sb.from('debt_ledger').update({ settled_on: date, settled_by: meId() }).eq('id', l.id)
          .then(function (u) { if (u.error) throw u.error; });
      })
      .then(function () { S.ledgerPayOpenId = null; toast('Aportación guardada'); return loadAll(); })
      .then(function () { renderAll(); setTab('deudas'); })
      .catch(function (e) { failForm(form, e); });
  }

  function deleteLedgerPayment(id) {
    var x = (S.ledgerPayments || []).filter(function (y) { return y.id === id; })[0];
    if (!x || !window.confirm('¿Borrar esta aportación de ' + GF.formatCents(x.amount_cents) + '?')) return;
    var l = ledgerById(x.ledger_id);
    sb.from('debt_ledger_payments').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      if (l && l.settled_on && ledgerPaid(l.id) - x.amount_cents < l.amount_cents) {
        return sb.from('debt_ledger').update({ settled_on: null, settled_by: null }).eq('id', l.id)
          .then(function (u) { if (u.error) throw u.error; });
      }
    }).then(loadAll).then(function () { renderAll(); setTab('deudas'); })
      .catch(function (e) { toast(errMsg(e), true); });
  }

  // Vista informativa en Gastos Extra: aportaciones puntuales del mes. No suman en el Balance.
  function ledgerPaymentsInfoHtml(month) {
    var list = (S.ledgerPayments || []).filter(function (x) { return String(x.paid_on).slice(0, 7) === month; });
    if (!list.length) return '';
    var html = '<div class="card"><h2>Aportaciones a deudas · ' + esc(monthLabel(month)) + '</h2>' +
      '<p class="muted">Solo informativo: no cuenta en el Balance ni en las transferencias.</p>';
    list.slice().sort(function (a, b) { return a.paid_on < b.paid_on ? 1 : -1; }).forEach(function (x) {
      var l = ledgerById(x.ledger_id);
      html += '<div class="item"><div class="item-main"><div class="item-title">' + fmtDate(x.paid_on) + ' · ' +
        esc(l ? String(l.origin).replace(' · aportación', '') : 'Deuda') + '</div>' +
        '<div class="item-sub">Pagó ' + esc(memberName(x.paid_by)) + ' · solo informativo</div></div>' +
        '<div class="item-amount">' + GF.formatCents(x.amount_cents) + '</div></div>';
    });
    return html + '</div>';
  }

  function planAddableFor(plan) {
    return S.debtLedger.filter(function (l) {
      return !l.settled_on && !isVoided(l) && !planInAnyPlan(l.id) && l.debtor_id === plan.debtor_id && l.creditor_id === plan.creditor_id;
    });
  }

  function planCardHtml(plan) {
    var total = planTotalOf(plan.id), paid = planLedgersOf(plan.id).reduce(function (t, l) { return t + ledgerPaid(l.id); }, 0), rem = Math.max(0, total - paid);
    var pct = rem === 0 ? 100 : (total ? Math.floor(paid * 100 / total) : 0);
    var html = '<div class="plan-box"><div class="plan-head">' + debtRingHtml(pct, rem === 0) +
      '<div class="item-main"><div class="item-title">' + esc(plan.name) + '</div>' +
      '<div class="item-sub">Saldado <b>' + GF.formatCents(paid) + '</b> de ' + GF.formatCents(total) + ' · quedan ' + GF.formatCents(rem) + '</div>' +
      '<div class="item-sub">' + esc(memberName(plan.debtor_id)) + ' debe a ' + esc(memberName(plan.creditor_id)) +
      ' · cuota fija ' + GF.formatCents(plan.monthly_cents) + ' al mes, ' + plan.installments + ' cuotas desde ' + esc(monthLabel(plan.start_month)) + '</div></div></div>';
    html += planLedgersOf(plan.id).map(function (l) {
      return '<div class="item-sub">· ' + esc(String(l.origin).replace(' · aportación', '')) + ': saldado ' +
        GF.formatCents(ledgerPaid(l.id)) + ' de ' + GF.formatCents(l.amount_cents) + '</div>';
    }).join('');
    html += '<div class="plan-acts">' +
      (rem > 0 ? '<button type="button" class="btn mini primary" data-action="plan-pay-open" data-id="' + esc(plan.id) + '">+ Registrar pago</button>' : '') +
      '<button type="button" class="plan-ic" data-action="plan-edit-toggle" data-id="' + esc(plan.id) + '" aria-label="Editar plan" title="Editar">' + ICON_PENCIL + '</button>' +
      '<button type="button" class="plan-ic danger" data-action="plan-delete" data-id="' + esc(plan.id) + '" aria-label="Eliminar plan" title="Eliminar plan">' + TRASH_SVG + '</button></div>';
    if (S.planPayOpenId === plan.id && rem > 0) html += planPayFormHtml(plan, rem);
    if (S.planEditId === plan.id) html += planEditFormHtml(plan);
    planPaymentsOf(plan.id).slice().sort(function (m, n) { return m.paid_on < n.paid_on ? 1 : m.paid_on > n.paid_on ? -1 : 0; }).forEach(function (p) {
      var how = (S.planAllocs || []).filter(function (a) { return a.payment_id === p.id; }).map(function (a) {
        var l = ledgerById(a.ledger_id);
        return (l ? String(l.origin).replace(' · aportación', '') : 'Deuda') + ' ' + GF.formatCents(a.amount_cents);
      }).join(' · ');
      html += '<div class="item"><div class="item-main"><div class="item-title">' + fmtDate(p.paid_on) + ' · ' +
        (p.kind === 'cuota' ? 'cuota de ' + esc(monthLabel(p.due_month || p.paid_on.slice(0, 7))) : 'aportación extra') + '</div>' +
        '<div class="item-sub">' + esc(how) + '</div></div>' +
        '<div class="item-amount">' + GF.formatCents(p.amount_cents) + '</div>' +
        '<button type="button" class="gx-pen danger" data-action="plan-pay-del" data-id="' + esc(p.id) + '" aria-label="Borrar pago" title="Borrar pago">' + TRASH_SVG + '</button></div>';
    });
    return html + '</div>';
  }

  // Vista previa: total marcado, y cuota fija que saldría con las cuotas elegidas.
  function planPreview(form) {
    var ids = Array.prototype.slice.call(form.querySelectorAll('input[name="pitems"]:checked')).map(function (c) { return c.value; });
    var box = form.querySelector('#plan-preview');
    if (!box) return;
    if (!ids.length) { box.textContent = 'Marca las deudas para ver la cuota.'; return; }
    var total = ids.reduce(function (t, id) { var l = ledgerById(id); return t + (l ? l.amount_cents : 0); }, 0);
    var n = parseInt(form.elements.pinst.value, 10);
    box.textContent = 'Total a saldar: ' + GF.formatCents(total) + ' · cuota de ' + GF.formatCents(Math.ceil(total / n)) +
      ' al mes durante ' + n + ' cuotas';
  }

  function planFormHtml(list) {
    var first = shiftMonth(currentMonth(), 2);
    return '<form id="plan-form" class="card form compact"><b>Nuevo plan de pagos</b>' +
      '<label>Nombre<input name="pname" maxlength="60" value="Plan de pagos"></label>' +
      '<b class="muted">Diferencias que incluye (todas de la misma persona a la misma)</b>' +
      list.map(function (x) {
        return '<label class="chk-row"><span>' + esc(x.origin) + ' <b>' + GF.formatCents(x.amount_cents) + '</b></span>' +
          '<input type="checkbox" name="pitems" value="' + esc(x.id) + '"></label>';
      }).join('') +
      '<label>Número de cuotas<select name="pinst">' +
      [3, 6, 9, 12, 18, 24, 30].map(function (n) { return '<option value="' + n + '"' + (n === 12 ? ' selected' : '') + '>' + n + ' cuotas</option>'; }).join('') +
      '</select></label>' +
      '<label>Primera cuota (mes)<input name="pstart" type="month" required value="' + esc(first) + '"></label>' +
      '<p id="plan-preview" class="plan-preview">Marca las deudas para ver la cuota.</p>' +
      '<button type="submit" class="btn primary block">Crear plan</button>' +
      '<button type="button" class="btn block" data-action="plan-new-toggle">Cancelar</button></form>';
  }

  function planPayFormHtml(plan, rem) {
    return '<form id="plan-pay-form" class="card form compact"><b>Registrar pago</b>' +
      '<input type="hidden" name="pplan" value="' + esc(plan.id) + '">' +
      '<label>Tipo<select name="pkind"><option value="cuota">Cuota del plan</option><option value="extra">Aportación extra (baja lo que queda)</option></select></label>' +
      '<label>Importe (€)<input name="pamount" inputmode="decimal" required value="' + GF.centsToInput(Math.min(plan.monthly_cents, rem)) + '"></label>' +
      '<label>Fecha<input name="pdate" type="date" required value="' + todayIso() + '"></label>' +
      '<label>Si es cuota, de qué mes<input name="pdue" type="month" value="' + esc(currentMonth()) + '"></label>' +
      '<p class="muted">Se reparte a partes iguales entre las deudas del plan que aún deben.</p>' +
      '<button type="submit" class="btn primary block">Guardar pago</button>' +
      '<button type="button" class="btn block" data-action="plan-pay-open" data-id="' + esc(plan.id) + '">Cancelar</button></form>';
  }

  function planEditFormHtml(plan) {
    var addable = planAddableFor(plan);
    return '<form id="plan-edit-form" class="card form compact"><b>Cuota y deudas del plan</b>' +
      '<input type="hidden" name="pplan" value="' + esc(plan.id) + '">' +
      '<label>Cuota fija al mes (€)<input name="pmonthly" inputmode="decimal" required value="' + GF.centsToInput(plan.monthly_cents) + '"></label>' +
      '<label>Añadir una deuda al plan<select name="padd"><option value="">No añadir ninguna</option>' +
      addable.map(function (l) { return '<option value="' + esc(l.id) + '">' + esc(l.origin) + ' · ' + GF.formatCents(l.amount_cents) + '</option>'; }).join('') +
      '</select></label>' +
      '<button type="submit" class="btn primary block">Guardar</button>' +
      '<button type="button" class="btn block" data-action="plan-edit-toggle" data-id="' + esc(plan.id) + '">Cancelar</button></form>';
  }

  function savePlanCreate(form) {
    var ids = Array.prototype.slice.call(form.querySelectorAll('input[name="pitems"]:checked')).map(function (c) { return c.value; });
    var ls = ids.map(ledgerById).filter(Boolean);
    if (!ls.length) { toast('Marca al menos una deuda', true); return; }
    var d0 = ls[0].debtor_id, c0 = ls[0].creditor_id;
    if (ls.some(function (l) { return l.debtor_id !== d0 || l.creditor_id !== c0; })) {
      toast('Las deudas del plan deben ser de la misma persona a la misma', true); return;
    }
    var n = parseInt(form.elements.pinst.value, 10);
    var start = form.elements.pstart.value;
    if ([3, 6, 9, 12, 18, 24, 30].indexOf(n) < 0) { toast('Número de cuotas no válido', true); return; }
    if (!/^\d{4}-\d{2}$/.test(start)) { toast('Mes no válido', true); return; }
    var name = (form.elements.pname.value || '').trim() || 'Plan de pagos';
    var total = ls.reduce(function (t, l) { return t + l.amount_cents; }, 0);
    setBusy(form, true);
    sb.from('debt_plans').insert({ household_id: S.householdId, name: name, debtor_id: d0, creditor_id: c0,
      installments: n, monthly_cents: Math.ceil(total / n), start_month: start, created_by: meId() })
      .select('id').single()
      .then(function (r) {
        if (r.error) throw r.error;
        return sb.from('debt_plan_items').insert(ls.map(function (l) {
          return { plan_id: r.data.id, ledger_id: l.id, household_id: S.householdId, created_by: meId() };
        })).then(function (u) { if (u.error) throw u.error; });
      })
      .then(function () {
        S.planFormOpen = false;
        toast('Plan creado: cuota de ' + GF.formatCents(Math.ceil(total / n)));
        return loadAll();
      })
      .then(function () { renderAll(); setTab('deudas'); })
      .catch(function (e) { failForm(form, e); });
  }

  function savePlanEdit(form) {
    var plan = planById(form.elements.pplan.value);
    if (!plan) return;
    var monthly = GF.parseEuros(form.elements.pmonthly.value);
    if (monthly === null || monthly <= 0) { toast('Cuota no válida', true); return; }
    var addId = form.elements.padd.value;
    if (addId && !planAddableFor(plan).some(function (l) { return l.id === addId; })) { toast('Esa deuda no se puede añadir', true); return; }
    setBusy(form, true);
    var step = addId ? sb.from('debt_plan_items').insert({ plan_id: plan.id, ledger_id: addId, household_id: S.householdId, created_by: meId() })
      : Promise.resolve({});
    step.then(function (u) {
      if (u.error) throw u.error;
      if (monthly !== plan.monthly_cents) {
        return sb.from('debt_plans').update({ monthly_cents: monthly }).eq('id', plan.id).then(function (v) { if (v.error) throw v.error; });
      }
    }).then(function () {
      S.planEditId = null;
      toast('Plan actualizado');
      return loadAll();
    }).then(function () { renderAll(); setTab('deudas'); })
      .catch(function (e) { failForm(form, e); });
  }

  function savePlanPayment(form) {
    var plan = planById(form.elements.pplan.value);
    if (!plan) return;
    var cents = GF.parseEuros(form.elements.pamount.value);
    if (cents === null || cents <= 0) { toast('Importe no válido', true); return; }
    var date = form.elements.pdate.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha no válida', true); return; }
    var rows = planLedgersOf(plan.id).map(function (l) { return { id: l.id, rem: l.amount_cents - ledgerPaid(l.id) }; })
      .filter(function (r) { return r.rem > 0; });
    var rem = rows.reduce(function (t, r) { return t + r.rem; }, 0);
    if (cents > rem) { toast('Solo quedan ' + GF.formatCents(rem), true); return; }
    var kind = form.elements.pkind.value;
    var alloc = splitPlanAmount(cents, rows);
    setBusy(form, true);
    sb.from('debt_plan_payments').insert({ plan_id: plan.id, household_id: S.householdId, amount_cents: cents, paid_on: date,
      kind: kind, due_month: kind === 'cuota' ? (form.elements.pdue.value || null) : null, created_by: meId() })
      .select('id').single()
      .then(function (r) {
        if (r.error) throw r.error;
        var lines = Object.keys(alloc).map(function (lid) {
          return { payment_id: r.data.id, plan_id: plan.id, ledger_id: lid, household_id: S.householdId, amount_cents: alloc[lid] };
        });
        if (!lines.length) return null;
        return sb.from('debt_plan_allocs').insert(lines).then(function (u) { if (u.error) throw u.error; });
      })
      .then(loadAll)
      .then(function () { return settlePlan(plan.id, date); })
      .then(function () { S.planPayOpenId = null; toast('Pago repartido entre las deudas del plan'); return loadAll(); })
      .then(function () { renderAll(); setTab('deudas'); })
      .catch(function (e) { failForm(form, e); });
  }

  function deletePlanPayment(id) {
    var x = (S.planPayments || []).filter(function (y) { return y.id === id; })[0];
    if (!x || !window.confirm('¿Borrar este pago de ' + GF.formatCents(x.amount_cents) + '? Se quita también su reparto entre las deudas.')) return;
    sb.from('debt_plan_payments').delete().eq('id', id).then(function (r) { if (r.error) throw r.error; })
      .then(loadAll)
      .then(function () { return settlePlan(x.plan_id, todayIso()); })
      .then(loadAll)
      .then(function () { renderAll(); setTab('deudas'); })
      .catch(function (e) { toast(errMsg(e), true); });
  }

  // Anillo con el % saldado de una deuda.
  function debtRingHtml(pct, done) {
    var r = 16, c = 2 * Math.PI * r;
    return '<div class="debt-ring' + (done ? ' done' : '') + '"><svg viewBox="0 0 40 40" aria-hidden="true">' +
      '<circle cx="20" cy="20" r="' + r + '" class="trk"/>' +
      (pct > 0 ? '<circle cx="20" cy="20" r="' + r + '" class="val" stroke-dasharray="' + (c * pct / 100).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 20 20)"/>' : '') +
      '</svg><span>' + (pct >= 100 && done ? '✓' : pct + '%') + '</span></div>';
  }

  function renderDeudas() {
    var a = meId();
    var p = partnerRow();
    var b = p ? p.user_id : null;
    var month = viewMonth();
    var totalAll = 0, totalPaid = 0, totalRem = 0, myRem = 0, partnerRem = 0, monthPaid = 0;
    var html = '';

    S.debts.forEach(function (d) {
      var st = GF.debtStatus(d, [], a, b);
      var sums = debtSums(d);
      totalAll += sums.total;
      totalPaid += sums.paid;
      totalRem += sums.rem;
      debtPaymentsOf(d.id).concat(instOf(d.id)).forEach(function (x) {
        if (x.paid_on && cycleMonthOf(x.paid_on) === month) monthPaid += x.amount_cents;
      });
      var mine = d.total_cents ? Math.round(sums.rem * st.shareA / d.total_cents) : 0;
      myRem += mine;
      partnerRem += sums.rem - mine;
    });

    html += '<div class="card">' + monthNavHtml(month) +
      '<div class="debt-total"><span>Pendiente total</span><b>' + GF.formatCents(totalRem) + '</b></div>' +
      '<p>Saldado <b>' + GF.formatCents(totalPaid) + '</b> de ' + GF.formatCents(totalAll) + '</p>' +
      '<p>Aportado en ' + esc(monthLabel(month)) + ': <b>' + GF.formatCents(monthPaid) + '</b></p>' +
      '<p>Tú debes: <b>' + GF.formatCents(myRem) + '</b>' +
      (p ? ' · ' + esc(partnerName()) + ' debe: <b class="nw">' + GF.formatCents(partnerRem) + '</b>' : '') + '</p>' +
      '<div class="hide-done-wrap"><button type="button" class="btn mini" data-action="toggle-hide-done">' +
      (S.hideDone ? 'Mostrar pagadas' : 'Ocultar pagadas') + '</button></div></div>';

    if (!S.debts.length) html += '<p class="empty">Todavía no hay deudas. Pulsa Añadir deuda.</p>';

    S.debts.forEach(function (d) {
      var sums = debtSums(d);
      if (S.hideDone && sums.done) return;
      var open = S.openDebtId === d.id;
      // Tarjeta plegable: al tocar la cabecera se abre o se cierra. El lápiz edita.
      html += '<div class="debt-card' + (open ? ' open' : '') + (sums.done ? ' done' : '') + '">' +
        '<div class="debt-head" data-action="toggle-debt-open" data-id="' + esc(d.id) + '" role="button" aria-expanded="' + (open ? 'true' : 'false') + '">' +
        debtRingHtml(sums.pct, sums.done) +
        '<div class="item-main"><div class="item-title">' + esc(d.name) + '</div></div>' +
        '<div class="debt-amt">' + GF.formatCents(sums.rem) + '<small>' + (sums.done ? 'pendiente' : 'quedan') + '</small></div>' +
        '<button type="button" class="icon-btn debt-ic" data-action="edit-debt" data-id="' + esc(d.id) + '" aria-label="Editar" title="Editar">' + ICON_PENCIL + '</button>' +
        // Lo saldado, siempre en una sola línea a todo el ancho de la tarjeta.
        '<div class="debt-sub"><span class="debt-pill">' + (d.assigned_to ? esc(memberName(d.assigned_to)) : '50 / 50') + '</span>' +
        '<span class="nw">Saldado <b>' + GF.formatCents(sums.paid) + '</b> de ' + GF.formatCents(sums.total) + '</span></div>' +
        '</div>';
      if (open) html += debtBodyHtml(d, sums);
      html += '</div>';
    });

    html += ledgerHtml();

    var editing = null;
    S.debts.forEach(function (d) { if (d.id === S.editingDebtId) editing = d; });
    var addOpen = !!editing || S.debtAddOpen;
    html += '<button type="button" class="btn block debt-add' + (addOpen ? ' open' : '') + '" data-action="toggle-debt-add" aria-expanded="' + (addOpen ? 'true' : 'false') + '">' +
      (editing ? 'Editar deuda' : 'Añadir deuda') + ' <span class="debt-add-caret">' + (addOpen ? '▲' : '▼') + '</span></button>';
    if (addOpen) html += '<form id="debt-form" class="card form">' +
      '<h2>' + (editing ? 'Editar deuda' : 'Nueva deuda') + '</h2>' +
      '<label>Nombre de la partida<input name="dname" maxlength="120" required value="' +
      esc(editing ? editing.name : '') + '"></label>' +
      '<label>Importe total (€)<input name="dtotal" inputmode="decimal" required value="' +
      (editing ? GF.centsToInput(editing.total_cents) : '') + '"></label>' +
      '<details class="debt-plan"><summary>Plan de cuotas (opcional)</summary>' +
      '<label>Número de cuotas<input name="dinst" inputmode="numeric" value="' +
      (editing ? editing.installments : 1) + '"></label>' +
      '<label>Primer mes de pago<input name="dstart" type="month" value="' +
      esc(editing ? editing.start_month : currentMonth()) + '"></label></details>' +
      '<label>Asignada a<select name="dassigned">' +
      memberOptions(editing ? editing.assigned_to : null, 'Compartida 50 / 50') + '</select></label>' +
      '<label>Quién la adelantó<select name="dpaidby">' +
      memberOptions(editing ? editing.paid_by : a, null) + '</select></label>' +
      '<label>Cómo se adelantó<input name="dmethod" maxlength="60" value="' +
      esc(editing && editing.payment_method ? editing.payment_method : '') + '" placeholder="Ej: Tarjeta ING"></label>' +
      '<button type="submit" class="btn primary block">Guardar deuda</button>' +
      (editing ? '<button type="button" class="btn block" data-action="cancel-debt-edit">Cancelar edición</button>' : '') +
      '</form>';

    $('deudas-content').innerHTML = html;
  }

  // Deuda abierta: formulario para añadir una aportación y la lista de lo aportado.
  function debtBodyHtml(d, sums) {
    var html = '<div class="debt-body"><p class="debt-info">Adelantó <b>' + (d.paid_by ? esc(memberName(d.paid_by)) : '—') + '</b>' +
      (d.payment_method ? ' con <span class="debt-chip">' + esc(d.payment_method) + '</span>' : '') +
      (d.start_month ? ' · empezó <b>' + esc(monthLabel(d.start_month)) + '</b>' : '') + '</p>';
    if (!sums.done) {
      html += '<form id="debt-pay-form" class="card form compact">' +
        '<b>Añadir aportación</b>' +
        '<input type="hidden" name="pdebt" value="' + esc(d.id) + '">' +
        '<label>Importe (€)<input name="pamount" inputmode="decimal" required placeholder="0,00"></label>' +
        '<button type="button" class="btn block" data-action="debt-fill-rem" data-id="' + esc(d.id) + '">Poner todo lo que queda (' + GF.formatCents(sums.rem) + ')</button>' +
        '<label>Fecha<input name="pdate" type="date" required value="' + todayIso() + '"></label>' +
        '<label>Tipo<select name="pkind"><option value="now">Aportación: baja lo que queda</option>' +
        '<option value="prev">Pago de un mes anterior, a repartir: no baja lo que queda</option></select></label>' +
        '<label>Quién paga<select name="ppaidby">' + payerOptions(null) + '</select></label>' +
        '<label>Cómo<select name="pmethod">' + methodOptions(null) + '</select></label>' +
        (d.assigned_to ? '' : '<p class="muted">Si la paga uno solo, el otro queda debiéndole la mitad en «Diferencias entre vosotros».</p>') +
        '<label class="chk-line"><input type="checkbox" name="pmovement"> <span>Apuntar también como gasto extra (sale de la cuenta que elijas arriba)</span></label>' +
        '<button type="submit" class="btn primary block">Guardar aportación</button></form>';
    }
    if (FEATURE_PERDON) html += forgivenessHtml(d);
    var rows = debtPaymentsOf(d.id).map(function (x) { return { x: x, inst: false }; })
      .concat(instOf(d.id).filter(function (x) { return x.paid_on; }).map(function (x) { return { x: x, inst: true }; }))
      .sort(function (m, n) { return m.x.paid_on < n.x.paid_on ? 1 : m.x.paid_on > n.x.paid_on ? -1 : 0; });
    html += '<div class="debt-list-t">Aportaciones</div>';
    if (!rows.length) html += '<p class="empty">Aún no hay aportaciones.</p>';
    rows.forEach(function (r) {
      var x = r.x;
      html += '<div class="item paid"><div class="item-main"><div class="item-title">' + fmtDate(x.paid_on) + '</div>' +
        '<div class="item-sub">' + esc(payerName(x.paid_by)) + (x.payment_method ? ' · ' + esc(x.payment_method) : '') +
        (r.inst ? ' · ' + (x.origin ? esc(x.origin) : 'cuota ' + x.number) : '') + '</div></div>' +
        '<div class="item-amount">' + GF.formatCents(x.amount_cents) + '</div>' +
        (r.inst
          ? '<button type="button" class="btn" data-action="undo-installment" data-id="' + esc(x.id) + '">Deshacer</button>'
          : '<button type="button" class="gx-pen danger" data-action="delete-debt-payment" data-id="' + esc(x.id) + '" aria-label="Borrar aportación" title="Borrar aportación">' + TRASH_SVG + '</button>') +
        '</div>';
    });
    var prev = S.debtLedger.filter(function (l) { return l.debt_id === d.id && isPrevPayment(l) && !isVoided(l); });
    if (prev.length) {
      html += '<div class="debt-list-t">Pagos de meses anteriores, a repartir</div>';
      prev.forEach(function (l) {
        html += '<div class="item"><div class="item-main"><div class="item-title">' + fmtDate(l.origin_date) + ' · ' + esc(l.origin.split(PREV_MARK)[1]) + '</div>' +
          '<div class="item-sub">Pagó ' + esc(memberName(l.creditor_id)) + ' · ' + esc(memberName(l.debtor_id)) +
          (l.settled_on ? ' ya devolvió ' : ' debe ') + GF.formatCents(l.amount_cents) + '</div></div>' +
          (l.settled_on ? '' : '<button type="button" class="gx-pen danger" data-action="void-prev-payment" data-id="' + esc(l.id) + '" aria-label="Quitar pago" title="Quitar pago">' + TRASH_SVG + '</button>') + '</div>';
      });
    }
    var charges = instOf(d.id).filter(isCardCharge);
    if (charges.length) {
      html += '<div class="debt-list-t">Cargos de tarjeta sumados a la deuda</div>';
      charges.forEach(function (x) {
        html += '<div class="item"><div class="item-main"><div class="item-title">' + esc(x.origin || 'Cargo de tarjeta') + '</div></div>' +
          '<div class="item-amount">+ ' + GF.formatCents(x.amount_cents) + '</div></div>';
      });
    }
    return html + '<div class="debt-acts"><button type="button" class="debt-btn del" data-action="delete-debt" data-id="' + esc(d.id) + '">' +
      TRASH_SVG + 'Borrar deuda</button></div></div>';
  }

  // Si uno paga al 100 % una aportación que era de los dos, el otro queda debiendo su parte (historial).
  function debtLedgerRow(d, who, cents, date) {
    var p = partnerRow();
    var other = who === meId() ? (p ? p.user_id : null) : meId();
    if (!d || !who || !other) return null;
    var pct = d.assigned_to ? (d.assigned_to === other ? 100 : 0) : 50;
    var amt = Math.round(cents * pct / 100);
    if (amt <= 0) return null;
    return { household_id: S.householdId, debt_id: d.id, debtor_id: other, creditor_id: who,
      amount_cents: amt, origin: d.name + ' · aportación', origin_date: date, created_by: meId() };
  }

  // Pago de un mes anterior: solo se guarda la diferencia (debt_ledger), con el importe pagado en el texto.
  // No cambia el total ni lo que queda de la deuda, que ya está al día.
  var PREV_MARK = ' · pago anterior a repartir: ';
  // debt_ledger no permite borrar: lo quitado se cierra y se marca así para no enseñarlo como saldado.
  var VOID_MARK = ' (anulada)';
  function isPrevPayment(l) { return String(l.origin).indexOf(PREV_MARK) >= 0; }
  function isVoided(l) { return String(l.origin).slice(-VOID_MARK.length) === VOID_MARK; }
  function voidLedger(l) {
    return sb.from('debt_ledger').update({ settled_on: todayIso(), settled_by: meId(), origin: l.origin + VOID_MARK }).eq('id', l.id);
  }

  function voidPrevPayment(id) {
    var l = S.debtLedger.filter(function (x) { return x.id === id; })[0];
    if (!l || l.settled_on || !window.confirm('¿Quitar este pago y la diferencia de ' + GF.formatCents(l.amount_cents) + '?')) return;
    voidLedger(l).then(function (r) {
      if (r.error) throw r.error;
      toast('Pago quitado');
      return loadAll();
    }).then(function () { renderAll(); setTab('deudas'); })
      .catch(function (e) { toast(errMsg(e), true); });
  }

  function ledgerHtml() {
    var all = S.debtLedger.filter(function (x) { return !isVoided(x); });
    var open = all.filter(function (x) { return !x.settled_on; });
    var done = all.length - open.length;
    var plans = S.debtPlans || [];
    if (!open.length && !done && !plans.length) return '';
    // Resumen plegado: quién debe a quién y cuánto, o cuántas diferencias hay pendientes.
    var sumOpen = open.reduce(function (t, x) { return t + x.amount_cents; }, 0);
    var sameWay = open.length && open.every(function (x) { return x.debtor_id === open[0].debtor_id && x.creditor_id === open[0].creditor_id; });
    var summary = !open.length ? 'Sin pendientes' : sameWay
      ? memberName(open[0].debtor_id) + ' debe a ' + memberName(open[0].creditor_id) + ' ' + GF.formatCents(sumOpen)
      : open.length + (open.length === 1 ? ' pendiente' : ' pendientes') + ' · ' + GF.formatCents(sumOpen);
    var head = '<button type="button" class="diff-head" data-action="toggle-diff" aria-expanded="' + (S.diffOpen ? 'true' : 'false') + '">' +
      '<span class="diff-title">Diferencias entre vosotros</span><span class="diff-sum">' + esc(summary) + '</span><span>' + (S.diffOpen ? '▾' : '▸') + '</span></button>';
    // Plegado: un resumen de cada plan con lo saldado y lo que queda.
    var miniPlans = plans.map(function (p) {
      var t = planTotalOf(p.id), pd = planLedgersOf(p.id).reduce(function (a, l) { return a + ledgerPaid(l.id); }, 0);
      var pc = pd >= t ? 100 : (t ? Math.floor(pd * 100 / t) : 0);
      return '<div class="plan-mini">' + debtRingHtml(pc, pd >= t) + '<div class="plan-mini-t"><b>' + esc(p.name) + '</b> · saldado ' +
        GF.formatCents(pd) + ' de ' + GF.formatCents(t) + ' · quedan ' + GF.formatCents(Math.max(0, t - pd)) +
        ' · cuota ' + GF.formatCents(p.monthly_cents) + '</div></div>';
    }).join('');
    if (!S.diffOpen) return '<div class="card">' + head + miniPlans + '</div>';
    var s = '<div class="card">' + head +
      '<p class="muted">Cuando uno paga al 100 % una aportación que era de los dos, el otro queda debiendo su parte hasta que se salde.</p>';
    if (!open.length && !plans.length) s += '<p class="empty">No hay diferencias pendientes.</p>';
    plans.forEach(function (p) { s += planCardHtml(p); });
    open.filter(function (x) { return !planInAnyPlan(x.id); }).forEach(function (x) {
      s += '<div class="item ledger-item"><div class="item-main"><div class="item-title">' + esc(memberName(x.debtor_id)) +
        ' debe a ' + esc(memberName(x.creditor_id)) + ' <b>' + GF.formatCents(x.amount_cents) + '</b></div>' +
        '<div class="item-sub">' + esc(x.origin) + ' · ' + fmtDate(x.origin_date) + '</div></div>' +
        '<div class="btn-row">' +
        '<button type="button" class="btn mini" data-action="ledger-pay-open" data-id="' + esc(x.id) + '">Aportación puntual</button>' +
        '<button type="button" class="btn mini primary" data-action="settle-ledger" data-id="' + esc(x.id) + '">Marcar saldado</button></div></div>';
      if (S.ledgerPayOpenId === x.id) s += ledgerPayFormHtml(x);
      (S.ledgerPayments || []).filter(function (p) { return p.ledger_id === x.id; }).forEach(function (p) {
        s += '<div class="item"><div class="item-main"><div class="item-sub">' + fmtDate(p.paid_on) + ' · aportación puntual de ' + esc(memberName(p.paid_by)) + '</div></div>' +
          '<div class="item-amount">' + GF.formatCents(p.amount_cents) + '</div>' +
          '<button type="button" class="gx-pen danger" data-action="ledger-pay-del" data-id="' + esc(p.id) + '" aria-label="Borrar aportación" title="Borrar aportación">' + TRASH_SVG + '</button></div>';
      });
    });
    var looseOpen = open.filter(function (x) { return !planInAnyPlan(x.id); });
    if (looseOpen.length) {
      var toSettle = looseOpen.reduce(function (t, x) { return t + x.amount_cents; }, 0);
      s += '<div class="item"><div class="item-main"><div class="item-title">Total a saldar: ' + GF.formatCents(toSettle) + '</div>' +
        '<div class="item-sub">' + looseOpen.length + (looseOpen.length === 1 ? ' deuda sin plan' : ' deudas sin plan') + '</div></div></div>';
    }
    s += '<button type="button" class="btn block" data-action="plan-new-toggle">' + (S.planFormOpen ? 'Cerrar' : 'Nuevo plan de pagos') + '</button>';
    if (S.planFormOpen) {
      var loose = open.filter(function (x) { return !planInAnyPlan(x.id); });
      s += loose.length ? planFormHtml(loose) : '<p class="muted">No hay diferencias sin plan.</p>';
    }
    if (done) s += '<p class="muted">Saldadas: ' + done + '</p>';
    return s + '</div>';
  }

  function settleLedger(id) {
    sb.from('debt_ledger').update({ settled_on: todayIso(), settled_by: meId() }).eq('id', id)
      .then(function (r) {
        if (r.error) throw r.error;
        return loadAll();
      }).then(function () { renderAll(); setTab('deudas'); })
      .catch(function (e) { toast(errMsg(e), true); });
  }

  // Perdón: cada miembro pulsa y elige quién asume al 100 %. Solo se aplica cuando los dos coinciden.
  function forgivenessHtml(d) {
    if (d.forgiven_on) {
      return '<div class="card compact"><div class="item-sub">Perdonada el ' + fmtDate(d.forgiven_on) + ' · asume ' +
        esc(d.assigned_to ? memberName(d.assigned_to) : '—') + ' al 100 %</div></div>';
    }
    var a = meId();
    var p = partnerRow();
    var b = p ? p.user_id : null;
    var votes = S.debtForgiveness.filter(function (v) { return v.debt_id === d.id; });
    var mine = votes.filter(function (v) { return v.member_id === a; })[0] || null;
    var theirs = b ? (votes.filter(function (v) { return v.member_id === b; })[0] || null) : null;
    // "X perdona a Y": quien perdona asume la deuda al 100 %.
    var opts = '<button type="button" class="btn primary block" data-action="forgive-debt" data-id="' + esc(d.id) +
      '" data-assumer="' + esc(a) + '">' + esc(memberName(a)) + ' perdona a ' + esc(partnerName()) + '</button>' +
      (b ? '<button type="button" class="btn primary block" data-action="forgive-debt" data-id="' + esc(d.id) +
        '" data-assumer="' + esc(b) + '">' + esc(partnerName()) + ' perdona a ' + esc(memberName(a)) + '</button>' : '');
    var choose = '<button type="button" class="btn block" data-action="toggle-forgive" data-id="' + esc(d.id) + '">' +
      (S.forgiveOpenId === d.id ? 'Cerrar' : 'Perdonar deuda') + '</button>' +
      (S.forgiveOpenId === d.id ? '<p class="muted">¿Quién perdona a quién?</p>' + opts : '');
    var s = '<div class="card compact"><b>Perdón de deuda</b>';
    if (!votes.length) {
      s += '<p class="muted">Hace falta que lo pulsen los dos. Quien perdona asume la deuda al 100 %.</p>' + choose;
    } else if (mine && !theirs) {
      s += '<p>Estado: <b>perdón solicitado</b>. Asume ' + esc(memberName(mine.assumer_id)) +
        '. Falta que lo pulse ' + esc(partnerName()) + '.</p>' +
        '<button type="button" class="btn block" data-action="unforgive-debt" data-id="' + esc(d.id) + '">Retirar mi petición</button>';
    } else if (!mine && theirs) {
      s += '<p>Estado: <b>perdón solicitado</b> por ' + esc(partnerName()) + ': ' + esc(memberName(theirs.assumer_id)) +
        ' asume la deuda. Pulsa tú para confirmar.</p>' + opts;
    } else if (mine.assumer_id === theirs.assumer_id) {
      s += '<p>Estado: <b>perdón confirmado</b>, se aplicará al actualizar.</p>';
    } else {
      s += '<p>Estado: <b>perdón solicitado</b>, pero no coincidís en quién asume. Elegid la misma opción.</p>' + opts;
    }
    return s + '</div>';
  }

  function forgiveDebt(debtId, assumerId) {
    sb.from('debt_forgiveness').upsert({
      debt_id: debtId, household_id: S.householdId, member_id: meId(), assumer_id: assumerId
    }, { onConflict: 'debt_id,member_id' }).then(function (r) {
      if (r.error) throw r.error;
      return loadAll();
    }).then(function () {
      return applyForgiveness(debtId);
    }).then(function () {
      return loadAll();
    }).then(function () {
      toast('Perdón registrado');
      renderAll();
      setTab('deudas');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function applyForgiveness(debtId) {
    var votes = S.debtForgiveness.filter(function (v) { return v.debt_id === debtId; });
    var d = S.debts.filter(function (x) { return x.id === debtId; })[0];
    if (!d || d.forgiven_on || votes.length < 2 || votes[0].assumer_id !== votes[1].assumer_id) {
      return Promise.resolve();
    }
    return sb.from('debts').update({ assigned_to: votes[0].assumer_id, forgiven_on: todayIso() })
      .eq('id', debtId).then(function (r) { if (r.error) throw r.error; });
  }

  function unforgiveDebt(debtId) {
    sb.from('debt_forgiveness').delete().eq('debt_id', debtId).eq('member_id', meId())
      .then(function (r) {
        if (r.error) throw r.error;
        return loadAll();
      }).then(function () { renderAll(); setTab('deudas'); })
      .catch(function (e) { toast(errMsg(e), true); });
  }

  function undoInstallment(id) {
    sb.from('debt_installments').update({ paid_on: null, paid_by: null, payment_method: null })
      .eq('id', id).then(function (r) {
        if (r.error) throw r.error;
        return loadAll();
      }).then(function () {
        renderAll();
        setTab('deudas');
      }).catch(function (e) { toast(errMsg(e), true); });
  }

  // ---------- cuenta común: ingresos y salidas ----------
  // ---------- Balance: entradas de la cuenta común menos gastos fijos y extras del mes ----------
  function houseLogHtml() {
    var log = S.houseChangeLog || [];
    var h = '<details class="card bal-log"><summary><b>Cambios en gastos fijos</b> <span class="muted">(' + log.length + ')</span></summary>';
    if (!log.length) return h + '<p class="empty">Todavía no hay cambios registrados.</p></details>';
    log.forEach(function (x) {
      var imp = x.impact || {};
      var lines = Object.keys(imp).map(function (uid) {
        var b = imp[uid].before || 0, a = imp[uid].after || 0, d = a - b;
        return '<div class="bal-log-m">' + esc(memberName(uid)) + ': ' + GF.formatCents(b) + ' → ' + GF.formatCents(a) +
          ' <b class="' + (d > 0 ? 'warn-txt' : d < 0 ? 'ok-txt' : '') + '">(' + (d > 0 ? '+' : d < 0 ? '−' : '') + GF.formatCents(Math.abs(d)) + ')</b></div>';
      }).join('');
      h += '<div class="bal-log-row"><div class="bal-c">' + esc(x.item_name) + ' · ' + esc(monthLabel(x.month)) + '</div>' +
        '<div class="bal-s">' + esc(x.summary) + ' · ' + fmtDate(String(x.created_at).slice(0, 10)) + '</div>' + lines + '</div>';
    });
    return h + '</details>';
  }

  function renderBalance() {
    var el = $('balance-content');
    if (!el || !S.household) return;
    var month = viewMonth();
    var rows = [];
    var incl = balIncludePersonal();
    var personal = [];
    S.movements.forEach(function (x) {
      if (movementMonth(x) !== month || isPrevisto(x)) return;
      if (movOnCard(x)) return; // tarjeta de crédito: va a su deuda, no a la cuenta común
      // Gastos pagados con una tarjeta personal: solo cuentan con el interruptor encendido.
      if (x.kind === 'salida' && paidByPerson(x)) {
        personal.push(x);
        if (!incl) return;
        rows.push({
          id: x.id, date: x.movement_date, text: x.description || 'Gasto',
          sub: accountLabel(x.member_id) + ' · ' + (x.category || ''), type: 'personal', cents: -x.amount_cents
        });
        return;
      }
      if (x.kind === 'retirada') {
        rows.push({ id: x.id, date: x.movement_date, text: x.description || 'Salida', sub: 'Salida · a ' + memberName(x.member_id), type: 'retirada', cents: -x.amount_cents });
        return;
      }
      rows.push({
        id: x.id,
        date: x.movement_date,
        text: x.description || (x.kind === 'ingreso' ? 'Ingreso' : 'Salida'),
        sub: x.kind === 'ingreso' ? 'Entrada · ' + memberName(x.member_id) : superCardTicket(x) ? 'Súper con ' + x.payment_method + ' · se devuelve a la tarjeta' :
          (x.house_item_id ? 'Gasto fijo' : 'Gasto extra') + ' · ' + (x.category || ''),
        type: x.kind === 'ingreso' ? 'in' : (x.house_item_id ? 'fijo' : 'extra'),
        cents: x.kind === 'ingreso' ? x.amount_cents : -x.amount_cents
      });
    });
    // Pagos de gastos fijos hechos desde la cuenta común (sin "quién pagó").
    S.housePayments.forEach(function (hp) {
      if (payMonth(hp) !== month || hp.paid_by || houseOnCard(hp)) return;
      var it = S.houseItems.filter(function (h) { return h.id === hp.item_id; })[0];
      var who = commonPaidPersonal(it, hp);
      rows.push({ itemId: it ? it.id : null, date: hp.paid_on, text: it ? it.name : 'Gasto fijo', sub: 'Gasto fijo' + (hp.payment_method ? ' · ' + hp.payment_method : ''), type: 'fijo', cents: -hp.amount_cents, warn: who, covered: coveredBy(it, hp) });
    });
    // Gastos personales (100 % de una persona) que salieron de la cuenta común, por persona.
    var warnBy = {};
    rows.forEach(function (r) { if (r.warn) warnBy[r.warn] = (warnBy[r.warn] || 0) - r.cents; });
    rows.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (b.cents - a.cents); });
    S.balanceShown = { month: month, rows: rows };
    var tin = 0, tfijo = 0, textra = 0, tpers = 0, tret = 0;
    rows.forEach(function (r) {
      if (r.type === 'in') tin += r.cents; else if (r.type === 'fijo') tfijo -= r.cents;
      else if (r.type === 'personal') tpers -= r.cents; else if (r.type === 'retirada') tret -= r.cents; else textra -= r.cents;
    });
    var opening = openingBalance(month);
    var saldoComun = opening + tin - tret - tfijo - textra;
    var saldo = saldoComun - tpers;
    var html = '<div class="card">' + monthNavHtml(month) +
      '<div class="bal-top-h"><h2>Balance · ' + esc(monthLabel(month)) + '</h2>' +
      '<button type="button" class="info-btn bal-info-btn' + (S.balInfo.top ? ' on' : '') + '" data-action="toggle-bal-info" data-key="top" aria-label="Qué significa" title="Qué significa">i</button></div>' +
      (S.balInfo.top ? '<div class="bal-info">' +
        '<p>Es el dinero de la <b>cuenta común (Santander)</b> en este mes.</p>' +
        '<p><b>Saldo inicial</b> (si lo pones abajo) + <b>Entradas</b> (lo que ingresáis) − <b>Gastos fijos</b> y <b>Gastos extra</b> pagados desde la cuenta − <b>Salidas</b> (dinero que pasáis a vuestra cuenta) = <b>Saldo actual</b>.</p>' +
        '<p>Los avisos naranjas son gastos personales (de una sola persona) que salieron del Santander. Los de gastos fijos (seguros…) ya van dentro de lo que transfiere su dueño, así que no hay que devolverlos otra vez. Pulsa el aviso para verlos y marca «Cubierto con el aporte de…» para que deje de salir.</p>' +
        '<p><b>Detalle</b> muestra cada movimiento y cómo va cambiando el saldo.</p></div>' : '') +
      (SHOW_PERSONAL_CARDS ? '<label class="bal-switch"><input type="checkbox" data-bal-personal' + (incl ? ' checked' : '') + '>' +
      '<span>Incluir tarjetas personales (ING)</span></label>' +
      '<p class="muted bal-mode">' + (incl ? 'Cuenta común más los gastos extra pagados con las tarjetas ING de cada uno.' : 'Solo la cuenta común (Santander).') + '</p>' : '') +
      '<div class="bal-grid">' +
      '<div class="bal-row3">' +
      '<button type="button" class="bal-tile bal-tap" data-action="focus-opening"><span class="bal-l">Saldo inicial</span><span class="bal-v">' + (opening ? GF.formatCents(opening) : 'Pulsa aquí') + '</span></button>' +
      balTileHtml('in', 'in', 'Entradas', GF.formatCents(tin)) +
      balTileHtml('retirada', 'out', 'Salidas', (tret ? '−' : '') + GF.formatCents(tret)) +
      '</div>' +
      '<div class="bal-row2">' +
      balTileHtml('fijo', 'out', 'Gastos fijos', '−' + GF.formatCents(tfijo)) +
      balTileHtml('extra', 'out', 'Gastos extra' + (incl ? ' (cuenta común)' : ''), '−' + GF.formatCents(textra)) +
      '</div>' +
      balTileListHtml(rows) +
      (incl ? '<div class="bal-row2"><div class="bal-tile pers"><div class="bal-l">Tarjetas personales</div><div class="bal-v">−' + GF.formatCents(tpers) + '</div></div>' +
        '<div class="bal-tile"><div class="bal-l">Saldo Santander</div><div class="bal-v">' + GF.formatCents(saldoComun) + '</div></div></div>' : '') +
      '<div class="bal-tile total wide' + (saldo < 0 ? ' neg' : '') + '"><div class="bal-l">' + (incl ? 'Saldo con tarjetas' : 'Saldo actual cuenta común') + '</div><div class="bal-v">' + GF.formatCents(saldo) + '</div></div>' +
      '</div>' +
      faltaDeCadaUnoHtml(month) +
      (SHOW_PERSONAL_CARDS && !incl && personal.length ? '<p class="muted">Hay ' + personal.length + (personal.length === 1 ? ' gasto' : ' gastos') + ' con tarjetas personales este mes (' +
        GF.formatCents(personal.reduce(function (t, x) { return t + x.amount_cents; }, 0)) + '). Enciende el interruptor para verlos.</p>' : '') +
      superCardNoticeHtml(month) +
      Object.keys(warnBy).map(function (n) {
        return '<button type="button" class="warn-link" data-action="show-common-personal" data-who="' + esc(n) + '">' +
          '⚠ Gastos de ' + esc(n) + ' pagados con la cuenta común: <b>' + GF.formatCents(warnBy[n]) + '</b>. ' +
          '<span class="warn-go">Pulsa para verlos ›</span></button>';
      }).join('') +
      '</div>';
    html += accountsCardHtml(month);
    if (incl) html += personalCardHtml(personal, month);
    html += spendByShareHtml(month);
    html += cuentaCardHtml(month);
    html += '<button type="button" class="btn block' + (S.balanceDetail ? '' : ' primary') + '" data-action="balance-detail">' +
      (S.balanceDetail ? '▾ Ocultar detalle' : '▸ Detalle') + '</button>';
    if (S.balanceDetail) {
      if (!rows.length) html += '<p class="empty">No hay movimientos en la cuenta común este mes.</p>';
      else {
        var run = opening, pts = [opening];
        var trs = rows.map(function (r) {
          run += r.cents;
          pts.push(run);
          return '<tr class="' + r.type + '"><td>' + esc(r.date.slice(8, 10) + '/' + r.date.slice(5, 7)) + '</td>' +
            '<td><div class="bal-c">' + esc(r.text) + '</div><div class="bal-s">' + esc(r.sub) + '</div>' +
            (r.warn ? '<div class="bal-s warn-txt">⚠ Gasto de ' + esc(r.warn) + ' pagado con la cuenta común</div>' : '') +
            (r.covered ? '<div class="bal-s ok-txt">✓ Cubierto con el aporte de ' + esc(r.covered) + '</div>' : '') + '</td>' +
            '<td class="num bal-a">' + (r.cents >= 0 ? '+' : '−') + GF.formatCents(Math.abs(r.cents)) + '</td>' +
            '<td class="num bal-r' + (run < 0 ? ' neg' : '') + '">' + GF.formatCents(run) + '</td></tr>';
        }).join('');
        html += '<div class="card bal-detail"><h3>Evolución del saldo</h3>' + balanceChartSvg(pts) +
          '<table class="table bal-table"><thead><tr><th>Fecha</th><th>Concepto</th><th class="num">Importe</th><th class="num">Saldo</th></tr></thead>' +
          '<tbody>' + (opening ? '<tr><td></td><td><div class="bal-c">Saldo inicial</div></td><td></td><td class="num bal-r">' + GF.formatCents(opening) + '</td></tr>' : '') +
          trs + '</tbody></table></div>';
      }
    }
    html += '<form id="opening-form" class="card bal-open" data-month="' + esc(month) + '">' +
      '<div class="bal-open-t">Saldo al empezar ' + esc(monthLabel(month)) + '</div>' +
      '<p class="muted bal-open-help">Lo que había en el Santander el primer día del periodo. Sirve para que el saldo actual cuadre con el banco.</p>' +
      '<div class="bal-open-r">' +
      '<input name="obal" inputmode="decimal" placeholder="0,00" aria-label="Saldo inicial en euros" value="' + (opening ? GF.centsToInput(Math.abs(opening)) : '') + '">' +
      '<span class="bal-eur">€</span>' +
      '<label class="bal-neg"><input name="oneg" type="checkbox"' + (opening < 0 ? ' checked' : '') + '>Negativo</label>' +
      '<button type="submit" class="btn primary">Guardar</button></div></form>';
    // Registro de cambios en gastos fijos: por qué cambia lo que aporta cada uno.
    html += houseLogHtml();
    // Lo que transfiero (y los 2 PDF) en la pestaña Balance.
    html += transferBlockHtml(month);
    el.innerHTML = html;
  }

  // Recuadros de Balance que se pulsan para ver de qué movimientos sale su importe (S.balTile = el abierto).
  function balTileHtml(type, cls, label, value) {
    var on = S.balTile === type;
    return '<button type="button" class="bal-tile bal-tap ' + cls + (on ? ' on' : '') + '" data-action="toggle-bal-tile" data-type="' + type +
      '" aria-expanded="' + (on ? 'true' : 'false') + '"><span class="bal-l">' + label + ' <span class="bal-arrow">' + (on ? '▾' : '▸') + '</span></span>' +
      '<span class="bal-v">' + value + '</span></button>';
  }
  function balTileListHtml(rows) {
    var names = { 'in': 'Entradas', fijo: 'Gastos fijos', extra: 'Gastos extra', retirada: 'Salidas' };
    if (!names[S.balTile]) return '';
    var list = rows.filter(function (r) { return r.type === S.balTile; });
    if (S.balTile === 'retirada' && !list.length) return ''; // sin salidas no se muestra su recuadro
    var sum = list.reduce(function (t, r) { return t + Math.abs(r.cents); }, 0);
    return '<div class="bal-list">' + (list.length
      ? '<table class="table bal-table"><tbody>' + list.map(function (r) {
        return '<tr><td>' + esc(r.date.slice(8, 10) + '/' + r.date.slice(5, 7)) + '</td>' +
          '<td><div class="bal-c">' + esc(r.text) + '</div><div class="bal-s">' + esc(r.sub) + '</div></td>' +
          '<td class="num bal-a">' + GF.formatCents(Math.abs(r.cents)) + '</td></tr>';
      }).join('') + '<tr class="share-tot"><td></td><td>Total ' + names[S.balTile].toLowerCase() + '</td><td class="num">' + GF.formatCents(sum) + '</td></tr></tbody></table>'
      : '<p class="empty">No hay nada en ' + names[S.balTile].toLowerCase() + ' este mes.</p>') + '</div>';
  }

  // Gasto del mes de cada persona por reparto: gastos fijos del mes (lo pagado o, si falta, lo previsto)
  // y gastos extra de la cuenta común. Lo pagado con tarjetas personales ING no cuenta.
  function spendByShareHtml(month) {
    var a = S.members[0], b = S.members[1];
    if (!a || !b) return '';
    a = a.user_id; b = b.user_id;
    var groups = {}, order = [];
    function add(key, label, sortKey, amount, pctA) {
      if (!groups[key]) { groups[key] = { label: label, sort: sortKey, a: 0, b: 0, total: 0, n: 0 }; order.push(key); }
      var g = groups[key];
      g.total += amount; g.n++;
      if (pctA === null) return;
      var pa = Math.round(amount * pctA / 100);
      g.a += pa; g.b += amount - pa;
    }
    function addPct(amount, pctA) {
      if (pctA === null) { add('tbd', 'A determinar', 9, amount, null); return; }
      if (pctA === 50) add('50', 'Casa 50 / 50', 1, amount, 50);
      else if (pctA === 100) add('pa', 'Personal ' + memberName(a), 4, amount, 100);
      else if (pctA === 0) add('pb', 'Personal ' + memberName(b), 5, amount, 0);
      // Corto para que quepa en una línea: el primer número es el % de la primera columna.
      else add('r' + pctA, 'Niños ' + pctA + ' / ' + (100 - pctA), 2 + (pctA > 50 ? 0 : 0.5), amount, pctA);
    }
    houseEntries(month).forEach(function (en) {
      var it = en.item;
      if (it.tickets) return; // el súper se cuenta por sus tickets (gastos extra)
      var pay = housePaymentOf(it.id, month);
      if (houseOnCard(pay)) return; // tarjeta de crédito: va a su deuda
      var amount = pay ? pay.amount_cents : en.amount;
      if (!amount) return;
      if (it.split_tbd) { addPct(amount, null); return; }
      var pct = pickFor(it.id, month, a);
      addPct(amount, pct === null ? defaultPctFor(it, a) : pct);
    });
    S.movements.forEach(function (x) {
      if (x.kind !== 'salida' || paidByPerson(x) || movOnCard(x) || movementMonth(x) !== month || isPrevisto(x)) return;
      if (x.split_tbd) { addPct(x.amount_cents, null); return; }
      var pctA = x.split_pct === 50 ? 50 : (x.split_member === a ? x.split_pct : x.split_member === b ? 100 - x.split_pct : 50);
      addPct(x.amount_cents, pctA);
    });
    var html = '<div class="card bal-card">' + balCardHead('Gasto de cada uno', month, 'share') +
      (S.balInfo.share ? '<div class="bal-info">' +
        '<p><b>Es solo informativo: no es una deuda.</b> Suma todo lo que se gastó este mes y te dice qué parte le corresponde a cada uno.</p>' +
        '<p>Cuenta los <b>gastos fijos</b> (lo pagado o, si aún falta, lo previsto) y los <b>gastos extra</b> de la cuenta común, cada uno con su reparto.</p>' +
        '<p><b>50 / 50</b>: a medias. <b>Niños 70 / 30</b>: ' + esc(memberName(a)) + ' paga el primer porcentaje y ' + esc(memberName(b)) + ' el segundo. ' +
        '<b>Personal</b>: es entero de esa persona.</p>' +
        '<p>El número pequeño al lado de cada reparto es cuántos gastos hay. Lo pagado con las tarjetas ING personales no cuenta aquí: eso está en "Cuentas entre vosotros".</p></div>' : '');
    if (S.balOpen.share) return html + transferShareHtml(month, a, b) + '</div>';
    if (!S.balOpen.share) return html + '</div>';
    if (!order.length) return html + '<p class="empty">No hay gastos este mes.</p></div>';
    order.sort(function (x, y) { return groups[x].sort - groups[y].sort; });
    var ta = 0, tb = 0, tt = 0, tbd = 0;
    var trs = order.map(function (k) {
      var g = groups[k];
      tt += g.total;
      if (k === 'tbd') tbd = g.total; else { ta += g.a; tb += g.b; }
      return '<tr><td>' + esc(g.label) + ' <span class="bal-n">' + g.n + '</span></td>' +
        '<td class="num">' + (k === 'tbd' ? '—' : GF.formatCents(g.a)) + '</td>' +
        '<td class="num">' + (k === 'tbd' ? '—' : GF.formatCents(g.b)) + '</td>' +
        '<td class="num">' + GF.formatCents(g.total) + '</td></tr>';
    }).join('');
    // Totales grandes de cada uno arriba y el detalle por reparto en la tabla.
    var pctOf = function (v) { return tt ? Math.round(v * 100 / tt) : 0; };
    html += '<div class="bal-kpis">' +
      '<div class="bal-kpi"><div class="bal-kpi-l">' + esc(memberName(a)) + '</div><div class="bal-kpi-v">' + GF.formatCents(ta) + '</div>' +
        '<div class="bal-kpi-s">' + pctOf(ta) + ' % del total</div></div>' +
      '<div class="bal-kpi"><div class="bal-kpi-l">' + esc(memberName(b)) + '</div><div class="bal-kpi-v">' + GF.formatCents(tb) + '</div>' +
        '<div class="bal-kpi-s">' + pctOf(tb) + ' % del total</div></div></div>';
    html += '<table class="table share-table"><thead><tr><th>Reparto</th><th class="num">' + esc(memberName(a)) + '</th><th class="num">' +
      esc(memberName(b)) + '</th><th class="num">Total</th></tr></thead><tbody>' + trs +
      '<tr class="share-tot"><td>Total</td><td class="num">' + GF.formatCents(ta) + '</td><td class="num">' + GF.formatCents(tb) +
      '</td><td class="num">' + GF.formatCents(tt) + '</td></tr></tbody></table>';
    if (tbd) html += '<p class="warn-txt">⚠ ' + GF.formatCents(tbd) + ' con reparto "a determinar" no se asignan a nadie. Ponles reparto para que cuenten.</p>';
    return html + '</div>';
  }

  // Lo que aporta cada uno a la cuenta común, por partes (mismo cálculo que "Lo que transfiero" y el PDF).
  function transferPartsFor(uid, month) {
    var r = { casa: 0, ninos: 0, personal: 0, pend: 0, late: 0, adj: 0, plan: 0, total: 0 };
    houseEntries(month).forEach(function (en) {
      if (notTransferred(en.item, month)) return;
      var pct = pickFor(en.item.id, month, uid);
      if (pct === null) pct = defaultPctFor(en.item, uid);
      var v = Math.round(en.amount * pct / 100);
      var g = splitGroup(en.item);
      if (g === 'casa') r.casa += v; else if (g === 'otros') r.personal += v; else r.ninos += v;
    });
    r.pend = pendingPrevFor(uid, month);
    r.late = latePaidFor(uid, month);
    r.adj = closingAdjustFor(uid, month);
    r.plan = planAdjustFor(uid, month);
    r.total = r.casa + r.ninos + r.personal + r.pend + r.late + r.adj + r.plan;
    return r;
  }

  // Cuadro único: casa, niños, personal, pendientes de diciembre y ajuste, con el total que se transfiere.
  function transferShareHtml(month, a, b) {
    var pa = transferPartsFor(a, month), pb = transferPartsFor(b, month);
    var tt = pa.total + pb.total;
    var pctOf = function (v) { return tt ? Math.round(v * 100 / tt) : 0; };
    var row = function (label, x, y, attrs) {
      return '<tr><td' + (attrs || '') + '>' + esc(label) + '</td><td class="num">' + GF.formatCents(x) + '</td><td class="num">' + GF.formatCents(y) + '</td><td class="num">' + GF.formatCents(x + y) + '</td></tr>';
    };
    // Texto largo: se ve cortado con «…» y al pulsarlo aparece entero (no empuja la tabla).
    var lateFull = 'De meses anteriores, pagado con dinero de ' + monthLabel(month);
    var lateOpen = !!S.balCutOpen;
    var lateAttrs = ' class="bal-cut' + (lateOpen ? ' open' : '') + '" data-action="toggle-bal-cut" role="button" tabindex="0" aria-expanded="' + lateOpen + '"';
    var h = '<div class="bal-kpis">' +
      '<div class="bal-kpi"><div class="bal-kpi-l">' + esc(memberName(a)) + '</div><div class="bal-kpi-v">' + GF.formatCents(pa.total) + '</div>' +
        '<div class="bal-kpi-s">' + pctOf(pa.total) + ' % · a transferir</div></div>' +
      '<div class="bal-kpi"><div class="bal-kpi-l">' + esc(memberName(b)) + '</div><div class="bal-kpi-v">' + GF.formatCents(pb.total) + '</div>' +
        '<div class="bal-kpi-s">' + pctOf(pb.total) + ' % · a transferir</div></div></div>';
    h += '<table class="table share-table"><thead><tr><th>Qué aporta</th><th class="num">' + esc(memberName(a)) + '</th><th class="num">' +
      esc(memberName(b)) + '</th><th class="num">Total</th></tr></thead><tbody>' +
      row('Casa 50 / 50', pa.casa, pb.casa) +
      row('Niños (70 / 30)', pa.ninos, pb.ninos) +
      row('Personal (100 %)', pa.personal, pb.personal) +
      row('Pendiente de ' + monthLabel(shiftMonth(month, -1)), pa.pend, pb.pend) +
      (pa.late || pb.late ? row(lateOpen ? lateFull : 'De meses anteriores…', pa.late, pb.late, lateAttrs) : '') +
      (pa.plan || pb.plan ? row('Plan de pagos de deudas', pa.plan, pb.plan) : '') +
      row('Ajuste del cierre', pa.adj, pb.adj) +
      '<tr class="share-tot"><td>Total a transferir</td><td class="num">' + GF.formatCents(pa.total) + '</td><td class="num">' +
      GF.formatCents(pb.total) + '</td><td class="num">' + GF.formatCents(tt) + '</td></tr></tbody></table>';
    return h;
  }

  // Cabecera de las tarjetas de Balance: título, mes en pequeño y la "i" que abre la explicación.
  function balCardHead(title, month, key) {
    var open = !!S.balOpen[key];
    return '<div class="bal-head' + (open ? ' open' : '') + '" data-action="toggle-bal-open" data-key="' + key + '" role="button" aria-expanded="' + open + '">' +
      '<h2>' + esc(title) + '</h2><span class="bal-month">' + esc(monthLabel(month)) + '</span>' +
      '<span class="bal-caret">' + (open ? '▾' : '▸') + '</span>' +
      '<button type="button" class="info-btn bal-info-btn' + (S.balInfo[key] ? ' on' : '') + '" data-action="toggle-bal-info" data-key="' + key +
      '" aria-label="Qué significa" title="Qué significa">i</button></div>';
  }

  // Tarjetas personales del mes: cuánto ha puesto cada uno y quién debe a quién según el reparto de cada gasto.
  function personalCardHtml(list, month) {
    var a = meId(), p = partnerRow();
    var html = '<div class="card"><h2>Tarjetas personales · ' + esc(monthLabel(month)) + '</h2>';
    if (!p) return html + '<p class="empty">Falta la otra persona del hogar.</p></div>';
    var b = p.user_id;
    var r = GF.personalSplit(list, a, b, PERSONAL_SPLIT_MODE);
    if (!r.count) return html + '<p class="empty">No hay gastos con tarjetas personales este mes.</p></div>';
    [a, b].forEach(function (id) {
      var put = r.paid[id] + r.tbd[id];
      html += '<p>' + accountTagHtml(id) + ' ' + esc(memberName(id)) + ' ha puesto <b>' + GF.formatCents(put) + '</b> con su tarjeta' +
        (PERSONAL_SPLIT_MODE !== 'totales' ? ' · le toca <b>' + GF.formatCents(r.share[id]) + '</b>' : '') + '</p>';
    });
    if (PERSONAL_SPLIT_MODE !== 'totales') {
      html += r.amount
        ? '<p class="bal-owe">' + esc(memberName(r.debtorId)) + ' debe a ' + esc(memberName(r.creditorId)) + ' <b>' + GF.formatCents(r.amount) + '</b></p>'
        : '<p class="bal-owe">Estáis en paz con las tarjetas personales.</p>';
      var tbd = r.tbd[a] + r.tbd[b];
      if (tbd) html += '<p class="warn-txt">⚠ ' + GF.formatCents(tbd) + ' con reparto "a determinar" no entran en la cuenta. Ponles reparto en Gastos Extra.</p>';
      html += '<p class="muted">Cada gasto se reparte según su reparto (50/50, 70/30, 100 %…).</p>';
    }
    return html + '</div>';
  }

  // ---------- Cuentas entre los dos (versión 173) ----------
  // Reglas: 1) lo que uno paga con su ING y era de los dos: el otro le debe su parte.
  //         2) lo que la cuenta común paga y era de uno solo: esa persona lo devuelve al 100 % a la cuenta.
  // Los gastos fijos personales que salen del Santander ya van en "Lo que transfiero" de su dueño (no se cobran dos veces).
  // Los gastos privados (100 % tuyos con tu ING) y los "a determinar" no entran.
  function pairIds() {
    var a = S.members[0], b = S.members[1];
    return a && b ? [a.user_id, b.user_id] : null;
  }

  // Líneas del mes: { sec, date, text, amount, kind, debtor, creditor, who, note, ledgerId }
  // sec: 'ing' (ING para los dos), 'fijoing' (gasto fijo pagado con dinero de uno), 'comun' (personal con la cuenta común),
  //      'incl' (gasto fijo personal del Santander ya incluido en lo que transfiere su dueño: no suma nada).
  function monthAccountLines(month) {
    var ids = pairIds();
    if (!ids) return { lines: [], tbd: 0 };
    var other = function (u) { return u === ids[0] ? ids[1] : ids[0]; };
    var lines = [], tbd = 0;
    // Parte (%) de u en un gasto según su reparto.
    var expPct = function (pct, mem, u) {
      if (!mem || pct === 50) return 50;
      return mem === u ? pct : 100 - pct;
    };
    // Tarjeta de crédito que suma a una deuda: la deuda se paga como diga la deuda (50/50 o de uno),
    // pero el gasto es de quien diga su reparto. La diferencia queda entre los dos.
    var cardLine = function (d, date, text, amt, pctA, priv, payer, by) {
      var debtA = d.assigned_to ? (d.assigned_to === ids[0] ? 100 : 0) : 50;
      var diff = pctA - debtA; // > 0: A debe a B
      var part = Math.round(amt * Math.abs(diff) / 100);
      if (!part) return;
      var debtor = diff > 0 ? ids[0] : ids[1];
      lines.push({ sec: 'tarjeta', date: date, text: text, total: amt, amount: part, kind: 'between',
        debtor: debtor, creditor: other(debtor), priv: !!priv, payer: payer || null, by: by || null,
        note: 'Deuda ' + d.name + ' (' + (d.assigned_to ? '100 % ' + memberName(d.assigned_to) : '50 / 50') + '); el gasto es ' +
          (pctA === 100 ? '100 % de ' + memberName(ids[0]) : pctA === 0 ? '100 % de ' + memberName(ids[1]) :
            pctA + ' / ' + (100 - pctA)) });
    };
    S.movements.forEach(function (x) {
      if (x.kind !== 'salida' || movementMonth(x) !== month) return;
      if (superCardTicket(x)) return; // lo paga el presupuesto del súper (cuenta común): nada entre los dos
      if (x.split_tbd) { tbd += x.amount_cents; return; }
      var amt = x.amount_cents;
      var cd = cardDebtFor(x.payment_method, x.movement_date);
      if (cd) {
        cardLine(cd, x.movement_date, x.description || 'Gasto', amt, expPct(x.split_pct, x.split_member, ids[0]), isPrivateMovement(x), x.member_id, x.created_by);
        return;
      }
      if (x.member_id) {
        if (isPrivateMovement(x) || ids.indexOf(x.member_id) < 0) return;
        var o = other(x.member_id);
        var pctO = !x.split_member || x.split_pct === 50 ? 50 : (x.split_member === o ? x.split_pct : 100 - x.split_pct);
        var part = Math.round(amt * pctO / 100);
        if (!part) return;
        lines.push({ sec: 'ing', date: x.movement_date, text: x.description || 'Gasto', total: amt, amount: part,
          kind: 'between', debtor: o, creditor: x.member_id, note: pctO + ' % de ' + memberName(o) });
        return;
      }
      // Cuenta común: solo cuenta si el gasto es de una sola persona.
      var owner = x.split_pct === 100 ? x.split_member : x.split_pct === 0 && x.split_member ? other(x.split_member) : null;
      if (!owner || ids.indexOf(owner) < 0) return;
      lines.push({ sec: 'comun', date: x.movement_date, text: x.description || 'Gasto', total: amt, amount: amt,
        kind: 'return', who: owner, note: '100 % de ' + memberName(owner) });
    });
    S.housePayments.forEach(function (hp) {
      if (hp.due_month !== month) return;
      var it = S.houseItems.filter(function (h) { return h.id === hp.item_id; })[0];
      var hd = cardDebtFor(hp.payment_method, hp.paid_on);
      if (hd) {
        if (it && !it.split_tbd) cardLine(hd, hp.paid_on, it.hidden ? 'Gasto personal oculto' : it.name, hp.amount_cents, sharePctFor(it, ids[0]), false, null);
        return;
      }
      if (hp.paid_by) {
        if (!it || it.split_tbd || ids.indexOf(hp.paid_by) < 0) return;
        var o2 = other(hp.paid_by);
        var p2 = sharePctFor(it, o2);
        var part2 = Math.round(hp.amount_cents * p2 / 100);
        if (!part2) return;
        var led = S.debtLedger.filter(function (l) { return l.house_payment_id === hp.id; })[0];
        lines.push({ sec: 'fijoing', date: hp.paid_on, text: it.name, total: hp.amount_cents, amount: part2,
          kind: 'between', debtor: o2, creditor: hp.paid_by, note: p2 + ' % de ' + memberName(o2), ledgerId: led ? led.id : null });
        return;
      }
      // Pagado desde la cuenta común. Sin el gasto (oculto por su dueño) no se sabe de quién es: ya va en su transferencia.
      var own = it ? soleOwnerOf(it) : null;
      if (!own || ids.indexOf(own) < 0) return;
      var pick = pickFor(it.id, month, own);
      if (pick === null) pick = defaultPctFor(it, own);
      var miss = Math.round(hp.amount_cents * Math.max(0, 100 - pick) / 100);
      var name = it.hidden ? 'Gasto personal oculto' : it.name;
      lines.push({ sec: 'incl', date: hp.paid_on, text: name, total: hp.amount_cents, amount: miss,
        kind: 'return', who: own, note: miss ? 'en tu transferencia solo pones el ' + pick + ' %' : 'ya incluido en lo que transfiere ' + memberName(own) });
    });
    lines.sort(function (p, q) { return p.date < q.date ? -1 : p.date > q.date ? 1 : 0; });
    return { lines: lines, tbd: tbd };
  }

  function closingOf(month) {
    return (S.monthClosings || []).filter(function (c) { return c.month === month; })[0] || null;
  }

  // Ajuste que trae "Lo que transfiero" de un mes por el cierre del mes anterior (céntimos, puede ser negativo).
  function closingAdjustFor(uid, month) {
    var c = closingOf(shiftMonth(month, -1));
    var v = c && c.adjustments ? parseInt(c.adjustments[uid], 10) : 0;
    return isNaN(v) ? 0 : v;
  }

  // Texto "X debe a Y 19,00 €" y lo que devuelve cada uno, para la tarjeta y la ventana.
  function accountsSummaryHtml(r, ids) {
    var s = r.amount
      ? '<p class="bal-owe">' + esc(memberName(r.debtorId)) + ' debe a ' + esc(memberName(r.creditorId)) + ' <b>' + GF.formatCents(r.amount) + '</b></p>'
      : '<p class="bal-owe">Entre vosotros estáis en paz.</p>';
    var backs = ids.filter(function (u) { return r.back[u]; });
    if (backs.length) {
      s += '<p>Devolver a la cuenta común: ' + backs.map(function (u) {
        return esc(memberName(u)) + ' <b>' + GF.formatCents(r.back[u]) + '</b>';
      }).join(' · ') + '</p>';
    }
    return s;
  }

  function adjustText(v) {
    return v > 0 ? 'transfiere ' + GF.formatCents(v) + ' más' : v < 0 ? 'transfiere ' + GF.formatCents(-v) + ' menos' : 'sin cambios';
  }

  // Tarjeta de Balance "Cuentas entre X y Y".
  function accountsCardHtml(month) {
    var ids = pairIds();
    if (!ids) return '';
    var title = 'Cuentas entre ' + memberName(ids[0]) + ' y ' + memberName(ids[1]);
    var html = '<div class="card bal-card acc-card">' + balCardHead(title, month, 'accounts') +
      (S.balInfo.accounts ? '<div class="bal-info">' +
        '<p>Aquí se ve quién debe a quién por lo que no se pagó de la forma "normal". Hay dos reglas:</p>' +
        '<p><b>1.</b> Si pagas con tu <b>ING</b> algo que era de los dos, el otro te debe su parte (50 %, 30 %, lo que diga el reparto).</p>' +
        '<p><b>2.</b> Si la <b>cuenta común</b> paga algo que era solo de uno, esa persona lo <b>devuelve entero</b> a la cuenta, porque el Santander es para gastos comunes.</p>' +
        '<p><b>3.</b> Si se paga con una <b>tarjeta de crédito</b> que suma a una deuda, la deuda se paga como diga la deuda (por ejemplo 50 / 50). Si el gasto era solo de uno, o se reparte distinto, la diferencia va aquí: por ejemplo, 100 € personales de una persona en una deuda a medias son 50 € que le debe a la otra.</p>' +
        '<p>Los seguros y demás gastos fijos personales domiciliados en el Santander ya están dentro de lo que transfiere su dueño, así que no se cobran otra vez.</p>' +
        '<p>Lo que pagas con tu ING y es 100 % tuyo, y lo que está "a determinar", no entra.</p>' +
        '<p>Pulsa <b>Ver detalle</b> para ver gasto a gasto. Al cerrar el mes, el resultado se suma o se resta a <b>Lo que transfiero</b> del mes siguiente (pestaña Gastos Fijos, al final): no hace falta hacer Bizum.</p></div>' : '');
    if (!S.balOpen.accounts) return html + '</div>';
    if (S.closingsMissing) html += '<p class="warn-txt">Para poder cerrar el mes falta ejecutar el SQL 49 en Supabase.</p>';
    var c = closingOf(month);
    var data = monthAccountLines(month);
    var r = GF.monthAccounts(data.lines, ids[0], ids[1]);
    if (c) {
      var cr = (c.detail && c.detail.result) || null;
      html += '<p class="acc-closed">✓ Mes cerrado el ' + fmtDate(String(c.closed_at || '').slice(0, 10)) + ' · llevado a ' + esc(monthLabel(shiftMonth(month, 1))) + '</p>';
      if (cr) html += accountsSummaryHtml(cr, ids);
      html += ids.map(function (u) {
        return '<p class="muted">' + esc(memberName(u)) + ' en ' + esc(monthLabel(shiftMonth(month, 1))) + ': ' + adjustText(parseInt(c.adjustments[u], 10) || 0) + '</p>';
      }).join('');
    } else if (!data.lines.length) {
      html += '<p class="empty">Este mes no hay nada que compensar entre vosotros.</p>';
    } else {
      html += accountsSummaryHtml(r, ids);
    }
    if (data.tbd) html += tbdLinkHtml(data.tbd, month, 'no cuentan aquí');
    html += '<button type="button" class="btn primary block" data-action="accounts-open" data-month="' + esc(month) + '">' +
      (c ? 'Ver detalle del cierre' : 'Ver detalle y cerrar el mes') + '</button>';
    return html + '</div>';
  }

  var PRIV_CARD_TEXT = 'Gasto personal con tarjeta de crédito';

  // Aviso "a determinar" pulsable: lleva a Gastos Extra mostrando solo esos gastos.
  function tbdLinkHtml(cents, month, tail) {
    return '<button type="button" class="warn-link" data-action="show-tbd" data-month="' + esc(month) + '">⚠ ' + GF.formatCents(cents) +
      ' de gastos extra con reparto "a determinar" ' + esc(tail) + '. <span class="warn-go">Pulsa para verlos ›</span></button>';
  }

  var ACC_SECTIONS = [
    ['ing', 'Pagado con el ING de uno y era de los dos', 'El otro debe su parte a quien pagó.'],
    ['fijoing', 'Gastos fijos pagados con el dinero de uno', 'El otro debe su parte a quien pagó.'],
    ['tarjeta', 'Pagado con tarjeta de crédito (suma a una deuda)', 'La deuda se paga como diga la deuda; si el gasto se reparte distinto, la diferencia queda entre vosotros.'],
    ['comun', 'Gastos personales pagados con la cuenta común', 'Su dueño devuelve el 100 % a la cuenta común.'],
    ['incl', 'Gastos fijos personales domiciliados en la cuenta común', 'Ya van en "Lo que transfiero" de su dueño: no suman nada (salvo que su dueño ponga menos del 100 %).']
  ];

  // Ventana con el detalle: cada gasto, cómo cuenta y el resultado. Desde aquí se cierra (o reabre) el mes.
  function openAccounts(month) {
    var ids = pairIds();
    if (!ids) return;
    S.accountsMonth = month;
    var c = closingOf(month);
    var live = monthAccountLines(month);
    var lines = c && c.detail && c.detail.lines ? c.detail.lines : live.lines;
    var r = GF.monthAccounts(lines, ids[0], ids[1]);
    var next = shiftMonth(month, 1);
    $('accounts-title').textContent = 'Cuentas entre ' + memberName(ids[0]) + ' y ' + memberName(ids[1]) + ' · ' + monthLabel(month);
    var html = '<div class="acc-body">';
    if (c) {
      html += '<p class="acc-closed">✓ Mes cerrado el ' + fmtDate(String(c.closed_at || '').slice(0, 10)) +
        ' por ' + esc(memberName(c.closed_by)) + '. Esto es lo que se guardó al cerrar.</p>';
      var nowR = GF.monthAccounts(live.lines, ids[0], ids[1]);
      if (ids.some(function (u) { return nowR.adjust[u] !== r.adjust[u]; })) {
        html += '<p class="warn-txt">⚠ Desde el cierre han cambiado gastos de este mes. Si quieres que cuenten, reabre el mes y vuelve a cerrarlo.</p>';
      }
    }
    ACC_SECTIONS.forEach(function (sec) {
      var list = lines.filter(function (l) { return l.sec === sec[0]; });
      if (!list.length) return;
      var sum = list.reduce(function (t, l) { return t + l.amount; }, 0);
      html += '<h3 class="acc-h">' + esc(sec[1]) + '</h3><p class="muted">' + esc(sec[2]) + '</p>' +
        '<table class="table acc-table"><thead><tr><th>Fecha</th><th>Gasto</th><th class="num">Importe</th><th>Cómo cuenta</th><th class="num">Cuenta</th></tr></thead><tbody>' +
        list.map(function (l) {
          var how = l.kind === 'between'
            ? esc(memberName(l.debtor)) + ' debe a ' + esc(memberName(l.creditor))
            : (l.amount ? esc(memberName(l.who)) + ' devuelve' : 'Nada');
          return '<tr><td>' + esc(String(l.date || '').slice(8, 10) + '/' + String(l.date || '').slice(5, 7)) + '</td>' +
            '<td><div>' + esc(l.text) + '</div><div class="bal-s">' + esc(l.note || '') + '</div></td>' +
            '<td class="num">' + GF.formatCents(l.total) + '</td><td>' + how + '</td>' +
            '<td class="num"><b>' + GF.formatCents(l.amount) + '</b></td></tr>';
        }).join('') +
        '<tr class="share-tot"><td></td><td>Total</td><td></td><td></td><td class="num">' + GF.formatCents(sum) + '</td></tr></tbody></table>';
    });
    if (!lines.length) html += '<p class="empty">Este mes no hay nada que compensar entre vosotros.</p>';
    // Resultado paso a paso.
    var a = ids[0], b = ids[1];
    html += '<h3 class="acc-h">Resultado</h3><table class="table acc-table"><tbody>' +
      '<tr><td>' + esc(memberName(a)) + ' debe a ' + esc(memberName(b)) + '</td><td class="num">' + GF.formatCents(r.owes[a]) + '</td></tr>' +
      '<tr><td>' + esc(memberName(b)) + ' debe a ' + esc(memberName(a)) + '</td><td class="num">' + GF.formatCents(r.owes[b]) + '</td></tr>' +
      '<tr class="share-tot"><td>' + (r.amount ? 'Neto: ' + esc(memberName(r.debtorId)) + ' debe a ' + esc(memberName(r.creditorId)) : 'Neto: en paz') + '</td><td class="num">' + GF.formatCents(r.amount) + '</td></tr>' +
      '<tr><td>' + esc(memberName(a)) + ' devuelve a la cuenta común</td><td class="num">' + GF.formatCents(r.back[a]) + '</td></tr>' +
      '<tr><td>' + esc(memberName(b)) + ' devuelve a la cuenta común</td><td class="num">' + GF.formatCents(r.back[b]) + '</td></tr>' +
      '</tbody></table>';
    html += '<h3 class="acc-h">Qué pasa al cerrar el mes</h3>' +
      '<p class="muted">No hace falta hacer Bizum. Se suma o se resta a <b>Lo que transfiero</b> de ' + esc(monthLabel(next)) +
      ' (pestaña Gastos Fijos, al final), como una línea "Ajuste de ' + esc(monthLabel(month)) + '". ' +
      'Quien debe, transfiere más a la cuenta común; a quien le deben, transfiere menos. Así la cuenta recupera lo personal y la deuda entre vosotros queda pagada.</p>' +
      '<table class="table acc-table"><tbody>' + ids.map(function (u) {
        var parts = [];
        if (r.back[u]) parts.push('devuelve ' + GF.formatCents(r.back[u]));
        if (r.debtorId === u) parts.push('+ ' + GF.formatCents(r.amount) + ' que debe');
        if (r.creditorId === u) parts.push('− ' + GF.formatCents(r.amount) + ' que le deben');
        return '<tr><td><b>' + esc(memberName(u)) + '</b><div class="bal-s">' + esc(parts.join(' ') || 'nada') + '</div></td>' +
          '<td class="num"><b>' + esc(adjustText(r.adjust[u])) + '</b></td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="muted">Las diferencias de gastos fijos que salen aquí se marcan como saldadas en la pestaña Deudas al cerrar el mes.</p>';
    if (c) {
      html += '<button type="button" class="btn block" data-action="accounts-reopen" data-month="' + esc(month) + '">Reabrir el mes (quita el ajuste de ' + esc(monthLabel(next)) + ')</button>';
    } else if (S.closingsMissing) {
      html += '<p class="warn-txt">Para poder cerrar el mes falta ejecutar el SQL 49 en Supabase.</p>';
    } else {
      html += '<button type="button" class="btn primary block" data-action="accounts-close" data-month="' + esc(month) + '">Cerrar ' + esc(monthLabel(month)) + ' y llevar a ' + esc(monthLabel(next)) + '</button>';
    }
    if (live.tbd && !c) html += tbdLinkHtml(live.tbd, month, 'no cuentan. Ponles reparto antes de cerrar');
    $('accounts-body').innerHTML = html + '</div>';
    $('accounts').classList.remove('hidden');
  }

  function closeAccountsMonth(month) {
    var ids = pairIds();
    if (!ids || closingOf(month)) return;
    var data = monthAccountLines(month);
    var r = GF.monthAccounts(data.lines, ids[0], ids[1]);
    var ledgerIds = data.lines.filter(function (l) { return l.ledgerId; }).map(function (l) { return l.ledgerId; });
    var openLedger = ledgerIds.filter(function (id) {
      return S.debtLedger.some(function (l) { return l.id === id && !l.settled_on; });
    });
    // Lo privado se guarda sin el concepto (el cierre lo ven los dos).
    var saved = data.lines;
    var row = { household_id: S.householdId, month: month, adjustments: r.adjust, closed_by: meId(),
      detail: { lines: saved, result: r, ledger_ids: openLedger } };
    sb.from('month_closings').insert(row).then(function (res) {
      if (res.error) throw res.error;
      if (!openLedger.length) return;
      return sb.from('debt_ledger').update({ settled_on: todayIso(), settled_by: meId() }).in('id', openLedger)
        .then(function (u) { if (u.error) throw u.error; });
    }).then(function () {
      toast('Mes cerrado: el ajuste está en Lo que transfiero de ' + monthLabel(shiftMonth(month, 1)));
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('balance');
      openAccounts(month);
    }).catch(function (e) {
      toast(/month_closings/.test(errMsg(e)) ? 'Falta ejecutar el SQL 49 en Supabase' : errMsg(e), true);
    });
  }

  function reopenAccountsMonth(month) {
    var c = closingOf(month);
    if (!c) return;
    var led = (c.detail && c.detail.ledger_ids) || [];
    sb.from('month_closings').delete().eq('id', c.id).then(function (res) {
      if (res.error) throw res.error;
      if (!led.length) return;
      return sb.from('debt_ledger').update({ settled_on: null, settled_by: null }).in('id', led)
        .then(function (u) { if (u.error) throw u.error; });
    }).then(function () {
      toast('Mes reabierto');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('balance');
      openAccounts(month);
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // Saldo con el que empieza el mes en la cuenta común (households.opening_balances, SQL 32).
  function openingBalance(month) {
    var m = (S.household && S.household.opening_balances) || {};
    var v = parseInt(m[month], 10);
    return isNaN(v) ? 0 : v;
  }

  function saveOpening(form) {
    if (!('opening_balances' in S.household)) { toast('Falta ejecutar el SQL 32 en Supabase', true); return; }
    var txt = form.elements.obal.value.trim();
    var cents = txt ? GF.parseEuros(txt) : 0;
    if (cents === null) { toast('Importe no válido (ej: 1250,00)', true); return; }
    if (form.elements.oneg.checked) cents = -cents;
    var map = Object.assign({}, S.household.opening_balances || {});
    var month = form.getAttribute('data-month');
    if (cents) map[month] = cents; else delete map[month];
    setBusy(form, true);
    sb.from('households').update({ opening_balances: map }).eq('id', S.householdId).then(function (r) {
      if (r.error) throw r.error;
      toast('Saldo inicial guardado');
      return loadAll();
    }).then(function () {
      setBusy(form, false);
      renderAll();
      setTab('balance');
    }).catch(function (e) { failForm(form, e); });
  }

  // Línea del saldo acumulado movimiento a movimiento (SVG sencillo, sin librerías).
  function balanceChartSvg(pts) {
    var W = 320, H = 110, P = 8;
    var min = Math.min.apply(null, pts.concat([0])), max = Math.max.apply(null, pts.concat([0]));
    if (max === min) max = min + 1;
    var x = function (i) { return P + (W - 2 * P) * (pts.length < 2 ? 0 : i / (pts.length - 1)); };
    var y = function (v) { return P + (H - 2 * P) * (1 - (v - min) / (max - min)); };
    var d = pts.map(function (v, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); }).join(' ');
    var last = pts[pts.length - 1];
    return '<svg class="bal-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Evolución del saldo">' +
      '<line x1="' + P + '" x2="' + (W - P) + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" class="bal-zero"/>' +
      '<path d="' + d + ' L' + x(pts.length - 1).toFixed(1) + ' ' + y(0).toFixed(1) + ' L' + x(0).toFixed(1) + ' ' + y(0).toFixed(1) + ' Z" class="bal-area"/>' +
      '<path d="' + d + '" class="bal-line' + (last < 0 ? ' neg' : '') + '"/>' +
      '</svg>';
  }

  // Icono de papelera (el mismo de la lista de la compra) para los botones de borrar.
  var TRASH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';

  function trashBtnHtml(action, id) {
    return '<button type="button" class="icon-btn" data-action="' + action + '" data-id="' + esc(id) + '" aria-label="Borrar" title="Borrar">' + TRASH_SVG + '</button>';
  }

  // Cuotas de Gastos Fijos (casa y niños) del mes: lo ya pagado y lo que falta por pagar.
  function casaPaidPending(month) {
    var paid = 0, pending = 0;
    houseEntries(month).forEach(function (en) {
      var pay = housePaymentOf(en.item.id, month);
      if (pay) paid += pay.amount_cents; else pending += en.amount;
    });
    return { paid: paid, pending: pending };
  }

  // Botón desplegable "Añadir Gastos Extra": hacer foto, subir foto, nuevo gasto e importar extracto.
  function casaModuleHtml(month) {
    var open = !!S.extraAddOpen;
    return '<div class="add-extra' + (open ? ' open' : '') + '">' +
      '<button type="button" class="btn primary block add-extra-toggle" data-action="extra-add-toggle" aria-expanded="' + open + '">' +
      '<span>+ Añadir Gastos Extra</span><span class="add-extra-caret">' + (open ? '▴' : '▾') + '</span></button>' +
      (open ? '<div class="add-extra-menu">' +
        '<button type="button" class="btn" data-action="read-ticket">📷 Hacer foto</button>' +
        '<button type="button" class="btn" data-action="read-ticket-gallery">🖼 Subir foto</button>' +
        '<button type="button" class="btn" data-action="new-movement" data-kind="salida">✎ Nuevo gasto</button>' +
        '<button type="button" class="btn" data-action="import-open">⇩ Importar extracto bancario (PDF)</button>' +
        '</div>' : '') +
      '</div>';
  }

  function movSplitText(x) {
    return x.split_tbd ? 'reparto a determinar' : x.split_pct === 50 ? '50 / 50' : (x.split_member === meId()
      ? x.split_pct + ' % yo / ' + (100 - x.split_pct) + ' % pareja'
      : (100 - x.split_pct) + ' % yo / ' + x.split_pct + ' % pareja');
  }

  // Aviso al abrir un ingreso (versión 191): si esa persona ha metido más de lo que le toca poner ese mes,
  // cuánto tiene que pasar del Santander a su ING. Se calcula igual que la barra "Cuenta común" y descuenta las
  // salidas ya apuntadas. Sale solo en su ingreso más grande del mes, y no en meses ya cerrados.
  function incomeExcessHtml(x) {
    var month = movementMonth(x), uid = x.member_id;
    if (!memberRow(uid) || closingOf(month)) return '';
    var need = transferTotalFor(uid, month);
    if (need <= 0) return '';
    var have = 0, out = 0, top = x;
    S.movements.forEach(function (m) {
      if (m.member_id !== uid || movementMonth(m) !== month) return;
      if (m.kind === 'retirada') out += m.amount_cents;
      if (m.kind !== 'ingreso') return;
      have += m.amount_cents;
      if (m.amount_cents > top.amount_cents || (m.amount_cents === top.amount_cents && m.id < top.id)) top = m;
    });
    var extra = have - need, left = extra - out;
    if (top.id !== x.id || (extra <= 0 && !out)) return '';
    var to = esc(accountShort(uid));
    // Texto de letra pequeña, con las frases exactas que pidió Diego.
    var sobran = 'Ha entrado ' + GF.formatCents(have) + ' y le toca poner ' + GF.formatCents(need) + ': ' +
      (extra >= 0 ? 'sobran <b>' + GF.formatCents(extra) + '</b>.' : 'faltan <b>' + GF.formatCents(-extra) + '</b>.');
    var lines;
    if (!out) {
      lines = '<div>' + sobran + '</div><div>Transferir <b>' + GF.formatCents(left) + '</b> a ' + to + '.</div>' +
        '<div>Cuando lo transfieras, apúntalo con "− Salida".</div>';
    } else if (left < 0) {
      lines = '<div>' + sobran + ' Transferido: <b>' + GF.formatCents(out) + '</b></div>' +
        '<div>Falta en la cuenta común: <b>' + GF.formatCents(-left) + '</b>.</div><div>Se envió de más.</div>';
    } else if (left > 0) {
      lines = '<div>' + sobran + ' Ya transferido: <b>' + GF.formatCents(out) + '</b></div>' +
        '<div>Resta enviar: <b>' + GF.formatCents(left) + '</b></div>';
    } else {
      lines = '<div>' + sobran + ' Transferido: <b>' + GF.formatCents(out) + '</b></div>';
    }
    return '<div class="inc-note' + (left === 0 && out ? ' ok' : '') + '">' + lines + '</div>';
  }

  // Fila de un movimiento de la cuenta común (ingreso o gasto extra), con editar y borrar.
  function movementRowHtml(x) {
    var out = x.kind === 'salida', ret = x.kind === 'retirada';
    var open = !!S.movOpen[x.id];
    var det = '';
    if (open) {
      det = out
        ? '<div class="gx-line">' + (forWhoText(x) ? 'Para <b>' + esc(forWhoText(x)) + '</b> · ' : '') +
            (movOnCard(x) ? cardTagHtml(x.payment_method, x.movement_date) : accountTagHtml(x.member_id)) +
            (isPrivateMovement(x) ? ' ' + PERSONAL_TAG : '') + (x.category ? ' · ' + esc(x.category) : '') + '</div>'
        : '<div class="gx-line">' + (ret ? 'De la cuenta común a <b>' : 'Ingreso de <b>') + esc(memberName(x.member_id)) + '</b>' +
          (movementMonth(x) !== x.movement_date.slice(0, 7) ? ' · cuenta para ' + esc(monthLabel(movementMonth(x))) : '') + '</div>' + (ret ? '' : incomeExcessHtml(x));
      det += '<div class="gx-acts">' +
        (x.receipt_path
          ? '<button type="button" class="gx-pill" data-action="view-receipt" data-path="' + esc(x.receipt_path) + '">' + ICON_TICKET + 'Ver ticket</button>'
          : out && 'receipt_path' in x ? '<button type="button" class="gx-pill" data-action="add-mov-receipt-cam" data-id="' + esc(x.id) + '">' + ICON_CAM + 'Foto</button>' +
            '<button type="button" class="gx-pill" data-action="add-mov-receipt" data-id="' + esc(x.id) + '">' + ICON_TICKET + 'Subir ticket</button>' : '') +
        '<button type="button" class="gx-pill danger" data-action="delete-movement" data-id="' + esc(x.id) + '">' + TRASH_SVG + 'Borrar</button></div>';
    }
    var h = gxRowHtml({
      cls: out ? (x.validated ? 'validated' : '') : 'income',
      check: out ? validatedBoxHtml(x) : '',
      toggle: 'toggle-mov-open', id: x.id, open: open,
      title: esc(x.description || (out ? 'Gasto' : ret ? 'Salida' : 'Ingreso')),
      tag: out ? shortSplit(x) : ret ? 'a ' + memberName(x.member_id) : '',
      date: fmtDate(x.movement_date),
      amount: (out || ret ? '−' : '+') + GF.formatCents(x.amount_cents),
      edit: '<button type="button" class="gx-pen' + (S.movementEditId === x.id ? ' on' : '') + '" data-action="edit-movement" data-id="' + esc(x.id) +
        '" aria-label="Editar" title="Editar">' + (S.movementEditId === x.id ? ICON_CLOSE : ICON_PENCIL) + '</button>',
      detail: det
    });
    if (S.movementEditId === x.id) h += movementFormHtml(x.kind, x);
    return h;
  }

  // Casilla "validado" de un gasto extra (account_movements.validated, SQL 36). El texto oculto sirve para el Excel.
  function validatedBoxHtml(x) {
    return '<label class="val-chk" title="Validado"><input type="checkbox" data-validate="' + esc(x.id) + '"' +
      (x.validated ? ' checked' : '') + ' aria-label="Validado"><span class="val-txt">' + (x.validated ? 'Sí' : 'No') + '</span></label>';
  }

  // Marca o desmarca un gasto extra como validado y lo guarda.
  function saveValidated(id, on) {
    var mv = S.movements.filter(function (m) { return m.id === id; })[0];
    if (!mv) return;
    var prev = !!mv.validated;
    mv.validated = on;
    refreshValidated();
    sb.from('account_movements').update({ validated: on }).eq('id', id).then(function (r) {
      if (r.error) {
        mv.validated = prev;
        refreshValidated();
        toast('No se pudo guardar el validado: ' + errMsg(r.error) + ' (¿falta ejecutar supabase/36_gasto_validado.sql?)', true);
      }
    });
  }

  function refreshValidated() {
    if (S.tab === 'gastos') renderCuenta();
    if ($('sheet') && !$('sheet').classList.contains('hidden')) openSheet(true);
    if ($('charts') && !$('charts').classList.contains('hidden')) openCharts();
  }

  // Desglose de la barra de una persona: su parte de cada gasto fijo, el ajuste del cierre y sus ingresos.
  function xferWhoHtml(uid, month) {
    var rows = [], need = 0;
    houseEntries(month).forEach(function (en) {
      if (notTransferred(en.item, month)) return;
      var pct = pickFor(en.item.id, month, uid);
      if (pct === null) pct = defaultPctFor(en.item, uid);
      var part = Math.round(en.amount * pct / 100);
      if (!part) return;
      need += part;
      var personal = soleOwnerOf(en.item) === uid;
      rows.push('<tr' + (personal ? ' class="xw-pers"' : '') + '><td>' + esc(en.item.hidden && uid !== meId() ? 'Gasto personal oculto' : en.item.name) +
        (personal ? ' <span class="bal-s">personal</span>' : '') + '</td><td class="num">' + pct + ' %</td><td class="num">' + GF.formatCents(part) + '</td></tr>');
    });
    var pend = pendingPrevFor(uid, month);
    if (pend) {
      need += pend;
      rows.push('<tr><td>Pendiente de ' + esc(monthLabel(shiftMonth(month, -1))) + '</td><td></td><td class="num">' + GF.formatCents(pend) + '</td></tr>');
    }
    latePaidRows(uid, month).forEach(function (x) {
      need += x.part;
      rows.push('<tr><td>' + esc(x.name) + ' <span class="bal-s">de ' + esc(monthLabel(x.due)) + '</span></td><td class="num">' + x.pct + ' %</td><td class="num">' + GF.formatCents(x.part) + '</td></tr>');
    });
    var adj = closingAdjustFor(uid, month);
    if (adj) {
      need += adj;
      rows.push('<tr><td>Ajuste del cierre de ' + esc(monthLabel(shiftMonth(month, -1))) + '</td><td></td><td class="num">' + GF.formatCents(adj) + '</td></tr>');
    }
    planLinesFor(uid, month).forEach(function (r) {
      need += r.q;
      rows.push('<tr><td>' + esc(r.name) + ' <span class="bal-s">' + esc(r.text) + '</span></td><td></td><td class="num">' + (r.q < 0 ? '−' : '') + GF.formatCents(Math.abs(r.q)) + '</td></tr>');
    });
    var ins = S.movements.filter(function (x) { return x.kind === 'ingreso' && x.member_id === uid && movementMonth(x) === month; });
    var outs = S.movements.filter(function (x) { return x.kind === 'retirada' && x.member_id === uid && movementMonth(x) === month; });
    var have = ins.reduce(function (t, x) { return t + x.amount_cents; }, 0) - outs.reduce(function (t, x) { return t + x.amount_cents; }, 0);
    return '<div class="xw-box"><p class="muted">Lo que le toca poner a ' + esc(memberName(uid)) + ' (su parte de cada gasto fijo):</p>' +
      '<table class="table acc-table"><tbody>' + rows.join('') +
      '<tr class="share-tot"><td>Le toca poner</td><td></td><td class="num">' + GF.formatCents(need) + '</td></tr></tbody></table>' +
      '<p class="muted">Lo que ha ingresado en la cuenta común:</p><table class="table acc-table"><tbody>' +
      (ins.length ? ins.map(function (x) {
        return '<tr><td>' + esc(fmtDate(x.movement_date)) + ' · ' + esc(x.description || 'Ingreso') + '</td><td class="num">' + GF.formatCents(x.amount_cents) + '</td></tr>';
      }).join('') : '<tr><td>No hay ingresos apuntados a su nombre este mes.</td><td></td></tr>') +
      outs.map(function (x) {
        return '<tr><td>' + esc(fmtDate(x.movement_date)) + ' · ' + esc(x.description || 'Salida') + ' <span class="bal-s">salida</span></td><td class="num">−' + GF.formatCents(x.amount_cents) + '</td></tr>';
      }).join('') +
      '<tr class="share-tot"><td>' + (outs.length ? 'Ha ingresado, menos sus salidas' : 'Ha ingresado') + '</td><td class="num">' + GF.formatCents(have) + '</td></tr></tbody></table></div>';
  }

  // Lo que le falta a cada uno por ingresar en la cuenta común: lo que le toca menos lo ingresado (mismo cálculo que la barra "faltan").
  // Sin línea si nadie tiene nada que poner.
  function faltaDeCadaUnoHtml(month) {
    var parts = [];
    S.members.forEach(function (m) {
      var have = 0;
      S.movements.forEach(function (x) {
        if (movementMonth(x) !== month || x.member_id !== m.user_id) return;
        if (x.kind === 'ingreso') have += x.amount_cents;
        else if (x.kind === 'retirada') have -= x.amount_cents;
      });
      var miss = Math.max(0, transferTotalFor(m.user_id, month) - have);
      if (miss > 0) parts.push('Falta ' + GF.formatCents(miss) + ' de ' + esc(m.display_name));
    });
    return parts.length ? '<p class="muted bal-falta">' + parts.join(' · ') + '</p>' : '';
  }

  // Balance histórico: botón con el mismo formato que "Gasto de cada uno" y "Cuenta común". Abre una ventana con el histórico.
  var HIST_FIRST_YEAR = 2019, HIST_LAST_YEAR = 2027;
  function histCardHtml(month) {
    return '<div class="card bal-card bal-hist-card"><div class="bal-head" data-action="hist-open" role="button" tabindex="0" aria-haspopup="dialog">' +
      '<h2>Balance histórico</h2><span class="bal-month">' + esc(monthLabel(month)) + '</span>' +
      '<span class="bal-caret">▸</span></div></div>';
  }
  // Meses del histórico de nómina a nómina. El corte de cada mes es la primera nómina que entra
  // (Euro Games o Corral). Solo afecta al histórico: el Balance de la pantalla principal no cambia.
  var HIST_SALARY_RE = /euro\s*games|corral|n[oó]mina\s+diego/i;
  function histCycleStarts() {
    var ds = S.movements.filter(function (x) { return x.kind === 'ingreso' && HIST_SALARY_RE.test(x.description || ''); })
      .map(function (x) { return x.movement_date; }).sort();
    var starts = [];
    // Solo cuenta la primera nómina de cada periodo: si otra cae a menos de 20 días, es la misma.
    ds.forEach(function (d) {
      if (!starts.length || (Date.parse(d) - Date.parse(starts[starts.length - 1])) / 86400000 >= 20) starts.push(d);
    });
    return starts;
  }
  // Mes del histórico para una fecha: el periodo que empieza en la última nómina (o antes). Con 15 o más,
  // la nómina es del mes anterior al que cuenta (ej.: 30/12 cuenta en enero). Un mes elegido a mano (budget_month) manda.
  function histMonthOfDate(date, budgetMonth, starts) {
    if (budgetMonth) return budgetMonth;
    var s = null;
    for (var i = 0; i < starts.length; i++) { if (starts[i] <= date) s = starts[i]; else break; }
    if (!s) return date.slice(0, 7); // antes de la primera nómina: mes natural
    var y = parseInt(s.slice(0, 4), 10), m = parseInt(s.slice(5, 7), 10);
    if (parseInt(s.slice(8, 10), 10) >= 15) { m++; if (m > 12) { m = 1; y++; } }
    return y + '-' + (m < 10 ? '0' : '') + m;
  }
  // Totales de la cuenta común de un mes (misma lógica que la tarjeta "Cuenta común", sin tocarla).
  function commonMonthTotals(ym) {
    var t = { ingreso: 0, gastos: 0, any: false };
    var starts = histCycleStarts();
    S.movements.forEach(function (x) {
      if (histMonthOfDate(x.movement_date, x.budget_month, starts) !== ym) return;
      if (x.kind === 'ingreso') { t.ingreso += x.amount_cents; t.any = true; return; }
      if (x.kind === 'salida') {
        if (paidByPerson(x) || movOnCard(x)) return; // tarjeta personal o de crédito: no sale de la cuenta común
        t.gastos += x.amount_cents; t.any = true; return;
      }
      if (x.kind === 'retirada') { t.gastos += x.amount_cents; t.any = true; }
    });
    S.housePayments.forEach(function (hp) {
      if (histMonthOfDate(hp.paid_on, hp.budget_month, starts) === ym && !hp.paid_by && !houseOnCard(hp)) { t.gastos += hp.amount_cents; t.any = true; }
    });
    t.saldo = t.ingreso - t.gastos;
    return t;
  }
  // Totales de un año: meses con datos y suma de ingresos y gastos.
  function histYearTotals(y) {
    var out = { ingresos: 0, gastos: 0, meses: [] };
    for (var m = 1; m <= 12; m++) {
      var ym = y + '-' + (m < 10 ? '0' : '') + m;
      var t = commonMonthTotals(ym);
      if (!t.any) continue;
      out.meses.push({ ym: ym, t: t });
      out.ingresos += t.ingreso; out.gastos += t.gastos;
    }
    return out;
  }
  function histModalHtml() {
    var years0 = [];
    for (var yy0 = HIST_FIRST_YEAR; yy0 <= HIST_LAST_YEAR; yy0++) {
      if (histYearTotals(String(yy0)).meses.length) years0.push(String(yy0));
    }
    // Año elegido: el que se pulsó si tiene datos; si no, el último año con datos.
    var y = years0.indexOf(S.histYear) >= 0 ? S.histYear : (years0[years0.length - 1] || viewMonth().slice(0, 4));
    var yt = histYearTotals(y);
    var tIn = yt.ingresos, tGa = yt.gastos, bal = tIn - tGa;
    // Solo años con datos en la cuenta común (de 2019 a 2027); los que no tienen movimientos no salen.
    var years = [];
    for (var yy = HIST_FIRST_YEAR; yy <= HIST_LAST_YEAR; yy++) {
      if (histYearTotals(String(yy)).meses.length) years.push(String(yy));
    }
    var html = '<div class="hist-box" role="dialog" aria-label="Balance histórico">' +
      '<div class="hist-top"><b>Balance histórico</b><button type="button" class="btn mini" data-action="hist-close">✕ Cerrar</button></div>' +
      '<div class="hist-years">' + years.map(function (k) {
        return '<button type="button" class="' + (k === y ? 'active' : '') + '" data-action="hist-year" data-y="' + k + '">' + k + '</button>';
      }).join('') + '</div>' +
      '<h3>' + esc(y) + ', mes a mes</h3>';
    if (!yt.meses.length) html += '<p class="muted">No hay movimientos en ' + esc(y) + '.</p>';
    else html += '<ul class="hist-list">' + yt.meses.map(function (r) {
      return '<li><span>' + esc(monthLabel(r.ym)) + '<small class="muted">ingresos ' + GF.formatCents(r.t.ingreso) + ' € · gastos ' + GF.formatCents(r.t.gastos) + ' €</small></span>' +
        '<b class="' + (r.t.saldo >= 0 ? 'hist-pos' : 'hist-neg') + '">' + GF.formatCents(r.t.saldo) + ' €</b></li>';
    }).join('') + '</ul>';
    html += '<div class="hist-tiles">' +
      '<div class="hist-tile"><span>Ingresos ' + esc(y) + '</span><b class="hist-pos">' + GF.formatCents(tIn) + ' €</b></div>' +
      '<div class="hist-tile"><span>Gastos ' + esc(y) + '</span><b class="hist-neg">' + GF.formatCents(tGa) + ' €</b></div>' +
      '<div class="hist-tile"><span>Balance ' + esc(y) + '</span><b class="' + (bal >= 0 ? 'hist-pos' : 'hist-neg') + '">' + GF.formatCents(bal) + ' €</b></div>' +
      '<div class="hist-tile"><span>Meses con datos</span><b>' + yt.meses.length + '</b></div></div>';
    // Tabla de todos los años y fila del histórico completo.
    var tIH = 0, tGH = 0;
    var tbl = '<table class="hist-table"><thead><tr><th>Año</th><th>Entrada</th><th>Salida</th><th>Balance</th></tr></thead><tbody>';
    years.forEach(function (k) {
      var r = histYearTotals(k);
      if (!r.meses.length) return; // solo años con datos
      tIH += r.ingresos; tGH += r.gastos;
      tbl += '<tr><td>' + esc(k) + '</td><td class="hist-pos">' + GF.formatCents(r.ingresos) + ' €</td><td class="hist-neg">' + GF.formatCents(r.gastos) + ' €</td>' +
        '<td class="' + (r.ingresos - r.gastos >= 0 ? 'hist-pos' : 'hist-neg') + '">' + GF.formatCents(r.ingresos - r.gastos) + ' €</td></tr>';
    });
    tbl += '<tr class="tot"><td>Histórico</td><td class="hist-pos">' + GF.formatCents(tIH) + ' €</td><td class="hist-neg">' + GF.formatCents(tGH) + ' €</td>' +
      '<td class="' + (tIH - tGH >= 0 ? 'hist-pos' : 'hist-neg') + '">' + GF.formatCents(tIH - tGH) + ' €</td></tr></tbody></table>';
    var first = '';
    S.movements.forEach(function (x) { if (x.movement_date && (!first || x.movement_date < first)) first = x.movement_date; });
    var firstEs = first ? first.slice(8, 10) + '/' + first.slice(5, 7) + '/' + first.slice(0, 4) : '';
    html += '<h3>Todos los años</h3>' + tbl;
    html += '<p class="muted">' + (firstEs ? 'Histórico desde ' + esc(firstEs) + ' hasta hoy. ' : '') +
      'Los gastos incluyen los pagos de casa desde la cuenta común y las salidas. Lo pagado con tarjetas personales o de crédito no cuenta.</p>' +
      histImportHtml();
    return html + '</div>';
  }
  // ---------- Importar extracto Santander (solo vista previa: no escribe en movimientos) ----------
  // Entrada: el Excel de la especificación (una hoja por mes, columnas fecha, tipo, importe_eur, descripcion,
  // saldo_tras_movimiento_eur, saldo_calculado, comprobacion) o un texto fecha;descripción;importe;saldo.
  // Solo se preparan para importar las filas con comprobacion OK y fecha anterior al corte.
  var HIST_IMPORT_CUTOFF = '2026-11-26';
  var HIST_OUT_OF_CUT = 'Fuera del corte (después del 26/11, no está en la base)';
  function histParseEuro(v) {
    var t = String(v == null ? '' : v).replace(/[\s€]/g, '').replace(/\u2212/g, '-');
    if (!t) return null;
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    var n = Number(t);
    return isNaN(n) ? null : Math.round(n * 100);
  }
  function histParseDate(v) {
    var t = String(v || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
    return m ? m[3] + '-' + m[2] + '-' + m[1] : null;
  }
  // Fecha de Excel: número de serie (días desde 1899-12-30) o texto.
  function histCellDate(v) {
    if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
    return histParseDate(v);
  }
  // Texto: fecha;descripción;importe;saldo. La comprobación se calcula igual que en el Excel.
  function histParseText(text) {
    var out = [], prev = null;
    String(text || '').split(/\r?\n/).forEach(function (line) {
      if (!line.trim() || line.indexOf(';') < 0) return;
      var parts = line.split(';');
      var date = histParseDate(parts[0]);
      if (!date) return; // cabecera u otra línea sin fecha
      var cents = histParseEuro(parts[2]);
      var saldo = parts.length > 3 ? histParseEuro(parts[3]) : null;
      var check = 'OK';
      if (cents === null) check = 'ILEGIBLE';
      else if (!prev) check = 'PRIMERA';
      else if (prev.saldo === null || saldo === null) check = 'SIN SALDO';
      else if (Math.abs(prev.saldo + cents - saldo) > 1) check = 'REVISAR';
      var row = { date: date, desc: String(parts[1] || '').trim(), cents: cents, saldo: saldo, check: check, sheet: '' };
      out.push(row);
      prev = row;
    });
    return out;
  }
  // Filas de una hoja del Excel: busca la cabecera «fecha» y toma las columnas por nombre.
  function histRowsFromSheet(X, ws, name) {
    var aoa = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    var hi = -1;
    for (var i = 0; i < aoa.length; i++) {
      if (String(aoa[i][0]).trim().toLowerCase() === 'fecha') { hi = i; break; }
    }
    if (hi < 0) return [];
    var head = aoa[hi].map(function (h) { return String(h).trim().toLowerCase(); });
    function col(n) { return head.indexOf(n); }
    var cF = col('fecha'), cT = col('tipo'), cI = col('importe_eur'), cD = col('descripcion'), cS = col('saldo_tras_movimiento_eur');
    var rows = [];
    aoa.slice(hi + 1).forEach(function (r) {
      if (!r.some(function (c) { return String(c).trim() !== ''; })) return;
      var date = histCellDate(r[cF]);
      var cents = histParseEuro(r[cI]);
      var saldo = cS >= 0 ? histParseEuro(r[cS]) : null;
      var check = 'PENDIENTE'; // se calcula abajo, sin leer la columna comprobacion
      rows.push({ date: date || '', tipo: String(cT >= 0 ? r[cT] : '').trim().toLowerCase(), desc: String(cD >= 0 ? r[cD] : '').trim(), cents: cents, saldo: saldo, check: check, sheet: name });
    });
    // Comprobación propia: saldo anterior + importe = saldo de la fila. La primera fila se valida con la segunda.
    // No se usa la columna comprobacion del Excel, porque las fórmulas pueden venir sin valor guardado.
    rows.forEach(function (x, i) {
      var tipoOk = (x.tipo === 'ingreso' && x.cents > 0) || (x.tipo === 'salida' && x.cents < 0);
      if (!x.date) x.check = 'ILEGIBLE';
      else if (x.cents === null || x.saldo === null) x.check = 'SIN SALDO';
      else if (!tipoOk) x.check = 'REVISAR';
      else if (i === 0) {
        var nx = rows[1];
        x.check = (nx && nx.cents !== null && nx.saldo !== null && Math.abs(nx.saldo - (x.saldo + nx.cents)) <= 1) ? 'OK' : 'REVISAR';
      } else {
        var pv = rows[i - 1];
        x.check = (pv.saldo !== null && Math.abs(pv.saldo + x.cents - x.saldo) <= 1) ? 'OK' : 'REVISAR';
      }
    });
    return rows;
  }
  function histParseWorkbook(X, data) {
    var wb = X.read(data, { type: 'array' });
    var rows = [];
    wb.SheetNames.forEach(function (n) {
      if (/^resumen$/i.test(n)) return;
      rows = rows.concat(histRowsFromSheet(X, wb.Sheets[n], n));
    });
    return rows;
  }
  // Estado de cada fila. Nada de esto escribe en la base: solo sirve para la vista previa.
  function histStatus(r) {
    if (r.check !== 'OK') return 'No se importa (' + r.check + ')';
    var from = S.histFrom || '2026-01-01';
    var to = S.histTo || HIST_IMPORT_CUTOFF;
    if (to > HIST_IMPORT_CUTOFF) to = HIST_IMPORT_CUTOFF; // nunca diciembre 2026 ni después
    // Primero: si ya está en la base, cuenta como «ya existe», esté o no dentro del periodo.
    if (r.exists) return 'Ya existe (duplicado)';
    if (r.date > HIST_IMPORT_CUTOFF) return HIST_OUT_OF_CUT;
    if (r.date < from || r.date > to) return 'Fuera del periodo elegido';
    return 'Importable';
  }
  // Vuelve a calcular el estado de todas las filas (al cambiar el periodo).
  function histRestatus() {
    if (!S.histDraft) return;
    S.histDraft.forEach(function (r) { r.status = histStatus(r); });
  }
  // Ordena por fecha, quita repetidos (fecha + importe + saldo + descripción) y marca los que ya existen.
  function histFinalize(rows) {
    var seen = {}, out = [], dup = 0;
    rows.forEach(function (r) {
      var key = [r.date, r.cents, r.saldo, r.desc].join('|');
      if (seen[key]) { dup++; return; }
      seen[key] = true;
      out.push(r);
    });
    out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    // Duplicados: la base tiene N movimientos con la misma fecha, importe y tipo. Las N primeras filas del archivo
    // con esa clave se marcan como «ya existen»; las demás se pueden importar. Así no se duplica nada, venga del
    // Excel o de un PDF, y si hay dos pagos iguales el mismo día no se pierde ninguno.
    // La base no guarda el saldo, así que la clave es fecha + importe + tipo.
    var dbCount = {};
    S.movements.forEach(function (x) {
      var k = x.movement_date + '|' + Math.abs(x.amount_cents) + '|' + (x.kind === 'ingreso' ? 'ingreso' : 'salida');
      dbCount[k] = (dbCount[k] || 0) + 1;
    });
    var seenKey = {};
    out.forEach(function (r) {
      if (r.cents === null) { r.exists = false; }
      else {
        var k = r.date + '|' + Math.abs(r.cents) + '|' + (r.cents > 0 ? 'ingreso' : 'salida');
        seenKey[k] = (seenKey[k] || 0) + 1;
        r.exists = seenKey[k] <= (dbCount[k] || 0);
      }
      r.status = histStatus(r);
    });
    out.dupRemoved = dup;
    return out;
  }
  // Resumen por mes (una hoja por mes).
  function histDraftByMonth(rows) {
    var by = {};
    rows.forEach(function (r) {
      var ym = r.date.slice(0, 7);
      var g = by[ym] || (by[ym] = { ym: ym, n: 0, importable: 0, exists: 0, revisar: 0, base: 0, total: 0, rows: [] });
      g.n++;
      if (r.status === 'Importable') { g.importable++; g.total += r.cents; }
      else if (r.status === 'Ya existe (duplicado)') g.exists++;
      else if (r.status.indexOf('No se importa') === 0) g.revisar++;
      else g.base++;
      g.rows.push(r);
    });
    return Object.keys(by).sort().map(function (k) { return by[k]; });
  }
  function histImportBodyHtml() {
    var html = '<div class="hist-import-body">' +
      '<p class="muted">Sube el Excel de la captura (una hoja por mes) o un texto con <b>fecha;descripción;importe;saldo</b>. ' +
      'Solo se importan filas con comprobación OK hasta el 26/11/2026 (ni diciembre ni enero).</p>' +
      '<div class="hist-period"><label>Desde <input type="date" id="hist-from" value="' + esc(S.histFrom || '2026-01-01') + '"></label>' +
      '<label>Hasta <input type="date" id="hist-to" value="' + esc(S.histTo || HIST_IMPORT_CUTOFF) + '" max="' + HIST_IMPORT_CUTOFF + '"></label></div>' +
      '<input type="file" id="hist-file" accept=".xlsx,.csv,.txt,text/csv,text/plain">' +
      (S.histPendingFile ? '<div class="hist-upload-row"><span class="muted">Archivo: ' + esc(S.histPendingFile.name) + '</span>' +
        '<button type="button" class="btn primary" data-action="hist-upload"' + (S.histReading ? ' disabled' : '') + '>' +
        (S.histReading ? 'Leyendo…' : 'Subir') + '</button></div>' : '') +
      (S.histError ? '<p class="warn-txt">' + esc(S.histError) + '</p>' : '');
    var rows = S.histDraft;
    if (!rows) return html + '</div>';
    var months = histDraftByMonth(rows);
    var nOk = rows.filter(function (r) { return r.status === 'Importable'; });
    var nEx = rows.filter(function (r) { return r.status === 'Ya existe (duplicado)'; }).length;
    var nRev = rows.filter(function (r) { return r.status.indexOf('No se importa') === 0; }).length;
    var nBase = rows.filter(function (r) { return r.status === HIST_OUT_OF_CUT; }).length;
    var tot = nOk.reduce(function (t, r) { return t + r.cents; }, 0);
    html += '<p class="muted">' + esc(S.histDraftName || 'Archivo') + ': ' + rows.length + ' filas' +
      (rows.dupRemoved ? ' (' + rows.dupRemoved + ' repetidas quitadas)' : '') + '</p>' +
      '<p><b>Importables: ' + nOk.length + '</b> (' + GF.formatCents(tot) + ' €) · ya existen ' + nEx + ' · a revisar ' + nRev + ' · fuera del corte ' + nBase + '</p>';
    html += '<ul class="hist-list">' + months.map(function (g) {
      return '<li><span>' + esc(monthLabel(g.ym)) + '<small class="muted">' + g.n + ' filas · importables ' + g.importable +
        ' · ya existen ' + g.exists + ' · a revisar ' + g.revisar + (g.base ? ' · fuera del corte ' + g.base : '') + '</small></span>' +
        '<b>' + GF.formatCents(g.total) + ' €</b></li>';
    }).join('') + '</ul>';
    var hasLote = histLotes().length > 0;
    html += '<div class="hist-actions"><button type="button" class="btn primary" data-action="hist-xlsx">Descargar Excel de vista previa</button>' +
      '<button type="button" class="btn" data-action="hist-clear">Quitar archivo</button></div>' +
      '<div class="hist-actions"><button type="button" class="btn primary" data-action="hist-import"' + (nOk.length ? '' : ' disabled') + '>Importar ' + nOk.length + ' movimientos a la cuenta común</button>' +
      (hasLote ? '<button type="button" class="btn" data-action="hist-revert">Revertir última importación</button>' : '') + '</div>' +
      '<p class="muted">Importa solo lo que sale «Importable» (comprobación OK, hasta el 26/11/2026). Si diciembre o enero cambian, se revierte solo.</p></div>';
    return html;
  }
  // Lee el archivo elegido y muestra la vista previa. No escribe en la base.
  function histUploadPending() {
    var f = S.histPendingFile;
    if (!f) { toast('Primero elige un archivo', true); return; }
    S.histReading = true;
    S.histError = '';
    renderHistModal();
    var fail = function (e) {
      S.histReading = false;
      S.histError = (e && e.message) || 'No se pudo leer el archivo';
      renderHistModal();
      toast(S.histError, true);
    };
    var fr = new FileReader();
    fr.onerror = function () { fail(new Error('No se pudo leer el archivo')); };
    fr.onload = function () {
      var finish = function (rows) {
        S.histReading = false;
        S.histPendingFile = null;
        S.histDraft = histFinalize(rows);
        S.histDraftName = f.name;
        renderHistModal();
        toast(rows.length ? rows.length + ' filas leídas de ' + f.name : 'No encuentro movimientos en el archivo (revisa el formato)', !rows.length);
      };
      if (/\.xlsx$/i.test(f.name)) {
        loadXlsx().then(function (X) { finish(histParseWorkbook(X, new Uint8Array(fr.result))); }).catch(fail);
      } else {
        try { finish(histParseText(fr.result)); } catch (e) { fail(e); }
      }
    };
    if (/\.xlsx$/i.test(f.name)) fr.readAsArrayBuffer(f); else fr.readAsText(f);
  }
  // Bloque desplegable, igual que los demás de Balance: cerrado por defecto.
  function histImportHtml() {
    var open = !!S.histImportOpen;
    var head = '<button type="button" class="hist-imp-head" data-action="hist-import-toggle" aria-expanded="' + open + '">' +
      'Importar extracto Santander <span>' + (open ? '▾' : '▸') + '</span></button>';
    return '<div class="hist-import">' + head + (open ? histImportBodyHtml() : '') + '</div>';
  }
  // Excel de vista previa: hoja Resumen y una hoja por mes. No toca la base de datos.
  function histDownloadXlsx() {
    var rows = S.histDraft;
    if (!rows || !rows.length) return;
    loadXlsx().then(function (X) {
      var wb = X.utils.book_new();
      var months = histDraftByMonth(rows);
      var res = [['Mes', 'Filas', 'Importables', 'Ya existen', 'A revisar', 'Ya en base', 'Total importable (€)']];
      months.forEach(function (g) { res.push([g.ym, g.n, g.importable, g.exists, g.revisar, g.base, g.total / 100]); });
      X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(res), 'Resumen');
      months.forEach(function (g) {
        var data = [['fecha', 'tipo', 'importe_eur', 'descripcion', 'saldo_tras_movimiento_eur', 'comprobacion', 'estado']];
        g.rows.forEach(function (r) {
          data.push([r.date, r.cents === null ? '' : (r.cents < 0 ? 'salida' : 'ingreso'), r.cents === null ? '' : r.cents / 100,
            r.desc, r.saldo === null ? '' : r.saldo / 100, r.check, r.status]);
        });
        X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(data), g.ym);
      });
      X.writeFile(wb, 'vista-previa-importacion-santander.xlsx');
    }).catch(function (e) { toast(e.message || 'No se pudo crear el Excel', true); });
  }

  // ---------- Escritura del lote de importación (revertible) ----------
  var HIST_LOTE_KEY = 'gf_hist_lote';
  // Lista de lotes importados (el último es el que se revierte). Antes era un solo lote: se convierte al leerlo.
  function histLotes() {
    var v = null;
    try { v = JSON.parse(localStorage.getItem(HIST_LOTE_KEY) || 'null'); } catch (e) { v = null; }
    if (!v) return [];
    return Array.isArray(v) ? v : [v];
  }
  function histSaveLotes(list) {
    if (list.length) localStorage.setItem(HIST_LOTE_KEY, JSON.stringify(list));
    else localStorage.removeItem(HIST_LOTE_KEY);
  }
  // Fotografía de diciembre 2026 y enero 2027: movimientos por tipo y saldos iniciales guardados.
  function histSnapshot() {
    var snap = {};
    ['2026-12', '2027-01'].forEach(function (ym) {
      var o = { ingreso: { n: 0, c: 0 }, salida: { n: 0, c: 0 }, retirada: { n: 0, c: 0 }, opening: openingBalance(ym) };
      S.movements.forEach(function (x) {
        if (!x.movement_date || x.movement_date.slice(0, 7) !== ym) return;
        var k = o[x.kind] ? x.kind : 'salida';
        o[k].n++; o[k].c += x.amount_cents;
      });
      snap[ym] = o;
    });
    return snap;
  }
  function histSnapshotKey(snap) { return JSON.stringify(snap); }
  function histMemberFor(r) {
    if (r.tipo !== 'ingreso') return null;
    var me = meId();
    var partner = (S.members || []).filter(function (m) { return m.user_id !== me; })[0];
    if (/florencia|florys/i.test(r.desc) && partner) return partner.user_id;
    if (/diego/i.test(r.desc)) return me;
    return null; // ingreso sin dueño claro: se deja sin persona
  }
  // Importa solo las filas marcadas Importable (hasta el 26/11/2026) como un lote con la misma marca de creación.
  function histImportNow() {
    var rows = (S.histDraft || []).filter(function (r) { return r.status === 'Importable' && r.date <= HIST_IMPORT_CUTOFF; });
    if (!rows.length) { toast('No hay filas importables', true); return; }
    if (!window.confirm('¿Importar ' + rows.length + ' movimientos a la cuenta común (hasta el 26/11/2026)?')) return;
    var lote = new Date().toISOString();
    var me = meId();
    var before = histSnapshot();
    var payload = rows.map(function (r) {
      return { household_id: S.householdId, kind: r.tipo, amount_cents: Math.abs(r.cents), movement_date: r.date,
        member_id: histMemberFor(r), description: r.desc || 'Movimiento Santander', category: 'Otros',
        split_pct: 50, split_member: null, created_by: me, created_at: lote };
    });
    var chain = Promise.resolve();
    for (var i = 0; i < payload.length; i += 150) {
      (function (chunk) {
        chain = chain.then(function () {
          return sb.from('account_movements').insert(chunk).then(function (r) { if (r.error) throw r.error; });
        });
      })(payload.slice(i, i + 150));
    }
    // La marca del lote se guarda antes de escribir, para poder revertir aunque falle a medias.
    histSaveLotes(histLotes().concat([{ lote: lote, n: payload.length }]));
    toast('Importando ' + payload.length + ' movimientos…');
    chain.then(function () {
      return loadAll();
    }).then(function () {
      var after = histSnapshot();
      if (histSnapshotKey(after) !== histSnapshotKey(before)) {
        toast('Diciembre o enero han cambiado: se revierte el lote', true);
        return histRevertLote(true);
      }
      toast('Importados ' + payload.length + ' movimientos. Diciembre y enero no cambian.');
      S.histDraft = null; S.histDraftName = '';
      renderHistModal();
    }).catch(function (e) {
      toast('Error al importar: ' + (e && e.message ? e.message : e), true);
      // Si algo falló a medias, se revierte lo que se haya escrito.
      histRevertLote(true);
    });
  }
  // Revierte el último lote: borra solo los movimientos con esa marca de creación.
  function histRevertLote(silent) {
    var list = histLotes();
    var info = list[list.length - 1];
    if (!info) { if (!silent) toast('No hay importación que revertir'); return Promise.resolve(); }
    return sb.from('account_movements').delete().eq('household_id', S.householdId).eq('created_at', info.lote)
      .then(function (r) {
        if (r.error) throw r.error;
        histSaveLotes(list.slice(0, -1));
        return loadAll();
      }).then(function () {
        if (!silent) toast('Importación revertida');
        renderHistModal();
      }).catch(function (e) { toast('No se pudo revertir: ' + (e && e.message ? e.message : e), true); });
  }

  // Ventana emergente del Balance histórico (se crea al abrir y se quita al cerrar).
  function renderHistModal() {
    var old = document.getElementById('hist-modal');
    if (old) old.parentNode.removeChild(old);
    if (!S.histOpen) return;
    var d = document.createElement('div');
    d.id = 'hist-modal';
    d.className = 'hist-overlay';
    d.innerHTML = histModalHtml();
    document.body.appendChild(d);
    ['#hist-from', '#hist-to'].forEach(function (sel) {
      var inp = d.querySelector(sel);
      if (!inp) return;
      inp.addEventListener('change', function () {
        var v = inp.value || '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
        if (sel === '#hist-from') S.histFrom = v; else S.histTo = v;
        histRestatus();
        renderHistModal();
      });
    });
    var fi = d.querySelector('#hist-file');
    // Elegir archivo solo lo guarda; el botón «Subir» lo lee y muestra la vista previa.
    if (fi) fi.addEventListener('change', function () {
      var f = fi.files && fi.files[0];
      if (!f) return;
      S.histPendingFile = f;
      renderHistModal();
    });
  }

  // Tarjeta "Cuenta común" (periodo, aportación de cada uno, saldo, + Ingreso e ingresos del mes). Va en Balance.
  function cuentaCardHtml(month) {
    var ingresos = {}, total = { ingreso: 0, salida: 0, retirada: 0 };
    S.members.forEach(function (m) { ingresos[m.user_id] = 0; });
    var houseCommon = 0;
    S.housePayments.forEach(function (hp) {
      if (payMonth(hp) === month && !hp.paid_by && !houseOnCard(hp)) houseCommon += hp.amount_cents;
    });
    total.salida += houseCommon;
    S.movements.forEach(function (x) {
      if (movementMonth(x) !== month) return;
      if (x.kind === 'salida' && (paidByPerson(x) || movOnCard(x))) return; // tarjeta personal o de crédito: no sale de la cuenta común
      total[x.kind] += x.amount_cents;
      if (x.kind === 'ingreso' && ingresos[x.member_id] !== undefined) ingresos[x.member_id] += x.amount_cents;
      // Lo que alguien saca a su cuenta deja de contar como puesto por esa persona.
      if (x.kind === 'retirada' && ingresos[x.member_id] !== undefined) ingresos[x.member_id] -= x.amount_cents;
    });
    var html = '<div class="card bal-card">' + balCardHead('Cuenta común', month, 'common') +
      (S.balInfo.common ? '<div class="bal-info">' +
        '<p><b>Periodo</b>: los días cuyos movimientos cuentan para este mes (de nómina a nómina). Con "Cambiar" lo ajustas.</p>' +
        '<p><b>Barra de cada uno</b>: "2.611,99 € de 2.055,24 €" quiere decir que esa persona ha ingresado 2.611,99 € en la cuenta común y le tocaba poner 2.055,24 €. ' +
        'Lo que le toca sale de <b>Lo que transfiero este mes</b>: está en la pestaña <b>Gastos Fijos</b>, al final (botón plegado). Es la suma de su parte de cada gasto fijo, más el ajuste del cierre del mes anterior si lo hay.</p>' +
        '<p><b>Saldo del mes</b>: ingresos menos salidas (gastos fijos y extra pagados desde la cuenta común, y el dinero que pasáis a vuestra cuenta). Si es positivo, sobra dinero en la cuenta; si es negativo, falta.</p>' +
        '<p><b>Ingresos</b>: cada transferencia o nómina que entra en la cuenta común. Apúntalas con "+ Ingreso" para que cuenten en la barra.</p>' +
        '<p><b>Salidas</b>: dinero que pasa de la cuenta común a la cuenta de uno de los dos, por ejemplo si entró de más. Apúntalas con "− Salida". No son un gasto: bajan el saldo y se restan de lo que ha puesto esa persona.</p></div>' : '');
    if (S.balOpen.common) html += '<div class="bal-period"><span class="bal-period-l">Periodo</span><span class="bal-period-v">' + fmtDate(cycleStart(month)) + ' – ' + fmtDate(cycleEnd(month)) + '</span>' +
      '<button type="button" class="btn mini" data-action="cycle-edit">Cambiar</button></div>' +
      (S.cycleEdit ? cycleFormHtml(month) : '');
    if (S.balOpen.common) S.members.forEach(function (m) {
      // Lo que tiene que aportar cada uno sale de "Lo que transfiero este mes".
      var need = transferTotalFor(m.user_id, month);
      var have = ingresos[m.user_id] || 0;
      var miss = Math.max(0, need - have);
      var pct = need ? Math.max(0, Math.min(100, Math.round(have * 100 / need))) : (have > 0 ? 100 : 0);
      html += '<div class="bal-who"><div class="bal-who-row"><span class="bal-who-n">' + esc(m.display_name) + '</span>' +
        '<span class="bal-who-v"><b>' + GF.formatCents(have) + '</b> <span class="muted">de ' + GF.formatCents(need) + '</span></span>' +
        (miss > 0 ? '<span class="bal-chip warn">faltan ' + GF.formatCents(miss) + '</span>' : '<span class="bal-chip ok">✓ completo</span>') +
        '</div><div class="bal-bar"><div class="' + (miss > 0 ? 'warn' : 'ok') + '" style="width:' + pct + '%"></div></div>' +
        '<button type="button" class="btn mini bal-why" data-action="toggle-xfer-who" data-id="' + esc(m.user_id) + '">' +
        (S.xferWho === m.user_id ? '▾ Ocultar de dónde sale' : '▸ De dónde sale') + '</button>' +
        (S.xferWho === m.user_id ? xferWhoHtml(m.user_id, month) : '') + '</div>';
    });
    var saldo = total.ingreso - total.salida - total.retirada;
    if (!S.balOpen.common) html += '</div>';
    else html += '<div class="bal-saldo' + (saldo < 0 ? ' neg' : '') + '"><div class="bal-saldo-row"><span>Saldo del mes</span><b>' + GF.formatCents(saldo) + '</b></div>' +
      '<div class="bal-saldo-s">Ingresos ' + GF.formatCents(total.ingreso) + ' − gastos ' + GF.formatCents(total.salida) + (total.retirada ? ' − salidas ' + GF.formatCents(total.retirada) : '') + '</div>' +
      (houseCommon ? '<div class="bal-saldo-s">Incluye ' + GF.formatCents(houseCommon) + ' de pagos de casa</div>' : '') + '</div></div>';
    // Botón de Balance histórico: justo debajo de "Cuenta común" y antes de "Ingresos y salidas".
    html += histCardHtml(month);
    // Recuadro aparte para la gestión de ingresos y salidas, para que no se mezcle con lo de arriba.
    var mine = S.movements.filter(function (x) { return (x.kind === 'ingreso' || x.kind === 'retirada') && movementMonth(x) === month; });
    var nIn = mine.filter(function (x) { return x.kind === 'ingreso'; }).length, nOut = mine.length - nIn;
    html += '<section class="card income-box"><h2>Ingresos y salidas · ' + esc(monthLabel(month)) + '</h2>' +
      '<p>Total ingresado: <b>' + GF.formatCents(total.ingreso) + '</b>' + (nIn ? ' (' + nIn + (nIn === 1 ? ' ingreso' : ' ingresos') + ')' : '') +
      (nOut ? '<br>Total de salidas: <b>−' + GF.formatCents(total.retirada) + '</b> (' + nOut + (nOut === 1 ? ' salida' : ' salidas') + ')' : '') + '</p>' +
      '<div class="inout-btns"><button type="button" class="btn primary" data-action="new-movement" data-kind="ingreso">+ Ingreso</button>' +
      '<button type="button" class="btn" data-action="new-movement" data-kind="retirada">− Salida</button></div>';
    if (S.movementKind === 'ingreso' || S.movementKind === 'retirada') html += movementFormHtml(S.movementKind);
    if (!mine.length) html += '<p class="empty">No hay ingresos ni salidas este mes.</p>';
    mine.forEach(function (x) { html += movementRowHtml(x); });
    return html + '</section>';
  }

  // ---------- Importar gastos extra desde el PDF de movimientos del banco (Santander, ING) ----------
  var PDFJS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
  var PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = PDFJS_URL;
      sc.onload = function () {
        if (!window.pdfjsLib) { reject(new Error('No se pudo cargar el lector de PDF')); return; }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
        resolve(window.pdfjsLib);
      };
      sc.onerror = function () { reject(new Error('Sin conexión para leer el PDF')); };
      document.head.appendChild(sc);
    });
  }

  // Texto del PDF en líneas (agrupa los trozos por su altura en la página).
  // Usa la posición tal como se ve en pantalla: algunos bancos (ING) generan la página girada,
  // y sin esto cada columna (fechas, importes, saldos…) salía como una sola línea.
  function pdfLines(file) {
    return loadPdfJs().then(function (pdfjs) {
      return file.arrayBuffer().then(function (buf) { return pdfjs.getDocument({ data: buf }).promise; });
    }).then(function (pdf) {
      var pdfjs = window.pdfjsLib;
      var pages = [];
      for (var n = 1; n <= pdf.numPages; n++) pages.push(n);
      return Promise.all(pages.map(function (n) {
        return pdf.getPage(n).then(function (pg) {
          var vp = pg.getViewport({ scale: 1 });
          return pg.getTextContent().then(function (tc) { return pageRows(pdfjs, vp, tc.items); });
        });
      })).then(function (all) { return [].concat.apply([], all); });
    });
  }

  function pageRows(pdfjs, vp, items) {
    var pts = [], turns = {};
    items.forEach(function (it) {
      if (!it.str || !it.str.trim()) return;
      var t = pdfjs.Util.transform(vp.transform, it.transform);
      // Dirección del texto en pantalla (0, 90, 180 o 270 grados).
      var q = ((Math.round(Math.atan2(t[1], t[0]) / (Math.PI / 2)) % 4) + 4) % 4;
      turns[q] = (turns[q] || 0) + it.str.length;
      pts.push({ x: t[4], y: t[5], s: it.str.trim() });
    });
    // Si casi todo el texto va girado, se endereza para leerlo en filas.
    var q = 0;
    Object.keys(turns).forEach(function (k) { if (turns[k] > (turns[q] || 0)) q = +k; });
    var a = q * Math.PI / 2, c = Math.round(Math.cos(a)), sn = Math.round(Math.sin(a));
    var rows = [];
    pts.forEach(function (p) {
      var x = p.x * c + p.y * sn, y = -p.x * sn + p.y * c;
      var row = null;
      for (var i = 0; i < rows.length; i++) if (Math.abs(rows[i].y - y) < 3) { row = rows[i]; break; }
      if (!row) { row = { y: y, parts: [] }; rows.push(row); }
      row.parts.push({ x: x, s: p.s });
    });
    rows.sort(function (r1, r2) { return r1.y - r2.y; });
    return rows.map(function (r) {
      return r.parts.sort(function (p1, p2) { return p1.x - p2.x; }).map(function (p) { return p.s; }).join(' ');
    });
  }

  // Convierte el texto del extracto en movimientos {date, concept, cents}.
  // No depende de que cada movimiento esté en una sola línea: une todo el texto y lo corta por fechas.
  // Fechas dd/mm/aaaa, dd-mm-aa o dd.mm.aaaa; dos fechas seguidas (operación y valor) cuentan como una.
  // Importes "1.234,56", "-45,30", "45,30-" o "−45,30 €"; con dos importes, el último es el saldo.
  var MESES_ABR = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
  function parseBankLines(lines) {
    // La fecha valor ("F. valor: 05 dic 2026") no abre movimiento: se quita y se usa la fecha de operación.
    var text = lines.join(' | ').replace(/F\.?\s*valor:?\s*\d{1,2}(?:[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\s+[A-Za-zÁÉÍÓÚáéíóú]{3,10}\.?\s+\d{4})/gi, ' ');
    var dateRe = /(?:^|[^\d])(\d{1,2})(?:[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})|\s+([A-Za-zÁÉÍÓÚáéíóú]{3,10})\.?\s+(\d{4}))(?![\d])/g;
    var marks = [], m;
    while ((m = dateRe.exec(text))) {
      var d = parseInt(m[1], 10), mo, y;
      if (m[2]) { mo = parseInt(m[2], 10); y = m[3].length === 2 ? '20' + m[3] : m[3]; }
      else {
        mo = MESES_ABR[m[4].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, 3)];
        y = m[5];
      }
      if (!mo || d < 1 || d > 31 || mo > 12) continue;
      var start = m.index + (/^\d/.test(m[0]) ? 0 : 1);
      marks.push({ start: start, end: dateRe.lastIndex, date: y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2) });
    }
    // Junta fechas pegadas (fecha operación + fecha valor en la misma fila).
    var segs = [];
    marks.forEach(function (mk) {
      var prev = segs[segs.length - 1];
      if (prev && mk.start - prev.lastEnd <= 4) { prev.lastEnd = mk.end; return; }
      segs.push({ start: mk.start, lastEnd: mk.end, date: mk.date });
    });
    // Importes con coma decimal ("1.234,56", Santander) o con punto decimal ("1,234.56", ING): se usa el que más aparezca.
    var commaRe = /(?:^|[^\d.,])([-−]\s?)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(\s?-)?(?![\d])(\s?(?:€|EUR))?/g;
    var dotRe = /(?:^|[^\d.,])([-−]\s?)?(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(\s?-)?(?![\d.])(\s?(?:€|EUR))?/g;
    var nComma = (text.match(commaRe) || []).length, nDot = (text.match(dotRe) || []).length;
    var amtRe = nDot > nComma ? dotRe : commaRe;
    // Extracto ING: las columnas categoría y subcategoría van antes del concepto; se quitan.
    var isIng = /SUBCATEGOR[IÍ]A/i.test(text);
    var ingStart = /\b(Pago en|Transferencia|Bizum|Comisi[oó]n|Recibo|Devoluci[oó]n|Reintegro|Traspaso|Abono|Movimiento|Ingreso|N[oó]mina|Retirada|Cargo|Liquidaci[oó]n|Cuota|Compra en)\b/i;
    var out = [];
    segs.forEach(function (sg, k) {
      var end = k + 1 < segs.length ? segs[k + 1].start : text.length;
      var body = text.slice(sg.lastEnd, end);
      var amts = [], a;
      amtRe.lastIndex = 0;
      while ((a = amtRe.exec(body))) {
        var cents = parseInt(a[2].replace(/[.,]/g, ''), 10) * 100 + parseInt(a[3], 10);
        var neg = !!(a[1] || a[4]);
        amts.push({ cents: neg ? -cents : cents, txt: a[0], idx: a.index, euro: !!a[5] });
      }
      // Si los importes llevan € (formato Santander), solo cuentan esos: así "Comision 0,00" del concepto no confunde.
      var money = amts.some(function (x) { return x.euro; }) ? amts.filter(function (x) { return x.euro; }) : amts;
      if (!money.length) return;
      // Con € el primero es el importe y el segundo el saldo; sin €, con dos importes el último es el saldo.
      var mv = money[0].euro ? money[0] : (money.length >= 2 ? money[money.length - 2] : money[0]);
      var concept = body;
      money.forEach(function (x) { concept = concept.replace(x.txt, ' '); });
      concept = concept.replace(/\|/g, ' ').replace(/\bEUR\b|€/g, '').replace(/\s+/g, ' ').trim();
      var cat = '';
      if (isIng) { var ci = concept.search(ingStart); if (ci > 0) { cat = concept.slice(0, ci); concept = concept.slice(ci).replace(/^Bizum (?=Bizum)/i, ''); } }
      if (/^(saldo|fecha|total)/i.test(concept) && !mv.cents) return;
      out.push({ date: sg.date, concept: concept.slice(0, 120) || 'Movimiento', cents: mv.cents, cat: cat });
    });
    return out;
  }

  function normText(t) {
    return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // ---------- Nombre amigable para los movimientos importados ----------
  // "Pago en ASADOR DE POLLOS ELY ARGANDA ES" -> "Asador de pollos". Primero mira los nombres que tú
  // has corregido (se recuerdan en este móvil), luego la lista de comercios conocidos y, si no, limpia el texto.
  var IMP_NAMES_KEY = 'gf_imp_names';
  var KNOWN_SHOPS = [
    [/MERCADONA/, 'Supermercado Mercadona'], [/\bLIDL\b/, 'Supermercado Lidl'], [/\bALDI\b/, 'Supermercado Aldi'],
    [/AHORRAMAS/, 'Supermercado Ahorramás'], [/CARREFOUR/, 'Supermercado Carrefour'], [/ALCAMPO/, 'Supermercado Alcampo'],
    [/\bDIA\b(?! DEL)|DIA RETAIL/, 'Supermercado Dia'], [/EROSKI/, 'Supermercado Eroski'], [/HIPERCOR|SUPERCOR/, 'Supermercado Hipercor'],
    [/\bCONSUM\b/, 'Supermercado Consum'], [/SIMPLY/, 'Supermercado Simply'], [/COVIRAN/, 'Supermercado Covirán'],
    [/PRIME VIDEO/, 'Amazon Prime Video'], [/AMAZON|AMZN/, 'Amazon'], [/ALIEXPRESS/, 'AliExpress'], [/GOOGLE PLAY/, 'Google Play'],
    [/NETFLIX/, 'Netflix'], [/SPOTIFY/, 'Spotify'], [/DISNEY/, 'Disney+'], [/APPLE\.COM|ITUNES/, 'Apple'],
    [/DECATHLON/, 'Decathlon'], [/MEDIA ?MARKT/, 'MediaMarkt'], [/KIABI/, 'Kiabi'], [/PULL ?(AND|&) ?BEAR/, 'Pull&Bear'],
    [/\bZARA\b/, 'Zara'], [/PRIMARK/, 'Primark'], [/\bIKEA\b/, 'Ikea'], [/LEROY MERLIN/, 'Leroy Merlin'], [/CORTE INGLES/, 'El Corte Inglés'],
    [/MCDONALD/, "McDonald's"], [/BURGER KING/, 'Burger King'], [/TELEPIZZA/, 'Telepizza'], [/DOMINO/, "Domino's Pizza"],
    [/ASADOR DE POLLOS/, 'Asador de pollos'], [/PELUQUERI/, 'Peluquería'], [/FARMACIA/, 'Farmacia'],
    [/REPSOL/, 'Gasolinera Repsol'], [/CEPSA|MOEVE/, 'Gasolinera Cepsa'], [/\bGALP\b/, 'Gasolinera Galp'], [/\bSHELL\b/, 'Gasolinera Shell'],
    [/PLENOIL/, 'Gasolinera Plenoil'], [/BALLENOIL/, 'Gasolinera Ballenoil'], [/\bBP\b/, 'Gasolinera BP']
  ];
  var TOWNS_RE = /\b(ARGANDA|RIVAS|VACIAMADRID|MADRID|ROZAS|VIGO|POZO AMARGO|AEROPORT|LEZENNES|ESPAGNE|ALCALA|GETAFE|LEGANES|MOSTOLES|ALCORCON|FUENLABRADA|TORREJON|COSLADA|SAN FERNANDO|MAJADAHONDA|POZUELO|ALCOBENDAS|NUEVO BAZTAN|CAMPO REAL|MORATA|CHINCHON|VALDEMORO|PINTO|PARLA|TOLEDO|BARCELONA|VALENCIA|SEVILLA|ZARAGOZA)/g;
  var SMALL_WORDS = { de: 1, del: 1, la: 1, las: 1, el: 1, los: 1, y: 1, en: 1, a: 1 };

  function impNames() {
    try { return JSON.parse(localStorage.getItem(IMP_NAMES_KEY) || '{}'); } catch (e) { return {}; }
  }
  function impKey(bank) { return normText(bank).replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function saveImpNames(rows) {
    var names = impNames(), n = 0;
    rows.forEach(function (r) {
      if (!r.edited || !r.bank) return;
      var k = impKey(r.bank);
      if (k && r.concept) { names[k] = r.concept; n++; }
    });
    if (!n) return;
    try { localStorage.setItem(IMP_NAMES_KEY, JSON.stringify(names)); } catch (e) { /* ignorar */ }
  }

  function titleCase(t) {
    return t.toLowerCase().split(' ').map(function (w, i) {
      if (!w || (i > 0 && SMALL_WORDS[w])) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }

  function friendlyName(bank, cat) {
    var raw = String(bank || '').replace(/\s+/g, ' ').trim();
    var own = impNames()[impKey(raw)];
    if (own) return own;
    var up = raw.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    var m = /^BIZUM (ENVIADO A|RECIBIDO DE)\s+(.*)$/i.exec(raw);
    if (m) return 'Bizum ' + (/ENVIADO/i.test(m[1]) ? 'a ' : 'de ') + titleCase(m[2]);
    m = /^TRANSFERENCIA (EMITIDA|RECIBIDA)?\s*(A|DE)?\s+(.*)$/i.exec(raw);
    if (m) return 'Transferencia ' + (m[2] ? m[2].toLowerCase() + ' ' : '') + titleCase(m[3]);
    if (!/^(PAGO EN|COMPRA EN|COMPRA DE)\b/.test(up)) return raw;
    for (var i = 0; i < KNOWN_SHOPS.length; i++) if (KNOWN_SHOPS[i][0].test(up)) return KNOWN_SHOPS[i][1];
    var name = raw.replace(/^(pago en|compra en|compra de)\s+/i, '');
    // "SumUp **Peluqueria", "PPG*365RIDER": el comercio va detrás del asterisco; "WWW.TIENDA* 1234": delante.
    var star = /^([^*]*?)\s*\*+\s*(.*)$/.exec(name);
    if (star) name = /^(SUMUP|PPG|PAYPAL|SQ|ZTL|IZ|TPV)$/i.test(star[1].trim()) || !star[1].trim() ? star[2] : star[1];
    name = name.replace(/^WWW\./i, '').replace(/\.(COM|ES|NET)\b/ig, '')
      .replace(/ (ES|FR|PT|DE|IT|GB|IE|NL|LU|BE|US)$/, '')
      .replace(/\b\d{4,}\b/g, ' ').replace(/\s+/g, ' ').trim();
    // País pegado a la ciudad cuando el nombre del comercio llena su columna ("...SAN SEBASTIANES").
    if (name.length >= 27) name = name.replace(/(ES|FR|PT|DE|IT|GB|IE|NL|LU|BE|US)$/, '');
    // Quita la ciudad: corta en la última población conocida, si queda algo delante.
    var cut = -1, t;
    TOWNS_RE.lastIndex = 0;
    var upName = name.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    while ((t = TOWNS_RE.exec(upName))) if (t.index > 0) cut = t.index;
    if (cut > 0) name = name.slice(0, cut);
    else if (name.length > 25) name = name.slice(0, 25);
    name = name.replace(/\b(S\.?L\.?U?|S\.?A\.?)\.?\s*$/i, '').replace(/^ES\s+/i, '').replace(/[\s(,.-]+$/, '').trim();
    if (!name) return raw;
    name = titleCase(name);
    var c = String(cat || '').toLowerCase();
    if (/supermercado/.test(c) && !/^supermercado/i.test(name)) name = 'Supermercado ' + name;
    else if (/gasolina|combustible/.test(c) && !/^gasolinera/i.test(name)) name = 'Gasolinera ' + name;
    return name;
  }

  // Marca duplicados: mismo día e importe que un gasto ya guardado (o un pago de gasto fijo) = posible duplicado.
  function importStatus(r) {
    var same = S.movements.filter(function (x) { return x.kind === 'salida' && x.movement_date === r.date && x.amount_cents === r.amount; });
    if (same.some(function (x) { var d = normText(x.description); return d === normText(r.concept) || d === normText(r.bank); })) return { dup: 'Ya importado', checked: false };
    if (same.length) return { dup: 'Posible duplicado: ' + same[0].description, checked: false };
    var hp = S.housePayments.filter(function (p) { return p.paid_on === r.date && p.amount_cents === r.amount; })[0];
    if (hp) {
      var it = S.houseItems.filter(function (h) { return h.id === hp.item_id; })[0];
      return { dup: 'Ya pagado como gasto fijo' + (it ? ': ' + it.name : ''), checked: false };
    }
    return { dup: '', checked: true };
  }

  function importHtml(month) {
    var im = S.importBank;
    if (!im) return '';
    if (im.step === 'pick') {
      return '<form id="import-form" class="card form compact">' +
        '<h2>Importar extracto bancario (PDF)</h2>' +
        '<p class="muted">Descarga en la web o app del banco los movimientos en PDF y elígelo aquí. Solo se importan los cargos (gastos), como gastos extra de la cuenta que elijas, con categoría y reparto "A determinar". Antes de guardar verás la lista para revisarla.</p>' +
        '<label>¿De qué cuenta es el extracto?<select name="iacc">' + accountOptions(im.acc || null) + '</select></label>' +
        '<label>Desde<input name="ifrom" type="date" required value="' + esc(im.from || cycleStart(month)) + '"></label>' +
        '<label>Hasta<input name="ito" type="date" required value="' + esc(im.to || cycleEnd(month)) + '"></label>' +
        '<label>PDF del banco<input name="ifile" type="file" accept="application/pdf,.pdf" required></label>' +
        '<div class="item-actions"><button type="submit" class="btn primary">Leer PDF</button>' +
        '<button type="button" class="btn" data-action="import-cancel">Cancelar</button></div></form>';
    }
    if (im.step === 'loading') return '<div class="card"><p>Leyendo el PDF…</p></div>';
    var rows = im.rows || [];
    var sel = rows.filter(function (r) { return r.checked; }).length;
    var html = '<div class="card import-box"><h2>Revisa antes de importar</h2>' +
      '<p>Cuenta: ' + accountTagHtml(im.acc || null) + '</p>' +
      '<p class="muted">Del ' + fmtDate(im.from) + ' al ' + fmtDate(im.to) + ': ' + rows.length + ' cargos encontrados' +
      (im.skipped ? ' (' + im.skipped + ' fuera de fechas o ingresos, no se importan)' : '') +
      '. Los marcados en naranja ya parecen estar en la app y vienen sin marcar. Puedes cambiar el nombre de cada gasto: la próxima vez la app lo recordará.</p>';
    if (!rows.length) {
      var smp = im.sample || [];
      html += '<p class="empty">' + (!smp.length
        ? 'El PDF no tiene texto: parece una imagen escaneada. Descárgalo de nuevo desde la web del banco como "PDF" de movimientos.'
        : 'No he encontrado cargos en esas fechas (movimientos leídos en todo el PDF: ' + (im.found || 0) + '). Si el PDF sí los tiene, abre "Texto leído del PDF", haz una captura (puedes tapar los datos sensibles) y envíamela.') + '</p>';
      if (smp.length) html += '<details class="imp-raw"><summary>Texto leído del PDF</summary><pre>' + esc(smp.join('\n')) + '</pre></details>';
    }
    rows.forEach(function (r, i) {
      html += '<div class="imp-row' + (r.dup ? ' dup' : '') + '"><input type="checkbox" aria-label="Importar" data-imp="' + i + '"' + (r.checked ? ' checked' : '') + '>' +
        '<span class="imp-main"><input class="imp-name" type="text" data-impname="' + i + '" value="' + esc(r.concept) + '" aria-label="Nombre del gasto">' +
        '<span class="imp-s">' + fmtDate(r.date) + (r.dup ? ' · ' + esc(r.dup) : '') + '</span>' +
        (r.bank && r.bank !== r.concept ? '<span class="imp-s imp-bank">' + esc(r.bank) + '</span>' : '') + '</span>' +
        '<span class="imp-a">−' + GF.formatCents(r.amount) + '</span></div>';
    });
    html += '<div class="item-actions">' +
      (rows.length ? '<button type="button" class="btn primary" data-action="import-save"' + (sel ? '' : ' disabled') + '>Importar ' + sel + '</button>' : '') +
      '<button type="button" class="btn" data-action="import-cancel">Cancelar</button></div></div>';
    return html;
  }

  function readImportPdf(form) {
    var file = form.elements.ifile.files && form.elements.ifile.files[0];
    var from = form.elements.ifrom.value, to = form.elements.ito.value;
    var acc = form.elements.iacc ? form.elements.iacc.value || null : null;
    if (!file) { toast('Elige el PDF del banco', true); return; }
    if (!from || !to || from > to) { toast('Revisa las fechas', true); return; }
    S.importBank = { step: 'loading', from: from, to: to, acc: acc };
    renderTab();
    pdfLines(file).then(function (lines) {
      var all = parseBankLines(lines);
      var rows = [], skipped = 0;
      all.forEach(function (m) {
        if (m.cents >= 0 || m.date < from || m.date > to) { skipped++; return; }
        var r = { date: m.date, bank: m.concept.slice(0, 120), concept: friendlyName(m.concept, m.cat), amount: -m.cents };
        var st = importStatus(r);
        r.dup = st.dup; r.checked = st.checked;
        rows.push(r);
      });
      rows.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
      S.importBank = { step: 'review', from: from, to: to, acc: acc, rows: rows, skipped: skipped, found: all.length, sample: lines.slice(0, 40) };
      renderTab();
    }).catch(function (e) {
      S.importBank = { step: 'pick', from: from, to: to, acc: acc };
      renderTab();
      toast('No se pudo leer el PDF: ' + errMsg(e), true);
    });
  }

  // Cuenta del último extracto importado (para no tener que elegirla cada vez).
  function lastImportAcc() {
    var a = null;
    try { a = localStorage.getItem('gf_imp_acc') || null; } catch (e) { a = null; }
    return a && S.members.some(function (m) { return m.user_id === a; }) ? a : null;
  }

  function saveImport() {
    var im = S.importBank;
    var rows = (im && im.rows || []).filter(function (r) { return r.checked; });
    if (!rows.length) return;
    saveImpNames(im.rows);
    try { localStorage.setItem('gf_imp_acc', im.acc || ''); } catch (e) { /* ignorar */ }
    var tbdOk = S.movements.some(function (x) { return 'split_tbd' in x; });
    var payload = rows.map(function (r) {
      var p = {
        household_id: S.householdId, kind: 'salida', amount_cents: r.amount, movement_date: r.date,
        member_id: im.acc || null, description: r.concept, category: 'A determinar',
        split_pct: 50, split_member: null, created_by: meId()
      };
      if (tbdOk) p.split_tbd = true;
      return p;
    });
    toast('Importando ' + rows.length + ' gastos…');
    sb.from('account_movements').insert(payload).then(function (r) {
      if (r.error) throw r.error;
      S.importBank = null;
      toast(rows.length + ' gastos importados en ' + accountShort(im.acc || null) + ' como "A determinar"');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('gastos');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function extraDesc() {
    try { return localStorage.getItem('gf_extra_dir') === 'desc'; } catch (e) { return false; }
  }

  function extraView() {
    try { return localStorage.getItem('gf_extra_view') === 'categoria' ? 'categoria' : 'fecha'; } catch (e) { return 'fecha'; }
  }

  // Para quién es un gasto extra: 'casa', ids de los adultos del hogar y/o ids de hijos
  // (account_movements.for_who, SQL 33). Los nombres salen de Ajustes.
  // Personas: primero yo, luego mi pareja (como en "Personal" de Gastos fijos).
  function forWhoMembers() {
    return S.members.slice().sort(function (a, b) {
      return (a.user_id === meId() ? 0 : 1) - (b.user_id === meId() ? 0 : 1);
    }).map(function (m) { return [m.user_id, m.display_name]; });
  }

  function forWhoOpts() {
    return [['casa', 'Casa']].concat(forWhoMembers(), S.children.map(function (c) { return [c.id, c.name]; }));
  }

  function forWhoText(x) {
    var w = x.for_who || [];
    if (!w.length) return '';
    var opts = forWhoOpts();
    return w.map(function (k) {
      var o = opts.filter(function (o) { return o[0] === k; })[0];
      return o ? o[1] : '';
    }).filter(Boolean).join(', ');
  }

  // Si el gasto es solo para un adulto, es "Personal" de esa persona: 100 % suyo (como en Gastos fijos).
  function forWhoOnlyMember(fw) {
    if (!fw || fw.length !== 1) return null;
    return memberRow(fw[0]) ? fw[0] : null;
  }

  function forWhoChecks(x) {
    var w = (x && x.for_who) || [];
    var opts = forWhoOpts();
    return '<fieldset class="forwho"><legend>Para quién</legend>' + opts.map(function (o) {
      return '<label class="chk"><input type="checkbox" name="mfor" value="' + esc(o[0]) + '"' + (w.indexOf(o[0]) >= 0 ? ' checked' : '') + '><span>' + esc(o[1]) + '</span></label>';
    }).join('') + '</fieldset>';
  }

  // Opciones del filtro "Para quién" de Gastos Extra: Todos, Casa, una persona o un hijo.
  function extraForOpts() {
    return [['', 'Todos']].concat(forWhoOpts());
  }

  // Buscador de Gastos Extra: busca en el concepto (y la categoría) o en el importe.
  // "34", "12,42" o "12.42" encuentran el importe; el texto ignora mayúsculas y acentos.
  function extraMatches(x, q) {
    return textMatches(q, (x.description || '') + ' ' + (x.category || ''), x.amount_cents);
  }

  // Coincide si el texto (sin mayúsculas ni acentos) contiene la búsqueda o si es un importe que coincide.
  function textMatches(q, text, cents) {
    var t = normText(q);
    var amt = cents === null || cents === undefined ? '' : GF.formatCents(cents).replace(/[^0-9,]/g, '');
    var qa = String(q).replace(/\s|€/g, '');
    qa = qa.indexOf(',') >= 0 ? qa.replace(/\./g, '') : qa.replace(/\./g, ',');
    if (amt && /^[0-9,]+$/.test(qa) && amt.indexOf(qa) >= 0) return true;
    if (!t) return false;
    return normText(text).indexOf(t) >= 0;
  }

  // Total y lista de gastos extra del mes, con el filtro Para quién, la búsqueda y el orden actuales.
  // También deja en S.extraShown lo que se ve, para "Ver como tabla".
  function extraListHtml(month) {
    var html = '';
    var view = extraView();
    // Las compras del supermercado (líneas de un gasto fijo, con house_item_id) se ven solo en Gastos Fijos > Supermercado.
    var tbdOnly = !!S.extraTbdOnly;
    var list = S.movements.filter(function (x) {
      if (x.kind !== 'salida' || movementMonth(x) !== month) return false;
      // Desde el aviso "a determinar" de Balance: solo esos (también los tickets del súper).
      if (tbdOnly) return !!x.split_tbd;
      return !x.house_item_id;
    })
      .sort(function (a, b) { return a.movement_date < b.movement_date ? -1 : a.movement_date > b.movement_date ? 1 : 0; });
    var desc = extraDesc();
    if (desc) list.reverse();
    var fk = S.extraFor || '';
    if (fk) list = list.filter(function (x) { return (x.for_who || []).indexOf(fk) >= 0; });
    var acc = S.extraAcc || '';
    // Totales por cuenta (con el filtro Para quién, antes del filtro de cuenta).
    var byAcc = { '': 0 };
    list.forEach(function (x) { var k = movOnCard(x) ? 'card' : (x.member_id || ''); byAcc[k] = (byAcc[k] || 0) + x.amount_cents; });
    if (acc) list = list.filter(function (x) { return (acc === 'comun' ? '' : acc) === (x.member_id || ''); });
    var q = (S.extraSearch || '').trim();
    if (q) list = list.filter(function (x) { return extraMatches(x, q); });
    // Casilla Ocultar validados junto a la lupa: marcada se ocultan los ya validados (por defecto, desmarcada: se ven todos).
    // Solo oculta las líneas: los totales siguen contando todos (counted).
    var hideVal = !!S.extraHideVal;
    var counted = list;
    if (hideVal) list = list.filter(function (x) { return !x.validated; });
    // Ocultar los gastos personales de la otra persona (se guarda en este dispositivo).
    var hidePartner = hidePartnerPersonal();
    var partnerPers = counted.filter(function (x) { return isPrivateMovement(x) && x.member_id !== meId(); });
    if (hidePartner) list = list.filter(function (x) { return !(isPrivateMovement(x) && x.member_id !== meId()); });
    var forOpts = extraForOpts();
    S.extraShown = list;
    // Bloque de totales (versión 163): cuadros del mismo tamaño, con el importe grande.
    // El primero es el total de gastos extra; después, un cuadro por cuenta (subtotales).
    var nVal = counted.filter(function (x) { return x.validated; }).length;
    html += '<div id="extra-totals" class="extra-totals xt-grid">' +
      '<div class="xt-box xt-main"><span class="xt-lbl"><span class="acc-tag t-extra">Total extra</span></span>' +
      '<b class="xt-amt">' + GF.formatCents(counted.reduce(function (t, x) { return t + (movOnCard(x) ? 0 : x.amount_cents); }, 0)) + '</b>' +
      '<span class="xt-sub">' + (counted.length ? '✔ ' + nVal + '/' + counted.length + ' validados' : '0 gastos') + '</span></div>';
    if (!acc && !q && Object.keys(byAcc).length > 1) {
      html += Object.keys(byAcc).map(function (k) {
        return '<div class="xt-box"><span class="xt-lbl">' + (k === 'card' ? '<span class="acc-tag card">Tarjeta crédito</span>' : accountTagHtml(k || null)) + '</span>' +
          '<b class="xt-amt">' + GF.formatCents(byAcc[k]) + '</b>' + (k === 'card' ? '<span class="xt-sub muted">deuda</span>' : '') + '</div>';
      }).join('');
    }
    html += '</div>';
    var searchOpen = S.extraSearchOpen || !!q;
    html += '<div class="shop-view extra-view-row">' +
      '<button type="button" class="btn' + (view === 'fecha' ? ' primary' : '') + '" data-action="extra-view" data-view="fecha">Por fecha ' +
      (desc ? '↓' : '↑') + '</button>' +
      '<button type="button" class="btn' + (view === 'categoria' ? ' primary' : '') + '" data-action="extra-view" data-view="categoria">Por categoría</button>' +
      '<button type="button" class="btn search-toggle' + (searchOpen ? ' primary' : '') + '" data-action="extra-search-toggle" title="Buscar" aria-label="Buscar">🔍</button>' +
      '<span class="extra-valf">' +
      '<label title="Ocultar los gastos extra ya validados"><input type="checkbox" data-extra-valf="si"' + (hideVal ? ' checked' : '') + '><span>Ocultar validados</span></label>' +
      (partnerPers.length || hidePartner ? '<label title="Ocultar los gastos personales de ' + esc(partnerName()) + '"><input type="checkbox" data-extra-hidep="si"' + (hidePartner ? ' checked' : '') + '><span>Ocultar personales ' + esc(partnerName()) + '</span></label>' : '') +
      '</span></div>';
    if (searchOpen) {
      html += '<div class="extra-search"><input id="extra-search" type="search" inputmode="search" autocomplete="off" placeholder="Buscar concepto o importe" value="' + esc(S.extraSearch || '') + '">' +
        (q ? '<button type="button" class="btn mini" data-action="extra-search-clear" aria-label="Borrar búsqueda">✕</button>' : '') + '</div>';
    }
    html += '<div id="extra-items">';
    if (tbdOnly) {
      html += '<div class="warn-link warn-filter">Solo los gastos con reparto <b>"a determinar"</b> (' + list.length + '). Edita cada uno con el lápiz y elige su reparto. ' +
        '<button type="button" class="btn mini" data-action="extra-tbd-clear">Ver todos</button></div>';
    }
    if (!list.length) {
      var fo = forOpts.filter(function (o) { return o[0] === fk; })[0];
      html += '<p class="empty">' + (q ? 'Ningún gasto extra coincide con «' + esc(q) + '» este mes.' :
        hideVal ? 'No hay gastos extra sin validar este mes.' :
        acc ? 'No hay gastos extra con ' + esc(acc === 'comun' ? accountLabel(null) : accountLabel(acc)) + ' este mes.' :
        fk && fo ? 'No hay gastos extra para ' + esc(fo[1]) + ' este mes.' : 'No hay gastos extra este mes.') + '</p>';
    }
    if (view === 'categoria') {
      var cats = [];
      list.forEach(function (x) { var c = x.category || 'Sin categoría'; if (cats.indexOf(c) < 0) cats.push(c); });
      cats.sort(function (a, b) { return a.localeCompare(b, 'es'); });
      cats.forEach(function (c) {
        var sub = list.filter(function (x) { return (x.category || 'Sin categoría') === c; });
        var subAll = counted.filter(function (x) { return (x.category || 'Sin categoría') === c; });
        html += '<h3>' + esc(c) + ' <span class="muted">(' + GF.formatCents(subAll.reduce(function (t, x) { return t + x.amount_cents; }, 0)) + ')</span></h3>';
        sub.forEach(function (x) { html += movementRowHtml(x); });
      });
    } else {
      list.forEach(function (x) { html += movementRowHtml(x); });
    }
    return html + '</div>';
  }

  // Al escribir en el buscador solo se repinta la lista, para no perder el foco del campo.
  function onExtraSearch(ev) {
    var t = ev.target;
    if (t && t.id === 'shop-compra-name') {
      // Lista de la compra: el cuadro de añadir filtra la lista mientras escribes.
      S.shopQuery = t.value;
      var compraAll = S.shoppingItems.filter(function (x) { return x.kind === 'compra'; });
      var sl = $('shop-list');
      if (sl) sl.innerHTML = shopCompraListHtml(compraAll);
      var sr = t.parentNode, sxb = sr.querySelector('[data-action="shop-search-clear"]');
      if (t.value && !sxb) t.insertAdjacentHTML('afterend', '<button type="button" class="btn mini" data-action="shop-search-clear" aria-label="Borrar búsqueda">✕</button>');
      if (!t.value && sxb) sxb.remove();
      return;
    }
    if (t && t.id === 'casa-search') {
      // Solo se repinta la lista de Gastos Fijos (el campo no pierde el foco).
      S.casaSearch = t.value;
      var tmp = document.createElement('div');
      tmp.innerHTML = casaHtml();
      var nl = tmp.querySelector('#casa-list'), ol = $('casa-list');
      if (nl && ol) ol.innerHTML = nl.innerHTML;
      var cw = t.parentNode, cx = cw.querySelector('[data-action="casa-search-clear"]');
      if (t.value && !cx) cw.insertAdjacentHTML('beforeend', '<button type="button" class="btn mini" data-action="casa-search-clear" aria-label="Borrar búsqueda">✕</button>');
      if (!t.value && cx) cx.remove();
      return;
    }
    if (t && t.id === 'sheet-search') {
      sheetView().q = t.value;
      var sw = t.parentNode, sx = sw.querySelector('[data-action="sheet-search-clear"]');
      if (t.value && !sx) sw.insertAdjacentHTML('beforeend', '<button type="button" class="btn mini" data-action="sheet-search-clear" aria-label="Borrar búsqueda">✕</button>');
      if (!t.value && sx) sx.remove();
      sheetHighlight(true);
      return;
    }
    if (t && t.id === 'sheet-filter-find') {
      var fq = normText(t.value);
      document.querySelectorAll('#sheet-tools .sf-opt').forEach(function (lb) {
        lb.style.display = !fq || lb.getAttribute('data-sf').indexOf(fq) >= 0 ? '' : 'none';
      });
      return;
    }
    if (!t || t.id !== 'extra-search') return;
    S.extraSearch = t.value;
    var tmpx = document.createElement('div');
    tmpx.innerHTML = extraListHtml(viewMonth());
    ['extra-totals', 'extra-items'].forEach(function (bid) {
      var nb = tmpx.querySelector('#' + bid), ob = $(bid);
      if (nb && ob) ob.innerHTML = nb.innerHTML;
    });
    var wrap = t.parentNode;
    var clr = wrap.querySelector('[data-action="extra-search-clear"]');
    if (t.value && !clr) wrap.insertAdjacentHTML('beforeend', '<button type="button" class="btn mini" data-action="extra-search-clear" aria-label="Borrar búsqueda">✕</button>');
    if (!t.value && clr) clr.remove();
  }

  // Gastos Extra: mismo selector de mes que Gastos Fijos y Balance; bloque Casa y niños y gastos extra del mes.
  function renderCuenta() {
    var el = $('cuenta-content');
    if (!el || !S.household) return;
    var month = viewMonth();
    S.filterMonth = month;
    S.filterChild = '';
    var html = '<div class="card">' + monthNavHtml(month) + '</div>' + ticketConfirmHtml() + casaModuleHtml(month) +
      importHtml(month);
    html += ledgerPaymentsInfoHtml(month);
    if (S.movementKind === 'salida') html += movementFormHtml('salida');
    var fk = S.extraFor || '';
    var forOpts = extraForOpts();
    var ak = S.extraAcc || '';
    html += '<div class="for-filter acc-filter">' + [['', 'Todas'], ['comun', 'Común']].concat(S.members.map(function (m) {
      return [m.user_id, accountShort(m.user_id)];
    })).map(function (o) {
      return '<button type="button" class="btn mini' + (ak === o[0] ? ' primary' : '') + '" data-action="extra-acc" data-acc="' + esc(o[0]) + '">' + esc(o[1]) + '</button>';
    }).join('') + '</div>';
    html += '<div class="for-filter">' + forOpts.map(function (o) {
      return '<button type="button" class="btn mini' + (fk === o[0] ? ' primary' : '') + '" data-action="extra-for" data-for="' + esc(o[0]) + '">' + esc(o[1]) + '</button>';
    }).join('') + '</div>';
    html += '<div id="extra-list">' + extraListHtml(month) + '</div>';
    el.innerHTML = html;
  }

  // Reparto por defecto de un gasto de casa para mi parte (en %).
  function defaultPctFor(it, uid) {
    uid = uid || meId();
    if (it.split_pct === 50) return 50;
    if (it.split_pct === 100) return it.split_member === uid ? 100 : 0;
    if (it.split_pct === 0) return it.split_member === uid ? 0 : 100;
    return it.split_member === uid ? it.split_pct : 100 - it.split_pct;
  }

  // Lo que le toca transferir a un miembro en un mes (suma de su parte de cada gasto de casa).
  // Gastos fijos del mes anterior que no se han cobrado (su parte de cada uno). Igual que el PDF.
  function pendingPrevFor(uid, month) {
    var prev = shiftMonth(month, -1), sum = 0;
    houseEntries(prev).forEach(function (en) {
      var it = en.item;
      if (it.tickets || housePaymentOf(it.id, prev)) return;
      var pct = pickFor(it.id, prev, uid);
      if (pct === null) pct = defaultPctFor(it, uid);
      sum += Math.round(en.amount * pct / 100);
    });
    return sum;
  }

  // Gastos fijos de un mes anterior que se pagaron con el dinero de este mes (el agua de diciembre pagada el 29,
  // ya con la nómina de enero): la parte de uid de cada uno. Cuenta el mes elegido a mano en el pago
  // ("Pagado con el dinero de"); sin elegir, el que toca por la fecha del pago (payMonth).
  // Si el gasto vuelve a tocar este mes (Google, Spotify...), salen los dos: el del mes anterior aquí y el de este en su grupo.
  // Fuera: lo pagado con la cuenta de una persona, con tarjeta de crédito y el súper (va por tickets).
  function latePaidRows(uid, month) {
    var rows = [];
    S.housePayments.forEach(function (hp) {
      if (hp.due_month >= month || payMonth(hp) !== month || hp.paid_by || houseOnCard(hp)) return;
      var it = S.houseItems.filter(function (x) { return x.id === hp.item_id; })[0];
      if (!it || it.tickets || outsideTransfer(it)) return;
      var pct = pickFor(it.id, hp.due_month, uid);
      if (pct === null) pct = defaultPctFor(it, uid);
      var part = Math.round(hp.amount_cents * pct / 100);
      if (!part) return;
      rows.push({ name: it.hidden && uid !== meId() ? 'Gasto personal oculto' : it.name, amount: hp.amount_cents, pct: pct, part: part,
        due: hp.due_month, paid: hp.paid_on, when: 'Pagado el ' + fmtDate(hp.paid_on) });
    });
    return rows.sort(function (x, y) { return x.paid < y.paid ? -1 : x.paid > y.paid ? 1 : 0; });
  }
  function latePaidFor(uid, month) {
    return latePaidRows(uid, month).reduce(function (t, x) { return t + x.part; }, 0);
  }

  function transferTotalFor(uid, month) {
    var total = closingAdjustFor(uid, month) + pendingPrevFor(uid, month) + latePaidFor(uid, month) + planAdjustFor(uid, month);
    houseEntries(month).forEach(function (en) {
      if (notTransferred(en.item, month)) return;
      var pct = pickFor(en.item.id, month, uid);
      if (pct === null) pct = defaultPctFor(en.item, uid);
      total += Math.round(en.amount * pct / 100);
    });
    return total;
  }

  function pickFor(itemId, month, uid) {
    uid = uid || meId();
    for (var i = 0; i < S.transferPicks.length; i++) {
      var x = S.transferPicks[i];
      if (x.item_id === itemId && x.due_month === month && x.member_id === uid) return x.pct;
    }
    return null;
  }

  // Fecha aproximada de pago (house_items.pay_when): 'inicio', 'mitad', 'final' o un día '1'..'31'.
  var PAY_STAGES = [
    { key: 'inicio', label: 'Inicio de mes', range: 'días 1 a 10', from: 1 },
    { key: 'mitad', label: 'Mitad de mes', range: 'días 11 a 20', from: 11 },
    { key: 'final', label: 'Final de mes', range: 'días 21 a 31', from: 21 }
  ];

  function payDay(it) {
    var w = it && it.pay_when;
    if (!w) return null;
    if (w === 'inicio') return 5;
    if (w === 'mitad') return 15;
    if (w === 'final') return 25;
    var n = parseInt(w, 10);
    return isNaN(n) ? null : n;
  }

  function payStage(it) {
    var d = payDay(it);
    if (d === null) return 'sin';
    return d <= 10 ? 'inicio' : d <= 20 ? 'mitad' : 'final';
  }

  function payWhenLabel(it) {
    var w = it && it.pay_when;
    if (!w) return 'Sin fecha';
    if (w === 'inicio') return 'Inicio de mes';
    if (w === 'mitad') return 'Mitad de mes';
    if (w === 'final') return 'Final de mes';
    return 'Día ' + w;
  }

  function payWhenOptions(selected) {
    var opts = [['', 'Sin fecha'], ['inicio', 'Inicio de mes'], ['mitad', 'Mitad de mes'], ['final', 'Final de mes']];
    for (var d = 1; d <= 31; d++) opts.push([String(d), 'Día ' + d]);
    return opts.map(function (o) {
      return '<option value="' + o[0] + '"' + (o[0] === (selected || '') ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('');
  }

  // Grupo del reparto: 50/50 es de la casa, 70/30 (u otro) es reparto de niños, 100 % de uno solo.
  function splitGroup(it) {
    if (it.split_pct === 50) return 'casa';
    if (it.split_pct === 100 || it.split_pct === 0) return 'otros';
    return 'r' + Math.max(it.split_pct, 100 - it.split_pct);
  }

  // Las 3 transferencias del mes (inicio, mitad, final). Suman siempre el total: lo que no tiene fecha va al
  // inicio y, si un ajuste a favor deja un tramo en negativo, se descuenta del siguiente (versión 188).
  function transferParts(byStage) {
    var carry = byStage.sin;
    return PAY_STAGES.map(function (st, i) {
      var v = byStage[st.key] + carry;
      carry = 0;
      if (v < 0 && i < PAY_STAGES.length - 1) { carry = v; v = 0; }
      return v;
    });
  }

  // Tramo del mes en el que estamos: 0 a 2; -1 = el mes aún no ha empezado; 3 = ya terminó.
  function transferStageNow(month) {
    var cur = currentMonth();
    if (month < cur) return 3;
    if (month > cur) return -1;
    var day = parseInt(todayIso().slice(8, 10), 10);
    return day <= 10 ? 0 : day <= 20 ? 1 : 2;
  }

  function monthLastDay(month) {
    return month + '-' + pad(new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate());
  }

  // Fechas que cubre la transferencia de un mes: desde hoy (día en que se saca el PDF) hasta fin de mes.
  // Los gastos van por mes natural, no por el mes de nómina. Un mes ya pasado o lejano sale entero.
  function transferPeriod(month) {
    var today = todayIso(), end = monthLastDay(month);
    var near = today.slice(0, 7) === month || today.slice(0, 7) === shiftMonth(month, -1);
    return { from: near ? today : month + '-01', to: end };
  }

  // Cuánto transfiero yo este mes desde mi cuenta personal a la común.
  function transferBlockHtml(month) {
    var entries = houseEntries(month).filter(function (en) { return !notTransferred(en.item, month); });
    var total = 0;
    var byStage = { inicio: 0, mitad: 0, final: 0, sin: 0 };
    var groups = { casa: [], otros: [] };
    entries.forEach(function (en) {
      var it = en.item;
      var pct = pickFor(it.id, month);
      if (pct === null) pct = defaultPctFor(it);
      en.pct = pct;
      en.mine = Math.round(en.amount * pct / 100);
      total += en.mine;
      byStage[payStage(it)] += en.mine;
      var gk = splitGroup(it);
      (groups[gk] = groups[gk] || []).push(en);
    });
    var rowHtml = function (en) {
      var it = en.item;
      var sel = '<select data-xfer="' + esc(it.id) + '" data-month="' + esc(month) + '" aria-label="Mi parte">' +
        pickValues(en.pct).map(function (v) {
          return '<option value="' + v + '"' + (v === en.pct ? ' selected' : '') + '>' + v + ' %</option>';
        }).join('') + '</select>';
      var adj = '';
      if (it.tickets) {
        var spent = ticketsOf(it.id, month).reduce(function (t, x) { return t + x.amount_cents; }, 0);
        var diff = en.amount - spent;
        adj = '<div class="item-sub">Tickets: ' + GF.formatCents(spent) + ' · ' +
          (diff >= 0 ? 'te faltan ' + GF.formatCents(diff) : 'te pasaste ' + GF.formatCents(-diff)) + '</div>';
      }
      return '<div class="item xfer-row"><div class="item-main"><div class="item-title">' + esc(it.name) + '</div>' +
        '<div class="item-sub">Presupuesto ' + GF.formatCents(en.amount) + ' · mi parte <b>' + GF.formatCents(en.mine) + '</b></div>' + adj +
        '</div><select class="xfer-date" data-paywhen="' + esc(it.id) + '" aria-label="Cuándo se paga" title="Cuándo se paga">' +
        payWhenOptions(it.pay_when) + '</select>' + sel + '</div>';
    };
    var byDay = function (x, y) {
      var dx = payDay(x.item), dy = payDay(y.item);
      if (dx === null) dx = 99;
      if (dy === null) dy = 99;
      return dx - dy || String(x.item.name).localeCompare(String(y.item.name), 'es');
    };
    var rows = '';
    var adjust = closingAdjustFor(meId(), month);
    if (adjust) {
      total += adjust;
      byStage.inicio += adjust;
      var prev = shiftMonth(month, -1);
      rows += '<h3 class="grp-h grp-casa">Ajuste de ' + esc(monthLabel(prev)) + ' <span class="muted">· ' + GF.formatCents(adjust) + '</span></h3>' +
        '<div class="item xfer-row xfer-adjust"><div class="item-main"><div class="item-title">Cuentas entre vosotros de ' + esc(monthLabel(prev)) + '</div>' +
        '<div class="item-sub">' + (adjust > 0 ? 'Transfieres ' + GF.formatCents(adjust) + ' más' : 'Transfieres ' + GF.formatCents(-adjust) + ' menos') +
        ' · detalle en Balance de ' + esc(monthLabel(prev)) + '</div></div>' +
        '<button type="button" class="btn mini" data-action="accounts-open" data-month="' + esc(prev) + '">Ver</button></div>';
    }
    var planL = planLinesFor(meId(), month);
    if (planL.length) {
      var planUi = planL.reduce(function (t, r) { return t + r.q; }, 0);
      total += planUi;
      byStage.inicio += planUi;
      rows += '<h3 class="grp-h grp-casa">Plan de pagos de deudas <span class="muted">· ' + (planUi < 0 ? '−' : '') + GF.formatCents(Math.abs(planUi)) + '</span></h3>' +
        planL.map(function (r) {
          return '<div class="item xfer-row"><div class="item-main"><div class="item-title">' + esc(r.name) + '</div>' +
            '<div class="item-sub">' + esc(r.text) + '</div></div><div class="item-amount">' + (r.q < 0 ? '−' : '') + GF.formatCents(Math.abs(r.q)) + '</div></div>';
        }).join('');
    }
    // Igual que en el PDF: lo que quedó sin cobrar el mes anterior y lo de otro mes pagado con el dinero de este.
    var pendPrev = pendingPrevFor(meId(), month);
    if (pendPrev) {
      total += pendPrev;
      byStage.inicio += pendPrev;
      rows += '<h3 class="grp-h grp-casa">Pendiente de ' + esc(monthLabel(shiftMonth(month, -1))) + ' <span class="muted">· mi parte ' + GF.formatCents(pendPrev) + '</span></h3>';
    }
    var late = latePaidRows(meId(), month);
    if (late.length) {
      var lateSum = late.reduce(function (t, x) { return t + x.part; }, 0);
      total += lateSum;
      byStage.inicio += lateSum;
      rows += '<h3 class="grp-h grp-casa">De meses anteriores, pagado con dinero de ' + esc(monthLabel(month)) + ' <span class="muted">· mi parte ' + GF.formatCents(lateSum) + '</span></h3>' +
        late.map(function (x) {
          return '<div class="item xfer-row"><div class="item-main"><div class="item-title">' + esc(x.name) + ' · ' + esc(monthLabel(x.due)) + '</div>' +
            '<div class="item-sub">' + esc(x.when) + ' · ' + GF.formatCents(x.amount) + ' · mi parte <b>' + GF.formatCents(x.part) + '</b> (' + x.pct + ' %)</div></div></div>';
        }).join('');
    }
    var order = [['casa', 'Casa · 50 / 50']];
    Object.keys(groups).filter(function (k) { return k.charAt(0) === 'r'; })
      .sort(function (a, b) { return parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10); })
      .forEach(function (k) {
        var r = parseInt(k.slice(1), 10);
        order.push([k, (r === 70 ? 'Niños' : 'Reparto') + ' · ' + r + ' / ' + (100 - r)]);
      });
    order.push(['otros', 'Solo de uno · 100 %']);
    order.forEach(function (g) {
      var list = (groups[g[0]] || []).sort(byDay);
      if (!list.length) return;
      var sub = list.reduce(function (t, en) { return t + en.mine; }, 0);
      rows += '<h3 class="grp-h grp-' + (g[0].charAt(0) === 'r' ? 'ninos' : 'casa') + '">' + g[1] +
        ' <span class="muted">· mi parte ' + GF.formatCents(sub) + '</span></h3>';
      list.forEach(function (en) { rows += rowHtml(en); });
    });

    // Etapa del mes: qué tramo toca ahora en el mes que se mira.
    var stageNow = transferStageNow(month);
    var parts = transferParts(byStage);
    var stages = '<div class="xfer-total"><span>Total a transferir</span><b>' + GF.formatCents(total) + '</b></div>' +
      '<p class="xfer-split-h">O en 3 transferencias:</p><div class="xfer-stages">';
    PAY_STAGES.forEach(function (st, i) {
      stages += '<div class="xfer-stage' + (i === stageNow ? ' now' : '') + (i < stageNow ? ' done' : '') + '">' +
        '<div><b>' + st.label + '</b> <span class="muted">(' + st.range + ')</span></div>' +
        '<div><b>' + GF.formatCents(parts[i]) + '</b></div></div>';
    });
    stages += '</div>';
    var hint = '';
    if (stageNow === -1) {
      hint = 'Antes del día 1 conviene tener transferido el tramo de inicio: <b>' + GF.formatCents(parts[0]) + '</b>.';
    } else if (stageNow <= 2) {
      var upTo = 0;
      for (var k = 0; k <= stageNow; k++) upTo += parts[k];
      hint = 'Hoy estás en <b>' + PAY_STAGES[stageNow].label.toLowerCase() + '</b>: deberías llevar transferido <b>' +
        GF.formatCents(upTo) + '</b>' +
        (stageNow < 2 ? '. Siguiente tramo (desde el día ' + PAY_STAGES[stageNow + 1].from + '): ' +
          GF.formatCents(parts[stageNow + 1]) : '') + '.';
    }
    if (byStage.sin) hint += ' <span class="muted">Los gastos sin fecha (' + GF.formatCents(byStage.sin) + ') se cuentan al inicio.</span>';

    var head = '<button type="button" class="btn block" data-action="toggle-transfer">' +
      (S.transferOpen ? '▾ ' : '▸ ') + 'Lo que transfiero este mes · ' + esc(monthLabel(month)) + '</button>';
    var pdfRow = '<div class="xfer-pdf"><button type="button" class="btn mini" data-action="xfer-pdf-all" data-month="' + esc(month) + '">📄 Descargar los 2 PDF de ' + esc(monthLabel(month)) + '</button></div>';
    if (!S.transferOpen) return '<div class="card">' + head + pdfRow + '</div>';
    return '<div class="card">' + head + pdfRow +
      (rows ? stages + '<p>' + hint + '</p>' +
        '<p class="muted">Elige qué parte de cada gasto te toca y cuándo se suele pagar. La suma es lo que transfieres a la cuenta común.</p>' + rows
        : '<p class="empty">Este mes no hay gastos de casa.</p>') +
      '<div class="xfer-pdf"><span class="muted">PDF de cada uno:</span>' +
      S.members.map(function (m) {
        return '<button type="button" class="btn mini" data-action="xfer-pdf" data-id="' + esc(m.user_id) + '" data-month="' + esc(month) + '">📄 ' + esc(m.display_name) + '</button>';
      }).join('') + '</div></div>';
  }

  // Contenido (HTML) del PDF de "Lo que transfiero" de una persona (versión 177).
  function transferPdfHtml(uid, month) {
    var name = memberName(uid);
    var groups = {}, order = [], total = 0;
    var stage = { inicio: 0, mitad: 0, final: 0, sin: 0 };
    houseEntries(month).forEach(function (en) {
      var it = en.item;
      if (notTransferred(it, month)) return;
      var pct = pickFor(it.id, month, uid);
      if (pct === null) pct = defaultPctFor(it, uid);
      var part = Math.round(en.amount * pct / 100);
      if (!part) return;
      total += part;
      stage[payStage(it)] += part;
      var gk = splitGroup(it);
      var label = gk === 'casa' ? 'Casa · 50 / 50' : gk === 'otros' ? 'Gastos personales · 100 %' :
        (parseInt(gk.slice(1), 10) === 70 ? 'Niños' : 'Reparto') + ' · ' + gk.slice(1) + ' / ' + (100 - parseInt(gk.slice(1), 10));
      if (!groups[gk]) { groups[gk] = { label: label, rows: [], sum: 0 }; order.push(gk); }
      groups[gk].rows.push({ name: it.hidden && uid !== meId() ? 'Gasto personal oculto' : it.name, amount: en.amount, pct: pct, part: part, when: payWhenLabel(it) });
      groups[gk].sum += part;
    });
    order.sort(function (a, b) { return (a === 'casa' ? 0 : a === 'otros' ? 2 : 1) - (b === 'casa' ? 0 : b === 'otros' ? 2 : 1); });
    var prev = shiftMonth(month, -1);
    var adj = closingAdjustFor(uid, month);
    var c = closingOf(prev);
    var cr = c && c.detail && c.detail.result;
    var period = transferPeriod(month);
    // Gastos fijos del mes anterior que no se han cobrado: entran en la transferencia de este mes.
    var pend = { label: 'Gastos fijos de ' + monthLabel(prev) + ' pendientes de cobro', rows: [], sum: 0 };
    houseEntries(prev).forEach(function (en) {
      var it = en.item;
      if (it.tickets || housePaymentOf(it.id, prev)) return; // el súper se cuenta con sus tickets
      var pct = pickFor(it.id, prev, uid);
      if (pct === null) pct = defaultPctFor(it, uid);
      var part = Math.round(en.amount * pct / 100);
      if (!part) return;
      pend.rows.push({ name: it.name, amount: en.amount, pct: pct, part: part, when: payWhenLabel(it) });
      pend.sum += part;
    });
    // Gastos de un mes anterior ya pagados, pero con el dinero de este mes.
    var late = { rows: latePaidRows(uid, month), sum: latePaidFor(uid, month) };
    var planL = planLinesFor(uid, month);
    var planSum = planAdjustFor(uid, month);
    var pendSum = pend.sum + late.sum + planSum;
    stage.inicio += adj + pendSum;
    var parts = transferParts(stage);
    var stageNow = transferStageNow(month);
    var left = parts.slice(Math.max(0, stageNow)).reduce(function (t, v) { return t + v; }, 0);
    var h = '<div class="pdf-doc">' +
      '<h1>Transferencia a la cuenta común</h1>' +
      '<p class="pdf-sub"><b>' + esc(name) + '</b> · ' + esc(monthLabel(month)) + ' · del ' + fmtDate(period.from) + ' al ' + fmtDate(period.to) + '</p>' +
      '<div class="pdf-total">Total a transferir: <b>' + GF.formatCents(total + adj + pendSum) + '</b></div>' +
      '<h2>O en 3 transferencias</h2><table class="pdf-t pdf-parts"><tbody>' +
      PAY_STAGES.map(function (st, i) {
        return '<tr><td><b>' + st.label + '</b>' + (i === 0 && adj ? ' (con el ajuste de ' + esc(monthLabel(prev)) + ')' : '') + '</td><td>' + (i < stageNow ? 'ya tocaba, desde el ' : i === stageNow ? 'toca ahora, desde el ' : 'antes del ') +
          fmtDate(month + '-' + pad(st.from)) + '</td><td class="num"><b>' + GF.formatCents(parts[i]) + '</b></td></tr>';
      }).join('') + (stageNow > 0 && stageNow < 3 ? '<tr class="pdf-sum"><td colspan="2">Queda desde hoy, ' + fmtDate(period.from) +
        ' (si ya hiciste lo anterior)</td><td class="num">' + GF.formatCents(left) + '</td></tr>' : '') + '</tbody></table>' +
      '<h2>Cómo se calcula</h2>' +
      '<p>Cada gasto fijo del mes se reparte según lo acordado (50 / 50 la casa, 70 / 30 los niños, 100 % los gastos personales). ' +
      'La parte de ' + esc(name) + ' es el importe del gasto por su porcentaje. La suma de todas sus partes' + (adj ? ', más el ajuste del cierre de ' + esc(monthLabel(prev)) + ',' : '') +
      ' es lo que transfiere a la cuenta común del Santander.</p>';
    order.forEach(function (k) {
      var g = groups[k];
      h += '<h2>' + esc(g.label) + '</h2><table class="pdf-t"><thead><tr><th>Gasto</th><th>Cuándo se paga</th><th class="num">Importe</th><th class="num">%</th><th class="num">Le toca</th></tr></thead><tbody>' +
        g.rows.map(function (r) {
          return '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.when) + '</td><td class="num">' + GF.formatCents(r.amount) + '</td><td class="num">' + r.pct + ' %</td><td class="num">' + GF.formatCents(r.part) + '</td></tr>';
        }).join('') + '<tr class="pdf-sum"><td colspan="4">Subtotal</td><td class="num">' + GF.formatCents(g.sum) + '</td></tr></tbody></table>';
    });
    if (pend.rows.length) {
      h += '<h2>' + esc(pend.label) + '</h2><table class="pdf-t"><thead><tr><th>Gasto</th><th>Cuándo se paga</th><th class="num">Importe</th><th class="num">%</th><th class="num">Le toca</th></tr></thead><tbody>' +
        pend.rows.map(function (r) {
          return '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.when) + '</td><td class="num">' + GF.formatCents(r.amount) + '</td><td class="num">' + r.pct + ' %</td><td class="num">' + GF.formatCents(r.part) + '</td></tr>';
        }).join('') + '<tr class="pdf-sum"><td colspan="4">Subtotal</td><td class="num">' + GF.formatCents(pend.sum) + '</td></tr></tbody></table>';
    }
    if (late.rows.length) {
      h += '<h2>Gastos fijos de meses anteriores pagados con dinero de ' + esc(monthLabel(month)) + '</h2><table class="pdf-t"><thead><tr><th>Gasto</th><th>Cuándo se pagó</th><th class="num">Importe</th><th class="num">%</th><th class="num">Le toca</th></tr></thead><tbody>' +
        late.rows.map(function (r) {
          return '<tr><td>' + esc(r.name) + ' (' + esc(monthLabel(r.due)) + ')</td><td>' + esc(r.when) + '</td><td class="num">' + GF.formatCents(r.amount) + '</td><td class="num">' + r.pct + ' %</td><td class="num">' + GF.formatCents(r.part) + '</td></tr>';
        }).join('') + '<tr class="pdf-sum"><td colspan="4">Subtotal</td><td class="num">' + GF.formatCents(late.sum) + '</td></tr></tbody></table>';
    }
    if (planL.length) {
      h += '<h2>Plan de pagos de deudas · ' + esc(monthLabel(month)) + '</h2><table class="pdf-t"><thead><tr><th>Concepto</th><th>Tipo</th><th class="num">Importe</th></tr></thead><tbody>' +
        planL.map(function (r) {
          return '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.text) + '</td><td class="num">' + (r.q < 0 ? '−' : '') + GF.formatCents(Math.abs(r.q)) + '</td></tr>';
        }).join('') + '<tr class="pdf-sum"><td colspan="2">Subtotal</td><td class="num">' + (planSum < 0 ? '−' : '') + GF.formatCents(Math.abs(planSum)) + '</td></tr></tbody></table>';
    }
    if (adj) {
      h += '<h2>Ajuste del cierre de ' + esc(monthLabel(prev)) + '</h2><table class="pdf-t"><tbody>';
      if (cr) {
        if (cr.back && cr.back[uid]) h += '<tr><td>Gastos personales de ' + esc(name) + ' pagados con la cuenta común (se devuelven)</td><td class="num">+' + GF.formatCents(cr.back[uid]) + '</td></tr>';
        if (cr.debtorId === uid) h += '<tr><td>Lo que ' + esc(name) + ' debe a ' + esc(memberName(cr.creditorId)) + ' (gastos de los dos pagados por ' + esc(memberName(cr.creditorId)) + ')</td><td class="num">+' + GF.formatCents(cr.amount) + '</td></tr>';
        if (cr.creditorId === uid) h += '<tr><td>Lo que ' + esc(memberName(cr.debtorId)) + ' debe a ' + esc(name) + ' (gastos de los dos pagados por ' + esc(name) + ')</td><td class="num">−' + GF.formatCents(cr.amount) + '</td></tr>';
      }
      h += '<tr class="pdf-sum"><td>Ajuste</td><td class="num">' + (adj > 0 ? '+' : '−') + GF.formatCents(Math.abs(adj)) + '</td></tr></tbody></table>';
      var lines = (c.detail && c.detail.lines) || [];
      var mine = lines.filter(function (l) { return l.amount && (l.debtor === uid || l.creditor === uid || l.who === uid); });
      if (mine.length) {
        h += '<p class="pdf-note">Detalle del ajuste:</p><table class="pdf-t"><thead><tr><th>Fecha</th><th>Gasto</th><th class="num">Importe</th><th>Cómo cuenta</th><th class="num">Cuenta</th></tr></thead><tbody>' +
          mine.map(function (l) {
            var how = l.kind === 'between' ? memberName(l.debtor) + ' debe a ' + memberName(l.creditor) : memberName(l.who) + ' devuelve a la cuenta';
            var txt = l.text;
            return '<tr><td>' + esc(fmtDate(String(l.date || ''))) + '</td><td>' + esc(txt) + '</td><td class="num">' + GF.formatCents(l.total) + '</td><td>' + esc(how) + '</td><td class="num">' + GF.formatCents(l.amount) + '</td></tr>';
          }).join('') + '</tbody></table>';
      }
    }
    return h + '<div class="pdf-total">Total a transferir: <b>' + GF.formatCents(total + adj + pendSum) + '</b></div>' +
      '<p class="pdf-foot">Generado con la app el ' + fmtDate(todayIso()) + '. Importes en euros.</p></div>';
  }

  function transferPdfTitle(uid, month) { return 'Transferencia ' + monthLabel(month) + ' - ' + memberName(uid); }

  // Librerías para crear el archivo PDF (versión 219): jsPDF y su complemento de tablas (licencia MIT), en vendor/.
  // Solo se cargan cuando se pide un PDF.
  var PDF_LIBS = ['vendor/jspdf-4.2.1.umd.min.js', 'vendor/jspdf-autotable-5.0.9.min.js'];
  var pdfLibsP = null;
  function loadPdfMaker() {
    if (pdfLibsP) return pdfLibsP;
    var load = function (lib) {
      return new Promise(function (resolve, reject) {
        var sc = document.createElement('script');
        sc.src = lib;
        sc.onload = resolve;
        sc.onerror = function () { reject(new Error('Sin conexión para crear el PDF')); };
        document.head.appendChild(sc);
      });
    };
    pdfLibsP = load(PDF_LIBS[0]).then(function () { return load(PDF_LIBS[1]); }).then(function () {
      if (!window.jspdf || !window.jspdf.jsPDF.API.autoTable) throw new Error('Creador de PDF no disponible');
      return window.jspdf.jsPDF;
    });
    pdfLibsP.catch(function () { pdfLibsP = null; }); // sin conexión: se vuelve a intentar la próxima vez
    return pdfLibsP;
  }

  // Pasa el contenido a un archivo PDF (A4): títulos, párrafos y tablas, en el mismo orden.
  function transferPdfBlob(JsPDF, html, title) {
    var doc = new JsPDF({ unit: 'mm', format: 'a4' });
    doc.setProperties({ title: title });
    var M = 14, W = 210 - 2 * M, y = M;
    // La letra del PDF no tiene el signo menos tipográfico: se cambia por el guion.
    var txt = function (el) { return el.textContent.replace(/\u2212/g, '-').replace(/\s+/g, ' ').trim(); };
    var room = function (h) { if (y + h > 297 - M) { doc.addPage(); y = M; } };
    var write = function (t, size, bold, color) {
      doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
      var lh = size * 0.3528 * 1.35;
      doc.splitTextToSize(t, W).forEach(function (line) { room(lh); doc.text(line, M, y + lh * 0.75); y += lh; });
    };
    var box = document.createElement('template');
    box.innerHTML = html;
    Array.prototype.forEach.call(box.content.firstElementChild.children, function (el) {
      if (el.tagName === 'H1') { write(txt(el), 18, true, 17); y += 1; return; }
      if (el.tagName === 'H2') {
        y += 4; room(24); // el título no se queda solo al final de la página
        write(txt(el), 12.5, true, 17);
        doc.setDrawColor(150).setLineWidth(0.2).line(M, y + 0.6, M + W, y + 0.6);
        y += 2; return;
      }
      if (el.classList.contains('pdf-total')) {
        y += 2; room(13);
        doc.setDrawColor(17).setLineWidth(0.6).roundedRect(M, y, W, 11, 1.5, 1.5);
        doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(17).text(txt(el), M + 3, y + 7.3);
        y += 13; return;
      }
      if (el.tagName === 'TABLE') {
        var cells = function (tr) {
          return Array.prototype.map.call(tr.cells, function (c) {
            return { content: txt(c), colSpan: c.colSpan, styles: {
              halign: c.classList.contains('num') ? 'right' : 'left',
              fontStyle: c.tagName === 'TH' || tr.classList.contains('pdf-sum') || (c.children.length === 1 && c.textContent === c.firstElementChild.textContent) ? 'bold' : 'normal' } };
          });
        };
        doc.autoTable({
          startY: y, margin: { left: M, right: M, top: M, bottom: M }, theme: 'plain', rowPageBreak: 'avoid',
          head: el.tHead ? Array.prototype.map.call(el.tHead.rows, cells) : [],
          body: Array.prototype.map.call(el.tBodies[0].rows, cells),
          styles: { font: 'helvetica', fontSize: 9.5, textColor: 17, cellPadding: 1.1, lineColor: 215, lineWidth: { bottom: 0.15 } },
          headStyles: { fillColor: [238, 238, 238] }
        });
        y = doc.lastAutoTable.finalY + 1; return;
      }
      var foot = el.classList.contains('pdf-foot');
      if (foot) y += 3;
      write(txt(el), foot ? 9 : 10.5, el.classList.contains('pdf-note'), foot ? 85 : 40);
      y += 1;
    });
    return doc.output('blob');
  }

  // Guarda en Descargas el PDF de cada persona indicada. Si no se puede crear el archivo (sin conexión), abre Imprimir.
  function saveTransferPdfs(uids, month) {
    toast(uids.length > 1 ? 'Creando los PDF…' : 'Creando el PDF…');
    loadPdfMaker().then(function (JsPDF) {
      return uids.map(function (uid) {
        var title = transferPdfTitle(uid, month);
        return { name: title + '.pdf', blob: transferPdfBlob(JsPDF, transferPdfHtml(uid, month), title) };
      });
    }).then(function (files) {
      // Con una pausa entre los dos: seguidos, algunos navegadores solo guardan el primero.
      files.forEach(function (f, i) {
        setTimeout(function () {
          downloadBlob(f.blob, f.name, i < files.length - 1 ? '' : files.length > 1 ? 'Los ' + files.length + ' PDF se guardan en Descargas' : 'PDF guardado en Descargas');
        }, i * 1200);
      });
    }, function (e) {
      toast(errMsg(e) + '. Se abre la impresión: elige "Guardar como PDF".', true);
      var i = 0;
      var next = function () { if (i < uids.length) printTransferPdf(uids[i++], month, next); };
      next();
    }).catch(function (e) { toast('No se pudo guardar el PDF: ' + errMsg(e), true); });
  }

  // Alternativa sin conexión: se pinta en #print-area y se abre Imprimir. El nombre del archivo sale del título de la página.
  function printTransferPdf(uid, month, after) {
    var area = $('print-area');
    area.innerHTML = transferPdfHtml(uid, month);
    var oldTitle = document.title;
    document.title = transferPdfTitle(uid, month);
    document.body.classList.add('printing');
    var done = function () {
      document.body.classList.remove('printing');
      document.title = oldTitle;
      area.innerHTML = '';
      window.removeEventListener('afterprint', done);
      if (after) setTimeout(after, 400);
    };
    window.addEventListener('afterprint', done);
    setTimeout(function () { window.print(); }, 50);
  }

  function transferPdf(uid, month) { saveTransferPdfs([uid], month); }

  // Los dos PDF (uno por persona) del mes que se ve en Lo que transfiero.
  function transferPdfAll(month) { saveTransferPdfs(S.members.map(function (m) { return m.user_id; }), month); }

  // Porcentajes que se pueden elegir en "mi parte": 0, 100 y los de los repartos configurados.
  function pickValues(current) {
    var vals = [0, 100];
    splitRatios().forEach(function (r) { [r, 100 - r].forEach(function (v) { if (vals.indexOf(v) < 0) vals.push(v); }); });
    if (current !== null && current !== undefined && vals.indexOf(current) < 0) vals.push(current);
    return vals.sort(function (a, b) { return a - b; });
  }

  // Ojito de un gasto fijo personal (house_items.hidden, SQL 40): oculto = solo lo ve su dueño.
  function toggleHouseHidden(itemId) {
    var it = S.houseItems.filter(function (h) { return h.id === itemId; })[0];
    if (!it) return;
    if (!('hidden' in it)) { toast('Falta ejecutar el SQL 40 en Supabase', true); return; }
    var on = !it.hidden;
    sb.from('house_items').update({ hidden: on }).eq('id', itemId).then(function (r) {
      if (r.error) throw r.error;
      toast(on ? 'Oculto: ' + partnerName() + ' ya no lo ve' : 'Visible para ' + partnerName());
      return loadAll();
    }).then(function () {
      renderAll();
      setTab(S.tab);
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // Pago personal hecho con la cuenta común: marca o quita "cubierto con el aporte de su dueño". No cambia importes.
  function toggleHouseCovered(payId, btn) {
    var hp = S.housePayments.filter(function (x) { return x.id === payId; })[0];
    if (!hp) return;
    var on = !hp.own_contribution;
    if (btn) btn.disabled = true;
    sb.from('house_payments').update({ own_contribution: on }).eq('id', payId).select('id').single().then(function (r) {
      if (r.error) throw r.error;
      toast(on ? 'Marcado como cubierto con su aporte' : 'Marca quitada: vuelve el aviso');
      return loadAll();
    }).then(function () { renderAll(); })
      .catch(function (e) { if (btn) btn.disabled = false; toast(errMsg(e), true); });
  }

  // "No aplica este mes": el gasto no cuenta en ese mes (ni en lo que transferís) y sigue igual en los demás.
  function toggleHouseSkip(itemId, month, btn) {
    var it = S.houseItems.filter(function (h) { return h.id === itemId; })[0];
    if (!it || !month) return;
    if (!('skip_months' in it)) { toast('Falta ejecutar el SQL 54 en Supabase', true); return; }
    var on = !houseSkipped(it, month);
    var before = houseImpact(month);
    if (btn) btn.disabled = true;
    // Se lee la lista guardada antes de cambiarla, por si la otra persona acaba de marcar otro mes.
    sb.from('house_items').select('skip_months').eq('id', itemId).single().then(function (r) {
      if (r.error) throw r.error;
      var list = (r.data.skip_months || []).filter(function (m) { return m !== month; });
      if (on) list = list.concat(month).sort();
      return sb.from('house_items').update({ skip_months: list.length ? list : null }).eq('id', itemId).select('id').single();
    }).then(function (r) {
      if (r.error) throw r.error;
      S.houseEditId = null;
      S.housePayItem = null;
      toast(it.name + (on ? ': no aplica en ' : ': vuelve a aplicar en ') + monthLabel(month));
      return loadAll();
    }).then(function () {
      // El registro de cambios lo ven los dos: un gasto oculto no se apunta.
      if (it.hidden) return;
      return writeHouseLog(it.name, it, before, { note: on ? 'no aplica este mes' : 'vuelve a aplicar este mes' }, false);
    }).then(function () {
      renderAll();
      if (S.sheetEditId) { S.sheetEditId = null; renderTab(); openSheet(true); return; }
      setTab('casa');
    }).catch(function (e) {
      if (btn) btn.disabled = false;
      toast(errMsg(e), true);
    });
  }

  function savePayWhen(itemId, value) {
    sb.from('house_items').update({ pay_when: value || null }).eq('id', itemId).then(function (r) {
      if (r.error) throw r.error;
      toast('Fecha de pago guardada');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab(S.tab);
    }).catch(function (e) {
      toast(/pay_when/.test(errMsg(e)) ? 'Falta ejecutar el SQL 22 en Supabase' : errMsg(e), true);
    });
  }

  function saveTransferPick(itemId, month, pct) {
    sb.from('transfer_picks').upsert({
      household_id: S.householdId,
      member_id: meId(),
      item_id: itemId,
      due_month: month,
      pct: pct
    }, { onConflict: 'member_id,item_id,due_month' }).then(function (r) {
      if (r.error) throw r.error;
      return loadAll();
    }).then(function () {
      renderAll();
      setTab(S.tab);
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // Formulario de ingreso o salida de la cuenta común; con x, edita ese movimiento.
  function movementFormHtml(kind, x) {
    var isSalida = kind === 'salida', isRet = kind === 'retirada';
    var me = meId();
    var splitOpts = splitOptionsHtml(true, x && isSalida ? splitSelOf(x) : '50|');
    var curBudget = x ? movementMonth(x) : budgetMonth();
    var cats = GF.CATEGORIES.slice();
    if (x && x.category && cats.indexOf(x.category) < 0) cats.push(x.category);
    return '<form id="movement-form" class="card form"' + (x ? ' data-id="' + esc(x.id) + '"' : '') + '>' +
      '<h2>' + (x ? (isSalida ? 'Editar gasto extra' : isRet ? 'Editar salida' : 'Editar ingreso') : (isSalida ? 'Nuevo gasto extra' : isRet ? 'Nueva salida' : 'Nuevo ingreso')) + '</h2>' +
      '<input type="hidden" name="kind" value="' + kind + '">' +
      '<label>Descripción<input name="mdesc" maxlength="120" required value="' + (x ? esc(x.description) : isRet ? 'Transferencia a mi cuenta' : '') + '" placeholder="' +
      (isSalida ? 'Ej: Supermercado' : isRet ? 'Ej: Devolución de lo que entró de más' : 'Ej: Ingreso mensual') + '"></label>' +
      '<label>Importe (€)<input name="mamount" inputmode="decimal" placeholder="0,00" required value="' + (x ? GF.centsToInput(x.amount_cents) : '') + '"></label>' +
      '<label>Fecha<input name="mdate" type="date" value="' + (x ? esc(x.movement_date) : todayIso()) + '" required></label>' +
      (isSalida ? '' : '<label>Cuenta para el mes de<select name="mbudget">' + [-1, 0, 1].map(function (k) {
        var mm = shiftMonth(curBudget, k);
        return '<option value="' + mm + '"' + (k === 0 ? ' selected' : '') + '>' + esc(monthLabel(mm)) + '</option>';
      }).join('') + '</select></label>' +
      (isRet ? '<p class="muted">Elige el mismo mes en el que cuenta el ingreso que entró de más.</p>' : '<p class="muted">La nómina que entra a final de mes cuenta para el mes siguiente.</p>')) +
      (isSalida ? '<label>Cuenta con la que se pagó<select name="mmember">' + accountOptions(x ? x.member_id : null) + '</select></label>'
        : '<label>' + (isRet ? 'A la cuenta de' : 'Quién ingresa') + '<select name="mmember">' + memberOptions(x ? x.member_id : me, null) + '</select></label>' +
          (isRet ? '<p class="muted">Sale de la cuenta común (Santander). No cuenta como gasto: baja el saldo y se resta de lo que ha puesto esa persona.</p>' : '')) +
      (isSalida ? '<label>Categoría<select name="mcategory">' + cats.map(function (c) {
        return '<option value="' + esc(c) + '"' + (x && x.category === c ? ' selected' : '') + '>' + esc(c) + '</option>';
      }).join('') + '</select></label>' +
      forWhoChecks(x) +
      '<label>Reparto<select name="msplit">' + splitOpts + '</select></label>' +
      '<p class="muted">Con la tarjeta de una persona y 100 % suyo, el gasto es personal: no entra en las cuentas entre vosotros.</p>' +
      '<label>Cómo<select name="mmethod">' + methodOptions(x ? x.payment_method : null) + '</select></label>' +
      movementDebtSelectHtml(x) +
      '<label>Foto del ticket (opcional)<input name="mreceipt" type="file" accept="image/*"></label>' : '') +
      '<button type="submit" class="btn primary block">Guardar</button>' +
      (x && isSalida ? '<button type="button" class="btn block" data-action="copy-to-house" data-id="' + esc(x.id) + '">⧉ Copiar a Gastos fijos</button>' +
        copyMonthHtml(x) : '') +
      '<button type="button" class="btn block" data-action="cancel-movement">Cancelar</button>' +
      '</form>';
  }

  // "Copiar a otro mes": elige el mes y crea una copia del gasto extra (el original no se toca).
  function copyMonthHtml(x) {
    if (S.movementCopyId !== x.id) {
      return '<button type="button" class="btn block" data-action="copy-month-open" data-id="' + esc(x.id) + '">⧉ Copiar a otro mes</button>';
    }
    var from = movementMonth(x);
    var opts = '';
    for (var k = 1; k <= 12; k++) {
      var mm = shiftMonth(from, k);
      opts += '<option value="' + mm + '"' + (k === 1 ? ' selected' : '') + '>' + esc(monthLabel(mm)) + '</option>';
    }
    return '<div class="card compact copy-month">' +
      '<label>Copiar a<select id="copy-month-to">' + opts + '</select></label>' +
      '<p class="muted">Se crea un gasto extra nuevo en ese mes con los mismos datos (sin ticket ni validado) y se abre para que lo cambies. Este no se modifica.</p>' +
      '<div class="item-actions"><button type="button" class="btn primary" data-action="copy-month-do" data-id="' + esc(x.id) + '">Copiar</button>' +
      '<button type="button" class="btn" data-action="copy-month-cancel">Cancelar</button></div></div>';
  }

  // Fecha de la copia: el mismo día en el mes destino, dentro de su periodo de gastos.
  function copyDateFor(x, month) {
    var day = parseInt(String(x.movement_date).slice(8, 10), 10) || 1;
    var last = new Date(parseInt(month.slice(0, 4), 10), parseInt(month.slice(5, 7), 10), 0).getDate();
    var date = month + '-' + pad(Math.min(day, last));
    var start = cycleStart(month), end = cycleEnd(month);
    if (date < start) date = start;
    if (date > end) date = end;
    return date;
  }

  function copyMovementToMonth(id, month) {
    var x = S.movements.filter(function (m) { return m.id === id; })[0];
    if (!x || !/^\d{4}-\d{2}$/.test(month || '')) return;
    var payload = {
      household_id: S.householdId,
      kind: 'salida',
      amount_cents: x.amount_cents,
      movement_date: copyDateFor(x, month),
      member_id: x.member_id || null,
      description: x.description,
      category: x.category,
      split_pct: x.split_pct,
      split_member: x.split_member,
      created_by: meId()
    };
    if ('split_tbd' in x) payload.split_tbd = !!x.split_tbd;
    if ('payment_method' in x) payload.payment_method = x.payment_method || null;
    if ('for_who' in x) payload.for_who = x.for_who || [];
    sb.from('account_movements').insert(payload).select('id').single().then(function (r) {
      if (r.error) throw r.error;
      S.movementCopyId = null;
      S.movementKind = null;
      S.movementEditId = r.data.id;
      S.viewMonth = month;
      if (S.sheetEditId) { S.sheetEditId = null; $('sheet').classList.add('hidden'); }
      toast('Copiado a ' + monthLabel(month) + '. Cámbialo y pulsa Guardar.');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('gastos');
      scrollToForm('movement-form');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // "Copiar a Gastos fijos": prepara un borrador con los datos del gasto extra (no lo cambia ni lo borra).
  // Grupo: 100 % de una persona = Personal de esa persona; solo para hijos = Niños; si no, Casa.
  function houseDraftFromMovement(x) {
    var group = 'casa';
    var split = splitSelOf(x);
    var owner = !x.split_tbd && x.split_member ? (x.split_pct === 100 ? x.split_member : x.split_pct === 0 ? otherId(x.split_member) : null) : null;
    var fw = x.for_who || [];
    if (!owner) owner = forWhoOnlyMember(fw);
    if (owner) { group = 'personal|' + owner; split = '100|' + owner; }
    else if (fw.length && fw.indexOf('casa') < 0) group = 'ninos';
    var day = parseInt(String(x.movement_date || '').slice(8, 10), 10);
    return {
      name: x.description || '',
      amount_cents: x.amount_cents,
      group: group,
      split: split,
      pay_when: day ? String(day) : '',
      // Empieza el mes siguiente para no contar dos veces el mes del extra (se puede cambiar).
      start_month: shiftMonth(movementMonth(x), 1)
    };
  }

  // Deuda a la que se descuenta un gasto extra (p. ej. la cuota de un préstamo): su aportación queda enlazada.
  function movementDebtSelectHtml(x) {
    var cur = x ? (S.debtPayments || []).filter(function (p) { return p.movement_id === x.id; })[0] : null;
    var list = (S.debts || []).filter(function (d) { return !debtSums(d).done || (cur && cur.debt_id === d.id); });
    if (!list.length) return '';
    return '<label>Descontar de la deuda<select name="mdebt"><option value="">No, es un gasto normal</option>' +
      list.map(function (d) {
        return '<option value="' + esc(d.id) + '"' + (cur && cur.debt_id === d.id ? ' selected' : '') + '>' + esc(d.name) + '</option>';
      }).join('') + '</select></label>' +
      '<p class="muted">Si eliges una deuda, este gasto también cuenta como aportación: baja lo que queda de esa deuda.</p>';
  }

  // Crea, cambia o quita la aportación de un gasto extra según la deuda elegida en el formulario.
  function syncMovementDebtPayment(movId, form, cents, date) {
    var debtId = form.elements.mdebt ? form.elements.mdebt.value : '';
    var cur = (S.debtPayments || []).filter(function (p) { return p.movement_id === movId; })[0] || null;
    if (!debtId) {
      return Promise.resolve(cur ? sb.from('debt_payments').delete().eq('id', cur.id) : null);
    }
    var row = {
      debt_id: debtId, amount_cents: cents, paid_on: date,
      paid_by: form.elements.mmember.value || null,
      payment_method: form.elements.mmethod.value || null
    };
    if (cur && cur.debt_id === debtId) {
      return Promise.resolve(sb.from('debt_payments').update(row).eq('id', cur.id));
    }
    var del = cur ? sb.from('debt_payments').delete().eq('id', cur.id) : Promise.resolve({ error: null });
    return Promise.resolve(del).then(function (r) {
      if (r && r.error) throw r.error;
      return sb.from('debt_payments').insert(Object.assign({ household_id: S.householdId, movement_id: movId, created_by: meId() }, row));
    });
  }

  function saveMovement(form) {
    var kind = form.elements.kind.value;
    var cents = GF.parseEuros(form.elements.mamount.value);
    if (cents === null || cents <= 0) { toast('Importe no válido', true); return; }
    var date = form.elements.mdate.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha no válida', true); return; }
    var desc = form.elements.mdesc.value.trim();
    if (!desc) { toast('Pon una descripción', true); return; }
    var payload = {
      household_id: S.householdId,
      kind: kind,
      amount_cents: cents,
      movement_date: date,
      member_id: form.elements.mmember.value || (kind === 'salida' ? null : meId()),
      description: desc
    };
    var editId = form.getAttribute('data-id');
    if (!editId) payload.created_by = meId();
    // budget_month existe tras el SQL 22: solo se guarda si no coincide con el mes calculado.
    if (kind !== 'salida' && form.elements.mbudget && form.elements.mbudget.value !== cycleMonthOf(date)) {
      payload.budget_month = form.elements.mbudget.value;
    } else if (editId && kind !== 'salida') {
      var old = S.movements.filter(function (m) { return m.id === editId; })[0];
      if (old && old.budget_month) payload.budget_month = null;
    }
    if (kind === 'retirada') {
      // Se guarda como salida de la cuenta común con su categoría (ver readMovement).
      payload.kind = 'salida';
      payload.category = RETIRADA_CAT;
      payload.split_member = payload.member_id;
      payload.split_pct = 100;
      payload.member_id = null;
    }
    if (kind === 'salida') {
      payload.category = form.elements.mcategory.value;
      var fw = [].slice.call(form.querySelectorAll('[name=mfor]:checked')).map(function (c) { return c.value; });
      var solo = forWhoOnlyMember(fw);
      // Solo para una persona: siempre 100 % de esa persona, como "Personal" en Gastos fijos.
      applySplit(payload, solo ? '100|' + solo : form.elements.msplit.value, S.movements);
      if (form.elements.mmethod) payload.payment_method = form.elements.mmethod.value || null;
      if (fw.length || S.movements.some(function (m) { return 'for_who' in m; })) payload.for_who = fw;
      var probe = Object.assign({}, payload, { split_tbd: !!payload.split_tbd });
      // Gasto privado de la otra persona apuntado por mí (SQL 50): lo vemos ella y yo. Sin el SQL 50 la base de datos lo rechaza.
      S.privForOther = isPrivateMovement(probe) && payload.member_id !== meId();
      if (S.privForOther) payload.created_by = meId(); // así quien lo apunta lo sigue viendo
    }
    var debtChoice = kind === 'salida' && form.elements.mdebt ? form.elements.mdebt.value : '';
    if (debtChoice) {
      var dd = S.debts.filter(function (y) { return y.id === debtChoice; })[0];
      var curPay = editId ? (S.debtPayments || []).filter(function (p) { return p.movement_id === editId; })[0] : null;
      var remDebt = dd ? debtSums(dd).rem + (curPay && curPay.debt_id === debtChoice ? curPay.amount_cents : 0) : 0;
      if (!dd) { toast('Esa deuda ya no existe', true); return; }
      if (cents > remDebt) { toast('Solo quedan ' + GF.formatCents(remDebt) + ' por saldar en esa deuda', true); return; }
      if (cardDebtFor(form.elements.mmethod ? form.elements.mmethod.value : null, date)) {
        toast('Con esa tarjeta el gasto ya va a la deuda: no lo descuentes otra vez', true);
        return;
      }
    }
    setBusy(form, true);
    var file = form.elements.mreceipt && form.elements.mreceipt.files && form.elements.mreceipt.files[0];
    var req = editId
      ? sb.from('account_movements').update(payload).eq('id', editId).select('id').single()
      : sb.from('account_movements').insert(payload).select('id').single();
    // Gasto extra descontado de una deuda: su aportación se crea o se actualiza con él.
    if (kind === 'salida') {
      req = req.then(function (r) {
        if (r.error) return r;
        return syncMovementDebtPayment(editId || r.data.id, form, cents, date).then(function (s) {
          if (s && s.error) throw s.error;
          return r;
        });
      });
    }
    req.then(function (r) {
      if (r.error && S.privForOther && /row-level security|policy|0 rows|multiple \(or no\) rows/i.test(errMsg(r.error))) {
        throw new Error('Para apuntar un gasto privado a nombre de ' + memberName(payload.member_id) + ' falta ejecutar el SQL 50 en Supabase.');
      }
      if (r.error) throw r.error;
      if (!file) return r;
      // Foto del ticket: se sube al bucket "tickets" y se enlaza al movimiento.
      var ext = (file.name && file.name.split('.').pop()) || 'jpg';
      var path = S.householdId + '/' + r.data.id + '.' + ext.toLowerCase();
      return sb.storage.from('tickets').upload(path, file, { upsert: true, contentType: file.type || 'image/jpeg' })
        .then(function (up) {
          if (up.error) throw up.error;
          return sb.from('account_movements').update({ receipt_path: path }).eq('id', r.data.id);
        });
    }).then(function (r) {
      if (r && r.error) throw r.error;
      S.movementKind = null;
      S.movementEditId = null;
      toast(editId ? 'Cambios guardados' : (kind === 'salida' ? 'Gasto extra registrado' : kind === 'retirada' ? 'Salida registrada' : 'Ingreso registrado'));
      return loadAll();
    }).then(function () {
      renderAll();
      if (S.sheetEditId) {
        S.sheetEditId = null;
        renderTab();
        openSheet(true);
        return;
      }
      setTab(kind === 'salida' ? 'gastos' : 'balance');
    }).catch(function (e) { failForm(form, e); });
  }

  function deleteMovement(id) {
    var linked = (S.debtPayments || []).some(function (p) { return p.movement_id === id; });
    if (!window.confirm('¿Borrar este movimiento?' + (linked ? ' También se quitará su aportación a la deuda.' : ''))) return;
    sb.from('account_movements').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      return loadAll();
    }).then(function () {
      renderAll();
      if (S.sheetEditId) { S.sheetEditId = null; renderTab(); openSheet(true); return; }
      setTab(S.tab);
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function saveDebt(form) {
    var name = form.elements.dname.value.trim();
    if (!name) { toast('Pon un nombre a la partida', true); return; }
    var total = GF.parseEuros(form.elements.dtotal.value);
    if (total === null || total <= 0) { toast('Importe total no válido', true); return; }
    var inst = parseInt(form.elements.dinst.value, 10);
    if (!(inst >= 1 && inst <= 120)) { toast('Número de cuotas entre 1 y 120', true); return; }
    var start = form.elements.dstart.value;
    if (!/^\d{4}-\d{2}$/.test(start)) { toast('Mes de inicio no válido', true); return; }
    var method = form.elements.dmethod.value.trim();
    var payload = {
      name: name,
      total_cents: total,
      installments: inst,
      start_month: start,
      assigned_to: form.elements.dassigned.value || null,
      paid_by: form.elements.dpaidby.value || null,
      payment_method: method || null
    };
    setBusy(form, true);
    var req;
    if (S.editingDebtId) {
      req = sb.from('debts').update(payload).eq('id', S.editingDebtId);
    } else {
      payload.household_id = S.householdId;
      payload.created_by = meId();
      req = sb.from('debts').insert(payload);
    }
    req.then(function (r) {
      if (r.error) throw r.error;
      S.editingDebtId = null;
      S.debtAddOpen = false;
      toast('Deuda guardada');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('deudas');
    }).catch(function (e) { failForm(form, e); });
  }

  function deleteDebt(id) {
    if (!window.confirm('¿Borrar esta deuda y sus pagos?')) return;
    sb.from('debts').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      S.editingDebtId = null;
      S.payDebtId = null;
      toast('Deuda borrada');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('deudas');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function saveDebtPayment(form) {
    var cents = GF.parseEuros(form.elements.pamount.value);
    if (cents === null || cents <= 0) { toast('Importe no válido', true); return; }
    var date = form.elements.pdate.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha no válida', true); return; }
    var debtId = form.elements.pdebt.value;
    var d = S.debts.filter(function (x) { return x.id === debtId; })[0];
    if (!d) return;
    var prev = form.elements.pkind.value === 'prev';
    var rem = debtSums(d).rem;
    if (!prev && cents > rem) { toast('Solo quedan ' + GF.formatCents(rem) + ' por saldar', true); return; }
    var who = form.elements.ppaidby.value || null; // vacío = cuenta común
    var led = debtLedgerRow(d, who, cents, date);
    if (prev) {
      if (!who) { toast('Elige qué persona lo pagó. Lo que pagó la cuenta común no se reparte', true); return; }
      if (!led) { toast('Esta deuda es solo de quien la pagó: no hay nada que repartir', true); return; }
      led.origin = d.name + PREV_MARK + GF.formatCents(cents);
      setBusy(form, true);
      sb.from('debt_ledger').insert(led).then(function (r) {
        if (r.error) throw r.error;
        toast('Guardado: ' + memberName(led.debtor_id) + ' debe ' + GF.formatCents(led.amount_cents) + ' a ' + memberName(who));
        return loadAll();
      }).then(function () {
        renderAll();
        setTab('deudas');
      }).catch(function (e) { failForm(form, e); });
      return;
    }
    setBusy(form, true);
    // Con la casilla, también se apunta un gasto extra: si paga una persona, es 100 % suyo (la diferencia ya se recoge aparte).
    var alsoGasto = !!(form.elements.pmovement && form.elements.pmovement.checked);
    var movId = null;
    var firstStep = alsoGasto
      ? sb.from('account_movements').insert(Object.assign({
          household_id: S.householdId, kind: 'salida', amount_cents: cents, movement_date: date,
          member_id: who, description: d.name + ' · aportación', category: 'Otros',
          payment_method: form.elements.pmethod.value || null, created_by: meId()
        }, (function () { var p = {}; applySplit(p, who ? '100|' + who : '50|', S.movements); return p; })()))
        .select('id').single().then(function (m) { if (m.error) throw m.error; movId = m.data.id; })
      : Promise.resolve();
    firstStep.then(function () {
      return sb.from('debt_payments').insert({
        household_id: S.householdId,
        debt_id: debtId,
        amount_cents: cents,
        paid_on: date,
        paid_by: who,
        payment_method: form.elements.pmethod.value || null,
        movement_id: movId,
        created_by: meId()
      });
    }).then(function (r) {
      if (r.error) throw r.error;
      toast(alsoGasto ? 'Aportación guardada y apuntada como gasto extra' : 'Aportación guardada');
      if (!led) return null;
      return sb.from('debt_ledger').insert(led).then(function (r2) {
        if (r2.error) toast('Aportación guardada, pero no la diferencia entre vosotros: ' + errMsg(r2.error), true);
      });
    }).then(loadAll).then(function () {
      renderAll();
      setTab('deudas');
    }).catch(function (e) { failForm(form, e); });
  }

  function deleteDebtPayment(id) {
    var x = S.debtPayments.filter(function (y) { return y.id === id; })[0];
    if (!x) return;
    // La diferencia que creó esta aportación, si sigue pendiente, se cierra con ella.
    var led = debtLedgerRow(S.debts.filter(function (y) { return y.id === x.debt_id; })[0], x.paid_by, x.amount_cents, x.paid_on);
    var open = led ? S.debtLedger.filter(function (l) {
      return !l.settled_on && l.debt_id === led.debt_id && l.creditor_id === led.creditor_id && l.debtor_id === led.debtor_id &&
        l.amount_cents === led.amount_cents && l.origin_date === led.origin_date && / · aportación$/.test(l.origin);
    })[0] : null;
    var linkedMov = x.movement_id || null;
    if (!window.confirm('¿Borrar esta aportación de ' + GF.formatCents(x.amount_cents) + '?' +
      (linkedMov ? ' También se borrará el gasto extra que la apuntó.' : ''))) return;
    sb.from('debt_payments').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      toast('Aportación borrada');
      return Promise.resolve(linkedMov ? sb.from('account_movements').delete().eq('id', linkedMov) : null).then(function (m) {
        if (m && m.error) throw m.error;
        if (!open) return null;
        return voidLedger(open).then(function (r2) {
          if (r2.error) toast('Aportación borrada, pero no la diferencia entre vosotros: ' + errMsg(r2.error), true);
        });
      });
    }).then(loadAll).then(function () {
      renderAll();
      setTab('deudas');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // ---------- agenda (Google Calendar, solo lectura) ----------
  var GCAL_KEY = 'gf_gcal';
  // Lectura de la agenda y creación de eventos (botón "Enviar a Google Calendar").
  var GCAL_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events';

  // Google da un permiso de ~1 hora (access token). Se guarda en este navegador con su caducidad.
  // Además, al conectar, Google da un permiso largo (refresh token) que se guarda en el servidor
  // (función "google-calendar" de Supabase). Con él se pide un permiso nuevo cada hora sin molestar.
  var GCAL_LINK_KEY = 'gf_gcal_link';       // '1' = hay conexión larga guardada en el servidor
  var GCAL_PENDING_KEY = 'gf_gcal_pending'; // hora en que se pulsó "Conectar" (para leer la respuesta de Google)

  function gcalSave(token, secs) {
    var life = (secs || 3600) - 300; // 5 minutos de margen
    try {
      localStorage.setItem(GCAL_KEY, JSON.stringify({ token: token, exp: Date.now() + life * 1000 }));
    } catch (e) { /* almacenamiento no disponible */ }
  }

  function gcalClear() {
    try { localStorage.removeItem(GCAL_KEY); } catch (e) { /* ignorar */ }
  }

  function gcalToken() {
    try {
      var raw = localStorage.getItem(GCAL_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      return o.exp > Date.now() ? o.token : null;
    } catch (e) { return null; }
  }

  function gcalLinked() {
    try { return localStorage.getItem(GCAL_LINK_KEY) === '1'; } catch (e) { return false; }
  }
  function gcalSetLinked(on) {
    try {
      if (on) localStorage.setItem(GCAL_LINK_KEY, '1'); else localStorage.removeItem(GCAL_LINK_KEY);
    } catch (e) { /* ignorar */ }
  }

  // Conectado = hay permiso de 1 hora válido o se puede pedir uno nuevo al servidor.
  function gcalConnected() { return !!gcalToken() || gcalLinked(); }

  // Pide al servidor un permiso nuevo de 1 hora. Devuelve el token o null.
  var gcalRefreshing = null;
  function gcalRefresh() {
    if (!gcalLinked()) return Promise.resolve(null);
    if (gcalRefreshing) return gcalRefreshing;
    gcalRefreshing = sb.functions.invoke('google-calendar', { body: {} }).then(function (r) {
      if (!r.error && r.data && r.data.access_token) {
        gcalSave(r.data.access_token, r.data.expires_in);
        return r.data.access_token;
      }
      var ctx = r.error && r.error.context;
      if (ctx && ctx.json) {
        return ctx.json().then(function (j) {
          if (j && j.error === 'reconectar') gcalSetLinked(false);
          return null;
        }, function () { return null; });
      }
      return null;
    }).catch(function () { return null; }).then(function (t) {
      gcalRefreshing = null;
      return t;
    });
    return gcalRefreshing;
  }

  function gcalEnsureToken() {
    var t = gcalToken();
    return t ? Promise.resolve(t) : gcalRefresh();
  }

  // Al volver de Google tras pulsar "Conectar": guarda el permiso de 1 hora y manda el largo al servidor.
  // Solo se hace justo después de conectar: la sesión guardada conserva tokens viejos de Google.
  // Si ya se conectó antes de existir la función del servidor, se aprovecha el permiso largo que haya en la sesión.
  function gcalAfterLogin(session) {
    if (!session) return;
    var pending = 0;
    try { pending = parseInt(localStorage.getItem(GCAL_PENDING_KEY) || '0', 10); } catch (e) { /* ignorar */ }
    var fresh = pending && Date.now() - pending < 15 * 60 * 1000 && session.provider_token;
    if (fresh) {
      try { localStorage.removeItem(GCAL_PENDING_KEY); } catch (e) { /* ignorar */ }
      gcalSave(session.provider_token, 3600);
    }
    if (!session.provider_refresh_token || (!fresh && gcalLinked())) return;
    sb.functions.invoke('google-calendar', { body: { refresh_token: session.provider_refresh_token } }).then(function (r) {
      gcalSetLinked(!r.error && r.data && r.data.ok);
      if (gcalLinked() && S.tab === 'agenda') renderAgenda();
    }).catch(function () { /* sin función en el servidor: se conecta solo por 1 hora */ });
  }

  function connectCalendar() {
    try { localStorage.setItem(GCAL_PENDING_KEY, String(Date.now())); } catch (e) { /* ignorar */ }
    sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        scopes: GCAL_SCOPE,
        redirectTo: window.location.href.split('#')[0],
        // offline + consent: Google entrega el permiso largo (refresh token).
        queryParams: { access_type: 'offline', prompt: 'consent' }
      }
    }).then(function (r) {
      if (r.error) throw r.error;
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // fetch a Google con el permiso; si Google dice que caducó (401), pide otro y reintenta una vez.
  function gcalAuthFetch(url, opts, retried) {
    return gcalEnsureToken().then(function (token) {
      if (!token) throw new Error('Vuelve a conectar el calendario');
      opts = opts || {};
      var headers = Object.assign({}, opts.headers || {}, { Authorization: 'Bearer ' + token });
      return fetch(url, Object.assign({}, opts, { headers: headers })).then(function (res) {
        if (res.status === 401 && !retried) {
          gcalClear();
          return gcalAuthFetch(url, opts, true);
        }
        if (res.status === 401) gcalClear();
        return res;
      });
    });
  }

  function gcalGet(url) {
    return gcalAuthFetch(url).then(function (res) {
      if (res.status === 401) throw new Error('Vuelve a conectar el calendario');
      if (res.status === 403) throw new Error('Falta un permiso de Google: pulsa Reconectar');
      if (!res.ok) throw new Error('Google Calendar respondió con error ' + res.status);
      return res.json();
    });
  }

  // Lee de Google los eventos entre dos fechas, de todos los calendarios visibles.
  function gcalFetchRange(min, max) {
    return gcalGet('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader')
      .then(function (list) {
        var cals = (list.items || []).filter(function (c) { return c.selected !== false; });
        return Promise.all(cals.map(function (c) {
          var url = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(c.id) +
            '/events?singleEvents=true&orderBy=startTime&maxResults=250' +
            '&timeMin=' + encodeURIComponent(min.toISOString()) +
            '&timeMax=' + encodeURIComponent(max.toISOString());
          return gcalGet(url).then(function (ev) {
            return (ev.items || []).map(function (it) {
              return {
                id: it.id,
                title: it.summary || '(sin título)',
                location: it.location || '',
                calendar: c.summary || '',
                color: c.backgroundColor || '',
                allDay: !!(it.start && it.start.date && !it.start.dateTime),
                start: it.start && (it.start.dateTime || it.start.date),
                end: it.end && (it.end.dateTime || it.end.date)
              };
            });
          });
        }));
      })
      .then(function (groups) {
        var all = [];
        groups.forEach(function (g) { all = all.concat(g); });
        all.sort(function (x, y) { return new Date(x.start) - new Date(y.start); });
        return all;
      });
  }

  function loadAgenda() {
    if (!gcalConnected()) { S.agenda = null; S.agendaError = ''; renderAgenda(); return; }
    S.agendaError = '';
    var now = new Date();
    var max = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    gcalFetchRange(now, max)
      .then(function (all) {
        S.agenda = all;
        renderAgenda();
      })
      .catch(function (e) {
        S.agenda = null;
        S.agendaError = errMsg(e);
        renderAgenda();
      });
  }

  // Vista de mes: eventos de cada mes ya leídos ('2026-12' -> lista).
  S.gcalMonths = {};
  function gcalMonth() { return S.gcalMonth || currentMonth(); }
  function shiftMonth(ym, n) {
    var p = ym.split('-'), d = new Date(+p[0], +p[1] - 1 + n, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }

  function loadGcalMonth(ym) {
    if (!gcalConnected()) return;
    S.gcalMonths[ym] = 'loading';
    var p = ym.split('-');
    // Se pide una semana de margen por cada lado para rellenar la cuadrícula.
    var min = new Date(+p[0], +p[1] - 1, 1 - 7);
    var max = new Date(+p[0], +p[1], 1 + 7);
    gcalFetchRange(min, max)
      .then(function (all) { S.gcalMonths[ym] = all; })
      .catch(function (e) { S.gcalMonths[ym] = { error: errMsg(e) }; })
      .then(function () {
        // En Diaria no se repinta si hay un formulario abierto, para no perder lo escrito.
        var busy = agendaView() === 'dia' && (S.agendaEdit || S.gcalCopy);
        if (S.tab === 'agenda' && agendaView() !== 'semana' && !busy) renderAgenda();
      });
  }

  // Días (AAAA-MM-DD) que ocupa un evento; los de varios días se marcan en todos.
  function eventDays(ev) {
    var first = agendaDay(ev), last = first;
    if (ev.end) {
      if (ev.allDay) last = addDays(ev.end.slice(0, 10), -1);
      else {
        var e = new Date(new Date(ev.end).getTime() - 1);
        last = isoOf(e);
      }
    }
    if (last < first) last = first;
    var out = [], d = first, n = 0;
    while (d <= last && n < 62) { out.push(d); d = addDays(d, 1); n++; }
    return out;
  }

  // Eventos pintados en pantalla, para poder copiarlos a la agenda semanal.
  S.gcalIdx = {};
  function gcalEventHtml(ev, day) {
    var hour = '';
    if (!ev.allDay) {
      var d = new Date(ev.start);
      hour = pad(d.getHours()) + ':' + pad(d.getMinutes());
    }
    var key = ev.calendar + '|' + ev.id;
    S.gcalIdx[key] = ev;
    var canCopy = !isKids() && !S.agendaMissing;
    var open = canCopy && S.gcalCopy && S.gcalCopy.key === key && S.gcalCopy.day === day;
    return '<div class="item"><div class="item-main">' +
      '<div class="item-title">' + (hour ? esc(hour) + ' · ' : '') + esc(ev.title) + '</div>' +
      '<div class="item-sub">' + esc(ev.calendar) + (ev.location ? ' · ' + esc(ev.location) : '') + '</div>' +
      '</div>' + (canCopy && !open ? '<button type="button" class="btn mini" data-action="gcal-copy" data-key="' + esc(key) +
        '" data-date="' + esc(day) + '">A mi semana</button>' : '') + '</div>' +
      (open ? gcalCopyFormHtml(ev, day) : '');
  }

  // Formulario para copiar un evento de Google a una casilla de la agenda semanal.
  function gcalCopyFormHtml(ev, day) {
    var days = eventDays(ev);
    var opts = '';
    agendaBlocks().forEach(function (b) {
      for (var line = 1; line <= b.lines; line++) {
        var row = agendaRow(b.key, line);
        var name = b.key === 'extras' ? (row && row.label ? row.label : 'Padres · línea ' + line)
          : b.name + (row && row.label ? ' (' + row.label + ')' : (b.lines > 1 ? ' · línea ' + line : ''));
        var now = cellText(b, row, day).text;
        opts += '<option value="' + esc(b.key + '|' + line) + '">' + esc(name + (now ? ' · ahora: ' + now : '')) + '</option>';
      }
    });
    opts += '<option value="event">Viajes y salidas (días enteros)</option>';
    var t = '';
    if (!ev.allDay) {
      var a = new Date(ev.start), z = ev.end ? new Date(ev.end) : null;
      t = fmtHM(a.getHours(), a.getMinutes());
      if (z && isoOf(z) === isoOf(a)) t += ' a ' + fmtHM(z.getHours(), z.getMinutes());
    }
    var note = ev.title.slice(0, 30);
    var text = t ? t + ' (' + note + ')' : note;
    return '<form id="gcal-copy-form" class="card form compact">' +
      '<h2>Copiar a la agenda semanal</h2>' +
      '<label>Día<input name="gday" type="date" required value="' + esc(day) + '"></label>' +
      '<label>¿En qué línea?<select name="grow">' + opts + '</select></label>' +
      '<p class="muted">Si esa casilla ya tiene algo ese día, se sustituye por esto.</p>' +
      dayPickerHtml('g', 'Lo que se verá en la casilla', text) +
      '<label>Hasta (solo para Viajes y salidas)<input name="gend" type="date" value="' + esc(days[days.length - 1]) + '"></label>' +
      '<div class="item-actions"><button type="submit" class="btn primary">Copiar</button>' +
      '<button type="button" class="btn" data-action="gcal-copy-cancel">Cancelar</button></div></form>';
  }

  function saveGcalCopy(form) {
    var day = form.elements.gday.value;
    var target = form.elements.grow.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) { toast('Fecha no válida', true); return; }
    var done = function () { S.gcalCopy = null; };
    if (target === 'event') {
      var end = form.elements.gend.value || day;
      if (end < day) end = day;
      setBusy(form, true);
      sb.from('agenda_events').insert({
        household_id: S.householdId, kind: 'salida', who: 'Todos',
        title: form.elements.gnote.value.trim(), start_date: day, end_date: end, created_by: meId()
      }).then(function (r) {
        if (r.error) throw r.error;
        done();
        return afterAgendaSave('Copiado a tu agenda semanal');
      }).catch(function (e) { failForm(form, e); });
      return;
    }
    var text = readDayPicker(form, 'g');
    if (!text) { toast('Escribe una hora o una nota', true); return; }
    done();
    saveAgendaCell(target, day, text, form, 'Copiado a tu agenda semanal');
  }

  // Eventos de la app por día (AAAA-MM-DD -> lista) entre dos fechas.
  // Los cumpleaños se repiten cada año el mismo día; el resto ocupa de "desde" a "hasta".
  function appEventsByDay(from, to) {
    var out = {};
    (S.agendaEvents || []).forEach(function (e) {
      if (e.kind === 'cumple') {
        for (var y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) {
          var bd = y + '-' + e.start_date.slice(5, 10);
          if (bd >= from && bd <= to) (out[bd] = out[bd] || []).push(e);
        }
        return;
      }
      var d = e.start_date > from ? e.start_date : from;
      var last = e.end_date < to ? e.end_date : to;
      for (var n = 0; d <= last && n < 62; d = addDays(d, 1), n++) (out[d] = out[d] || []).push(e);
    });
    // Lo apuntado en una casilla de la agenda semanal para un día concreto, si lleva texto
    // (p. ej. "Nochebuena" o "17:30 (dentista)"). Las casillas con solo horas son horarios y no salen.
    var kids = {};
    (S.children || []).forEach(function (c) { kids[c.id] = c.name; });
    var rows = {};
    (S.agendaRows || []).forEach(function (r) { rows[r.id] = r; });
    (S.agendaCells || []).forEach(function (c) {
      var day = c.cell_date;
      if (!day || day < from || day > to || !rows[c.row_id]) return;
      var note = parseDayText(c.text).note.replace(/^\((.*)\)$/, '$1').trim();
      if (!note) return;
      var r = rows[c.row_id];
      (out[day] = out[day] || []).push({ cell: true, kind: 'nota', who: r.child_id ? (kids[r.child_id] || '') : '', title: note, text: c.text });
    });
    return out;
  }

  function appEventItemHtml(e) {
    if (e.cell) {
      return '<div class="item"><div class="item-main"><div class="item-title">' + esc(eventLabel(e)) + '</div>' +
        '<div class="item-sub">Agenda semanal · ' + esc(e.text) + '</div></div></div>';
    }
    var when = e.kind === 'cumple' ? 'Cada año'
      : fmtDate(e.start_date) + (e.end_date !== e.start_date ? ' a ' + fmtDate(e.end_date) : '');
    return '<div class="item"><div class="item-main"><div class="item-title">' + esc(eventLabel(e)) + '</div>' +
      '<div class="item-sub">' + esc(EVENT_KINDS[e.kind] || 'Evento') + ' · ' + when + '</div></div>' +
      (isKids() ? '' : trashBtnHtml('agenda-delete-event', e.id)) + '</div>';
  }

  // Vista mensual: eventos, citas, festivos y cumpleaños de la app (sin horarios),
  // y, si Google Calendar está conectado, también sus eventos de ese mes.
  function agendaMonthHtml() {
    var ym = gcalMonth();
    var label = monthLabel(ym);
    var html = '<div class="month-nav"><button type="button" class="btn" data-action="gcal-month-prev">‹ Anterior</button>' +
      '<b>' + esc(label.charAt(0).toUpperCase() + label.slice(1)) + '</b>' +
      '<button type="button" class="btn" data-action="gcal-month-next">Siguiente ›</button></div>';
    if (ym !== currentMonth()) {
      html += '<div class="item-actions"><button type="button" class="btn" data-action="gcal-month-today">Hoy</button></div>';
    }
    var google = gcalConnected();
    var data = null;
    if (google) {
      data = S.gcalMonths[ym];
      if (data === undefined) { loadGcalMonth(ym); data = 'loading'; }
      if (data && data.error) html += '<div class="card"><p>Google Calendar: ' + esc(data.error) + '</p></div>';
    }
    var today = todayIso();
    var start = mondayOf(ym + '-01');
    var lastOfMonth = addDays(shiftMonth(ym, 1) + '-01', -1);
    var end = addDays(mondayOf(lastOfMonth), 6);
    var appByDay = appEventsByDay(start, end);
    var gByDay = {};
    (Array.isArray(data) ? data : []).forEach(function (ev) {
      eventDays(ev).forEach(function (d) { (gByDay[d] = gByDay[d] || []).push(ev); });
    });
    var sel = S.gcalDay && S.gcalDay.slice(0, 7) === ym ? S.gcalDay : (today.slice(0, 7) === ym ? today : null);
    html += '<div class="mcal">';
    ['L', 'M', 'X', 'J', 'V', 'S', 'D'].forEach(function (w) { html += '<div class="mcal-wd">' + w + '</div>'; });
    for (var d = start; d <= end; d = addDays(d, 1)) {
      var mine = appByDay[d] || [], gl = gByDay[d] || [];
      var total = mine.length + gl.length;
      var cls = 'mcal-day';
      if (d.slice(0, 7) !== ym) cls += ' out';
      if (d === today) cls += ' today';
      if (d === sel) cls += ' sel';
      if (total) cls += ' has';
      if (mine.some(function (e) { return e.kind === 'festivo'; })) cls += ' fest';
      var chips = '', shown = 0;
      mine.forEach(function (e) {
        if (shown++ < 3) chips += '<span class="mcal-chip app k-' + esc(e.kind) + '">' + esc(eventLabel(e)) + '</span>';
      });
      gl.forEach(function (ev) {
        if (shown++ < 3) chips += '<span class="mcal-chip g"' + (ev.color ? ' style="border-left-color:' + esc(ev.color) + '"' : '') + '>' + esc(ev.title) + '</span>';
      });
      if (total > 3) chips += '<span class="mcal-more">+' + (total - 3) + ' más</span>';
      var dots = (mine.length ? '<i class="app"></i>' : '') + (gl.length ? '<i class="g"></i>' : '');
      html += '<button type="button" class="' + cls + '" data-action="gcal-day" data-date="' + d + '"' +
        ' aria-label="' + esc(fmtDate(d)) + (total ? ', ' + total + (total === 1 ? ' evento' : ' eventos') : '') + '">' +
        '<span class="mcal-num">' + parseInt(d.slice(8, 10), 10) + '</span>' +
        (dots ? '<span class="mcal-dots">' + dots + '</span>' : '') +
        '<span class="mcal-chips">' + chips + '</span></button>';
    }
    html += '</div>';
    html += '<p class="mcal-legend muted"><span><i class="app"></i> Mi agenda</span>' +
      (google ? '<span><i class="g"></i> Google Calendar</span>' : '') + '</p>';
    if (google && data === 'loading') html += '<p class="muted">Cargando eventos de Google…</p>';
    if (sel) {
      var dayApp = appByDay[sel] || [], dayG = gByDay[sel] || [];
      html += '<h3>' + fmtDate(sel) + '</h3>';
      if (!dayApp.length && !dayG.length) html += '<p class="empty">No hay eventos este día.</p>';
      dayApp.forEach(function (e) { html += appEventItemHtml(e); });
      dayG.forEach(function (ev) { html += gcalEventHtml(ev, sel); });
    } else {
      html += '<p class="muted">Pulsa un día para abrirlo.</p>';
    }
    if (!isKids() && !S.agendaMissing) {
      html += '<div class="item-actions"><button type="button" class="btn primary" data-action="agenda-new-event"' +
        (sel ? ' data-date="' + sel + '"' : '') + '>+ Evento, cita, festivo o cumpleaños</button></div>';
      if (S.agendaEdit && S.agendaEdit.type === 'event') html += agendaEditorHtml();
    }
    return html;
  }

  function agendaDay(ev) {
    if (ev.allDay) return ev.start;
    var d = new Date(ev.start);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  // Conexión con Google Calendar: va debajo del calendario mensual, como opción aparte.
  function gcalSectionHtml() {
    var html = '<div class="card gcal-section"><h2>Google Calendar</h2>';
    if (!gcalConnected()) {
      return html + '<p class="muted">Conéctalo para ver también tus eventos de Google en el calendario mensual de arriba.</p>' +
        '<button type="button" class="btn primary block" data-action="connect-calendar">Conectar calendario</button></div>';
    }
    html += '<p class="muted">Conectado. Sus eventos salen arriba junto a los de la app.</p>' +
      '<div class="item-actions"><button type="button" class="btn primary" data-action="refresh-agenda">Actualizar</button>' +
      '<button type="button" class="btn" data-action="connect-calendar">Reconectar</button>' +
      '<button type="button" class="btn" data-action="gcal-list-toggle">' + (S.gcalListOpen ? 'Ocultar próximos 30 días' : 'Ver próximos 30 días') + '</button></div>';
    if (!S.gcalListOpen) return html + '</div>';
    if (S.agendaError) html += '<p>' + esc(S.agendaError) + '</p>';
    if (S.agenda === null && !S.agendaError) {
      loadAgenda();
      return html + '<p class="muted">Cargando eventos…</p></div>';
    }
    if (S.agenda && !S.agenda.length) html += '<p class="empty">No hay eventos en los próximos 30 días.</p>';
    var lastDay = '';
    (S.agenda || []).forEach(function (ev) {
      var day = agendaDay(ev);
      if (day !== lastDay) { html += '<h3>' + fmtDate(day) + '</h3>'; lastDay = day; }
      html += gcalEventHtml(ev, day);
    });
    return html + '</div>';
  }

  function renderMonthAgenda() {
    var html = agendaSwitchHtml();
    if (S.agendaMissing) {
      html += '<div class="card"><p>Para ver tus eventos en el calendario falta ejecutar en Supabase el archivo <b>supabase/22_fecha_pago_y_agenda_semanal.sql</b>.</p></div>';
    }
    $('agenda-content').innerHTML = html + agendaMonthHtml() + gcalSectionHtml();
  }

  // ---------- agenda semanal (como el calendario de la nevera) ----------
  var DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  // "cita" y "cumple" necesitan el SQL 44. Los cumpleaños se repiten cada año.
  var EVENT_KINDS = { otro: 'Evento', cita: 'Cita', festivo: 'Festivo', cumple: 'Cumpleaños', viaje: 'Viaje', salida: 'Salida' };
  var EVENT_ICON = { festivo: '★', viaje: '✈', salida: '➜', otro: '•', cita: '◷', cumple: '🎂' };

  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dateOf(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  function addDays(iso, n) { var d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); }
  function weekdayOf(iso) { var w = dateOf(iso).getDay(); return w === 0 ? 7 : w; } // 1 = lunes
  function mondayOf(iso) { return addDays(iso, 1 - weekdayOf(iso)); }
  function weekStart() { return S.weekStart || mondayOf(todayIso()); }

  function agendaView() {
    if (isKids()) return 'semana';
    if (S.agendaView) return S.agendaView;
    // "google" era el nombre antiguo de la vista que ahora es "Mensual".
    try {
      var saved = localStorage.getItem('gf_agenda_view') || 'semana';
      return saved === 'semana' || saved === 'dia' ? saved : 'mes';
    } catch (e) { return 'semana'; }
  }

  function agendaSwitchHtml() {
    if (isKids()) return '';
    var v = agendaView();
    return '<div class="shop-view">' +
      '<button type="button" class="btn' + (v === 'dia' ? ' primary' : '') + '" data-action="agenda-view" data-view="dia">Diaria</button>' +
      '<button type="button" class="btn' + (v === 'semana' ? ' primary' : '') + '" data-action="agenda-view" data-view="semana">Semanal</button>' +
      '<button type="button" class="btn' + (v === 'mes' ? ' primary' : '') + '" data-action="agenda-view" data-view="mes">Mensual</button></div>';
  }

  // ---------- Tareas (antes To-Do): tercer desplegable de Listas, tras Supermercado y Extras (SQL 43) ----------
  // Funciona como la lista de la compra: añadir, marcar hecho con el check, editar con el lápiz y borrar con la papelera.
  // Lo hecho pasa al desplegable Histórico; desmarcarlo allí lo devuelve a pendientes.
  var TODO_TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
  var TODO_PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/></svg>';

  function todoPending() { return (S.todoItems || []).filter(function (x) { return !x.done; }); }
  function todoRowHtml(x) {
    if (S.todoEditId === x.id) {
      return '<form id="todo-edit-form" class="todo-edit" data-id="' + esc(x.id) + '">' +
        '<input name="tname" maxlength="120" required value="' + esc(x.name) + '" aria-label="Tarea">' +
        '<button type="submit" class="btn primary">Guardar</button>' +
        '<button type="button" class="btn" data-action="todo-cancel-edit">Cancelar</button></form>';
    }
    return '<div class="todo-row' + (x.done ? ' is-done' : '') + '">' +
      '<button type="button" class="todo-check" data-action="todo-toggle" data-id="' + esc(x.id) + '" role="checkbox" aria-checked="' + (x.done ? 'true' : 'false') + '" ' +
      'aria-label="' + (x.done ? 'Marcar como pendiente' : 'Marcar como hecha') + '" title="' + (x.done ? 'Volver a pendiente' : 'Hecha') + '">' + (x.done ? '✓' : '') + '</button>' +
      '<div class="todo-name" data-todo-row="' + esc(x.id) + '"><div class="item-title">' + esc(x.name) + '</div>' +
      (x.done && x.done_on ? '<div class="item-sub">Hecha el ' + fmtDate(x.done_on) + '</div>' : '') + '</div>' +
      '<button type="button" class="icon-btn" data-action="todo-edit" data-id="' + esc(x.id) + '" aria-label="Editar" title="Editar">' + TODO_PENCIL + '</button>' +
      '<button type="button" class="icon-btn" data-action="todo-delete" data-id="' + esc(x.id) + '" aria-label="Borrar" title="Borrar">' + TODO_TRASH + '</button>' +
      '</div>';
  }

  function todoBlockHtml() {
    var pend = todoPending();
    var done = (S.todoItems || []).filter(function (x) { return x.done; })
      .sort(function (a, b) { return String(b.done_on || '').localeCompare(String(a.done_on || '')) || String(b.created_at).localeCompare(String(a.created_at)); });
    var open = !!S.todoOpen;
    var html = '<div id="todo-block" class="todo-block' + (open ? ' is-open' : '') + '">' +
      '<button type="button" class="todo-head" data-action="todo-fold" aria-expanded="' + open + '">' +
      '<span>TAREAS</span><span class="todo-head-r">' +
      (pend.length ? pend.length + (pend.length === 1 ? ' pendiente' : ' pendientes') : 'Nada pendiente') +
      ' <span class="todo-arrow">' + (open ? '▾' : '▸') + '</span></span></button>';
    if (!open) return html + '</div>';
    html += '<div class="todo-body">';
    if (S.todoMissing) {
      return html + '<p>Para usar Tareas falta ejecutar en Supabase el archivo <b>supabase/43_todo_semanal.sql</b>.</p></div></div>';
    }
    html += '<form id="todo-add-form" class="todo-add">' +
      '<input name="tname" maxlength="120" placeholder="Añadir tarea (ej: llevar a Santi a patinar)" aria-label="Nueva tarea" autocomplete="off">' +
      '<button type="submit" class="btn primary">Añadir</button></form>';
    if (!pend.length) html += '<p class="empty">No hay nada pendiente. 🎉</p>';
    pend.forEach(function (x) { html += todoRowHtml(x); });
    var hOpen = !!S.todoHistOpen;
    html += '<button type="button" class="todo-hist-head" data-action="todo-hist" aria-expanded="' + hOpen + '">' +
      '<span>Histórico (' + done.length + (done.length === 1 ? ' hecha' : ' hechas') + ')</span>' +
      '<span class="todo-arrow">' + (hOpen ? '▾' : '▸') + '</span></button>';
    if (hOpen) {
      if (!done.length) html += '<p class="empty">Todavía no hay tareas hechas.</p>';
      done.forEach(function (x) { html += todoRowHtml(x); });
    }
    return html + '</div></div>';
  }

  // Solo se vuelve a leer la tabla del To-Do y se repintan las listas (sin perder la posición).
  function refreshTodos() {
    return sb.from('todo_items').select('*').eq('household_id', S.householdId).order('created_at', { ascending: true })
      .then(function (r) {
        if (r.error) throw r.error;
        S.todoMissing = false;
        S.todoItems = r.data || [];
        renderListas();
      });
  }

  function addTodo(form) {
    var name = form.elements.tname.value.trim();
    if (!name) { toast('Escribe qué hay que hacer', true); return; }
    setBusy(form, true);
    sb.from('todo_items').insert({ household_id: S.householdId, name: name, created_by: meId() }).then(function (r) {
      if (r.error) throw r.error;
      return refreshTodos();
    }).then(function () {
      var inp = document.querySelector('#todo-add-form input');
      if (inp) inp.focus();
    }).catch(function (e) { failForm(form, e); });
  }

  function saveTodoEdit(form) {
    var name = form.elements.tname.value.trim();
    if (!name) { toast('Escribe la tarea', true); return; }
    setBusy(form, true);
    sb.from('todo_items').update({ name: name }).eq('id', form.getAttribute('data-id')).then(function (r) {
      if (r.error) throw r.error;
      S.todoEditId = null;
      return refreshTodos();
    }).catch(function (e) { failForm(form, e); });
  }

  function toggleTodo(id) {
    var item = null;
    (S.todoItems || []).forEach(function (x) { if (x.id === id) item = x; });
    if (!item) return;
    sb.from('todo_items').update({ done: !item.done, done_on: item.done ? null : todayIso() }).eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      if (!item.done) toast('Hecha: pasa al histórico');
      return refreshTodos();
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function deleteTodo(id) {
    if (!window.confirm('¿Borrar esta tarea?')) return;
    sb.from('todo_items').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      if (S.todoEditId === id) S.todoEditId = null;
      return refreshTodos();
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // Bloques de filas: 3 líneas por hijo y 2 de Extras (Diego, Florencia).
  // El número de líneas de cada bloque se elige en Ajustes > Agenda (SQL 30).
  var AGENDA_MAX_LINES = 8;
  function agendaLines(key) {
    var cfg = (S.household && S.household.agenda_lines) || {};
    var n = parseInt(cfg[key], 10);
    if (n >= 1 && n <= AGENDA_MAX_LINES) return n;
    return key === 'extras' ? 2 : 3;
  }

  // Líneas ocultas en este móvil (p. ej. Exámenes en una semana sin exámenes).
  var EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  function agendaHiddenList() {
    try { return JSON.parse(localStorage.getItem('gf_agenda_hidden') || '[]'); } catch (e) { return []; }
  }
  function agendaRowHidden(rk) { return agendaHiddenList().indexOf(rk) >= 0; }
  function toggleAgendaRow(rk) {
    var list = agendaHiddenList();
    var i = list.indexOf(rk);
    if (i >= 0) list.splice(i, 1); else list.push(rk);
    try { localStorage.setItem('gf_agenda_hidden', JSON.stringify(list)); } catch (e) { toast('No se pudo guardar en este móvil', true); return; }
    renderAgenda();
  }

  function agendaBlocks() {
    var out = S.children.map(function (c, i) {
      return { key: c.id, name: c.name, cls: 'wk-c' + ((i % 3) + 1), lines: agendaLines(c.id) };
    });
    out.push({ key: 'extras', name: 'Extras', cls: 'wk-x', lines: agendaLines('extras') });
    return out;
  }

  function agendaLinesSelect(key, label) {
    var cur = agendaLines(key), opts = '';
    for (var n = 1; n <= AGENDA_MAX_LINES; n++) opts += '<option value="' + n + '"' + (n === cur ? ' selected' : '') + '>' + n + '</option>';
    return '<label class="inline">' + esc(label) + '<select data-lines-key="' + esc(key) + '">' + opts + '</select></label>';
  }

  function renderAgendaLinesForm() {
    var box = $('agenda-lines-inputs');
    if (!box) return;
    box.innerHTML = S.children.map(function (c) { return agendaLinesSelect(c.id, c.name); }).join('') +
      agendaLinesSelect('extras', 'Padres (Extras)');
  }

  function saveAgendaLines(form) {
    if (!('agenda_lines' in S.household)) { toast('Falta ejecutar el SQL 30 en Supabase', true); return; }
    var cfg = {};
    form.querySelectorAll('[data-lines-key]').forEach(function (sel) {
      cfg[sel.getAttribute('data-lines-key')] = parseInt(sel.value, 10);
    });
    setBusy(form, true);
    sb.from('households').update({ agenda_lines: cfg }).eq('id', S.householdId).then(function (r) {
      if (r.error) throw r.error;
      toast('Líneas de la agenda guardadas');
      return loadAll();
    }).then(function () {
      setBusy(form, false);
      renderAll();
      setTab('ajustes');
    }).catch(function (e) { failForm(form, e); });
  }

  function agendaRow(key, line) {
    for (var i = 0; i < S.agendaRows.length; i++) {
      var r = S.agendaRows[i];
      if ((r.child_id || 'extras') === key && r.line === line) return r;
    }
    return null;
  }

  function agendaCell(rowId, date) {
    for (var i = 0; i < S.agendaCells.length; i++) {
      var c = S.agendaCells[i];
      if (c.row_id === rowId && c.cell_date === date) return c;
    }
    return null;
  }

  function eventsOn(date) {
    return S.agendaEvents.filter(function (e) {
      if (e.kind === 'cumple') return e.start_date.slice(5, 10) === date.slice(5, 10);
      return e.start_date <= date && e.end_date >= date;
    });
  }

  // Festivo que afecta a un bloque ese día: los "Todos" o los del nombre del hijo.
  function festivoFor(blockName, date) {
    return eventsOn(date).some(function (e) {
      return e.kind === 'festivo' && (e.who === 'Todos' || e.who === blockName);
    });
  }

  function standardText(row, date) {
    if (!row || !row.schedule) return '';
    return row.schedule[String(weekdayOf(date))] || '';
  }

  // Texto de una casilla: cambio de ese día, o el horario habitual (salvo festivo).
  function cellText(block, row, date) {
    if (!row) return { text: '', changed: false };
    var c = agendaCell(row.id, date);
    if (c) return { text: c.text, changed: true, pending: !!c.pending && !isWeekOk(mondayOf(date)) };
    if (block.key !== 'extras' && festivoFor(block.name, date)) return { text: '', changed: false };
    var std = standardText(row, date);
    // El horario habitual sale sin confirmar en las semanas (desde la actual) que aún no se han validado.
    return { text: std, changed: false, pending: !!std && !isWeekOk(mondayOf(date)) };
  }

  function isWeekOk(start) {
    if (S.agendaWeeksMissing) return true;
    if (start < mondayOf(todayIso())) return true;
    return S.agendaWeeks.indexOf(start) >= 0;
  }

  // Casillas sin confirmar que se ven en la semana que empieza en start.
  function weekPendingCount(start) {
    var n = 0;
    agendaBlocks().forEach(function (b) {
      for (var line = 1; line <= b.lines; line++) {
        var row = agendaRow(b.key, line);
        for (var i = 0; i < 7; i++) if (cellText(b, row, addDays(start, i)).pending) n++;
      }
    });
    return n;
  }

  function eventLabel(e) {
    var who = shownName(e.who);
    if (e.cell) return (who ? who + ': ' : '') + e.title;
    return (EVENT_ICON[e.kind] || '') + ' ' + (who && who !== 'Todos' ? who + ': ' : '') + (e.title || EVENT_KINDS[e.kind]);
  }

  function weekGridHtml(start) {
    var kids = isKids();
    var today = todayIso();
    var days = [];
    for (var i = 0; i < 7; i++) days.push(addDays(start, i));
    var html = '<div class="wk-scroll"><table class="wk"><thead><tr><th class="wk-lab"></th>';
    days.forEach(function (d, i) {
      var fest = eventsOn(d).filter(function (e) { return e.kind === 'festivo'; });
      html += '<th class="wk-day wk-d' + (i + 1) + (d === today ? ' today' : '') + (fest.length ? ' fest' : '') + '"' +
        (kids ? '' : ' data-action="agenda-day" data-date="' + d + '" title="Ver este día"') + '>' +
        DIAS[i] + '<span class="wk-date">' + parseInt(d.slice(8, 10), 10) + '</span>' +
        fest.map(function (e) { return '<span class="wk-fest">' + esc(eventLabel(e)) + '</span>'; }).join('') + '</th>';
    });
    html += '</tr></thead><tbody>';
    agendaBlocks().forEach(function (b) {
      if (b.key === 'extras') {
        // Una sola fila "Viajes y salidas": los viajes (rangos de días) y lo apuntado en la primera línea de Extras.
        var xrow = agendaRow('extras', 1);
        var xrk = 'extras|1';
        var xHidden = false;
        html += '<tr class="wk-x wk-first"><th class="wk-lab"' + (kids || xHidden ? '' : ' data-action="agenda-row" data-row="' + xrk + '"') + '>' +
          '<span class="wk-lab-txt">Viajes y salidas</span>' + (kids || xHidden ? '' : '<span class="wk-lab-tools"><span class="wk-pen">✎</span></span>') + '</th>';
        days.forEach(function (d) {
          var evs = eventsOn(d).filter(function (e) { return e.kind !== 'festivo'; });
          var xct = xHidden ? { text: '' } : cellText(b, xrow, d);
          var xsel = S.agendaEdit && S.agendaEdit.type === 'cell' && S.agendaEdit.row === xrk && S.agendaEdit.date === d;
          html += '<td class="wk-cell' + (d === today ? ' today' : '') + (xct.changed ? ' changed' : '') + (xct.pending ? ' pending' : '') + (xsel ? ' sel' : '') + '"' +
            (kids || xHidden ? '' : ' data-action="agenda-cell" data-row="' + xrk + '" data-date="' + d + '"') + '>' +
            '<div class="wk-in">' + evs.map(function (e) { return '<span class="wk-ev">' + esc(eventLabel(e)) + '</span>'; }).join('') +
            (xct.text ? '<span class="wk-note">' + esc(xct.text) + '</span>' : '') + '</div></td>';
        });
        html += '</tr>';
      }
      for (var line = (b.key === 'extras' ? 2 : 1); line <= b.lines; line++) {
        var row = agendaRow(b.key, line);
        var rk = b.key + '|' + line;
        var lab = (line === 1 || (row && row.label)) ? b.name + (row && row.label ? ' (' + row.label + ')' : '') : '';
        // La última línea de Extras se llama "Hogar" (festivos y cosas que afectan a la casa).
        if (b.key === 'extras') lab = row && row.label ? row.label : (line === b.lines ? 'Hogar' : '');
        var hiddenRow = agendaRowHidden(rk);
        if (hiddenRow) {
          // Línea oculta: una franja fina con su nombre y el ojo para volver a mostrarla.
          html += '<tr class="' + b.cls + ' wk-hidden-row' + (line === 1 && b.key !== 'extras' ? ' wk-first' : '') + '">' +
            '<th class="wk-lab" colspan="8"><span class="wk-lab-txt">' + esc(lab || (b.name + ' · línea ' + line)) + '</span>' +
            '<button type="button" class="wk-eye" data-action="agenda-row-toggle" data-row="' + esc(rk) + '" aria-label="Mostrar línea" title="Mostrar línea">' + EYE_OFF + '</button></th></tr>';
          continue;
        }
        html += '<tr class="' + b.cls + (line === 1 && b.key !== 'extras' ? ' wk-first' : '') + '">' +
          '<th class="wk-lab" data-action="agenda-row" data-row="' + esc(rk) + '">' +
          '<span class="wk-lab-txt">' + (lab ? esc(lab) : '&nbsp;') + '</span>' +
          '<span class="wk-lab-tools"><span class="wk-pen">✎</span>' +
            '<button type="button" class="wk-eye" data-action="agenda-row-toggle" data-row="' + esc(rk) + '" aria-label="Ocultar línea" title="Ocultar línea">' + EYE + '</button></span></th>';
        days.forEach(function (d) {
          var ct = cellText(b, row, d);
          var pt = parseDayText(ct.text);
          var shown = pt.sh === '' ? esc(ct.text)
            : '<span class="wk-time">' + esc(fmtHM(pt.sh, pt.sm) + (pt.eh !== '' ? ' a ' + fmtHM(pt.eh, pt.em) : '')) + '</span>' +
              (pt.note ? '<span class="wk-note">' + esc(pt.note) + '</span>' : '');
          var sel = S.agendaEdit && S.agendaEdit.type === 'cell' && S.agendaEdit.row === rk && S.agendaEdit.date === d;
          html += '<td class="wk-cell' + (d === today ? ' today' : '') + (ct.changed ? ' changed' : '') + (ct.pending ? ' pending' : '') +
            (festivoFor(b.name, d) && b.key !== 'extras' ? ' fest' : '') + (sel ? ' sel' : '') + '"' +
            (kids ? '' : ' data-action="agenda-cell" data-row="' + esc(rk) + '" data-date="' + d + '"') + '>' +
            '<div class="wk-in">' + shown + '</div></td>';
        });
        html += '</tr>';
      }
    });
    html += '</tbody></table></div>';
    return html;
  }

  function blockByKey(key) {
    return agendaBlocks().filter(function (b) { return b.key === key; })[0] || null;
  }

  // ---------- selector de horas de la agenda (desplegables que se deslizan en el móvil) ----------
  // Un día se guarda como texto: "8:20 a 14:20 (inglés)", "8 a 17", "17:30" o solo una nota.
  function parseDayText(text) {
    var t = String(text || '').trim();
    var m = /^(\d{1,2})(?:[:.h](\d{2}))?(?:\s*a\s*(\d{1,2})(?:[:.h](\d{2}))?)?\s*(.*)$/.exec(t);
    if (!t || !m || parseInt(m[1], 10) > 24) return { sh: '', sm: 0, eh: '', em: 0, note: t };
    return {
      sh: parseInt(m[1], 10), sm: m[2] ? parseInt(m[2], 10) : 0,
      eh: m[3] !== undefined ? parseInt(m[3], 10) : '', em: m[4] ? parseInt(m[4], 10) : 0,
      note: m[5].replace(/^\((.*)\)$/, '$1').trim()
    };
  }

  function fmtHM(h, m) { return h + ':' + pad(m || 0); }

  function buildDayText(p) {
    var t = '';
    if (p.sh !== '') t = fmtHM(p.sh, p.sm) + (p.eh !== '' ? ' a ' + fmtHM(p.eh, p.em) : '');
    if (p.note) t += t ? ' (' + p.note + ')' : p.note;
    return t;
  }

  function hourSelect(name, val) {
    var h = '<select name="' + name + '" class="tp-h" aria-label="Hora"><option value="">--</option>';
    for (var i = 0; i <= 24; i++) h += '<option value="' + i + '"' + (val === i ? ' selected' : '') + '>' + pad(i) + '</option>';
    return h + '</select>';
  }

  function minuteSelect(name, val) {
    var list = [];
    for (var i = 0; i <= 55; i += 5) list.push(i);
    if (list.indexOf(val) < 0) { list.push(val); list.sort(function (a, b) { return a - b; }); }
    return '<select name="' + name + '" class="tp-m" aria-label="Minutos">' + list.map(function (m) {
      return '<option value="' + m + '"' + (val === m ? ' selected' : '') + '>' + pad(m) + '</option>';
    }).join('') + '</select>';
  }

  // Bloque de un día: desde (hora:min), hasta (hora:min) y nota.
  function dayPickerHtml(prefix, label, text) {
    var p = parseDayText(text);
    return '<div class="tp-day"><div class="tp-head"><span class="tp-name">' + esc(label) + '</span>' +
      '<button type="button" class="btn mini" data-action="day-copy" data-prefix="' + prefix + '">Copiar</button>' +
      '<button type="button" class="btn mini" data-action="day-paste" data-prefix="' + prefix + '">Pegar</button>' +
      '<button type="button" class="icon-btn tp-trash" data-action="day-empty" data-prefix="' + prefix + '" aria-label="Vaciar ' + esc(label.toLowerCase()) + '" title="Vaciar">' + TRASH_SVG + '</button></div>' +
      '<div class="tp-row"><span class="tp-t"><span class="tp-lab">Desde</span>' + hourSelect(prefix + 'sh', p.sh) + ':' + minuteSelect(prefix + 'sm', p.sm) + '</span>' +
      '<span class="tp-t"><span class="tp-lab">Hasta</span>' + hourSelect(prefix + 'eh', p.eh) + ':' + minuteSelect(prefix + 'em', p.em) + '</span></div>' +
      '<input name="' + prefix + 'note" maxlength="30" value="' + esc(p.note) + '" placeholder="Nota (opcional): inglés, judo…"></div>';
  }

  function readDayPicker(form, prefix) {
    var v = function (n) { return form.elements[prefix + n].value; };
    return buildDayText({
      sh: v('sh') === '' ? '' : parseInt(v('sh'), 10), sm: parseInt(v('sm'), 10) || 0,
      eh: v('eh') === '' ? '' : parseInt(v('eh'), 10), em: parseInt(v('em'), 10) || 0,
      note: v('note').trim()
    });
  }


  // ---------- enviar una actividad a Google Calendar ----------
  // Se crea en el calendario de quien la envía e invita por correo a los demás elegidos
  // (Google se la añade a su calendario). Los correos se recuerdan en este dispositivo.
  var GMAIL_KEY = 'gf_gcal_emails';

  function savedEmails() {
    try { return JSON.parse(localStorage.getItem(GMAIL_KEY) || '{}'); } catch (e) { return {}; }
  }

  function gcalSendHtml() {
    if (isKids()) return '';
    var mails = savedEmails();
    var html = '<div class="gsend"><div class="tp-name">Enviar a Google Calendar</div>';
    S.members.forEach(function (m) {
      var mine = m.user_id === meId();
      html += '<label class="gsend-row"><input type="checkbox" name="gto" value="' + esc(m.user_id) + '" checked> ' +
        esc(m.display_name) + (mine ? ' (tu calendario)' : '') + '</label>';
      if (!mine) {
        html += '<input name="gmail-' + esc(m.user_id) + '" type="email" placeholder="Correo de Google de ' + esc(m.display_name) +
          '" value="' + esc(mails[m.user_id] || '') + '">';
      }
    });
    html += gcalConnected()
      ? '<button type="button" class="btn block" data-action="gcal-send">Enviar a Google Calendar</button>'
      : '<button type="button" class="btn block" data-action="connect-calendar">Conectar Google Calendar para enviar</button>';
    return html + '</div>';
  }

  function localTz() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid'; } catch (e) { return 'Europe/Madrid'; }
  }

  function sendCellToGcal(form) {
    if (!gcalConnected()) { connectCalendar(); return; }
    var parts = form.getAttribute('data-row').split('|');
    var date = form.getAttribute('data-date');
    var b = blockByKey(parts[0]);
    var row = agendaRow(parts[0], parseInt(parts[1], 10));
    var text = readDayPicker(form, 'c');
    var p = parseDayText(text);
    var title = (b ? b.name : '') + (row && row.label ? ' · ' + row.label : '') + (p.note ? ' · ' + p.note : '');
    if (!title) title = text || 'Actividad';
    var chosen = [];
    var boxes = form.querySelectorAll('input[name=gto]');
    for (var i = 0; i < boxes.length; i++) if (boxes[i].checked) chosen.push(boxes[i].value);
    if (!chosen.length) { toast('Elige al menos a una persona', true); return; }
    var mails = savedEmails();
    var attendees = [];
    for (var j = 0; j < chosen.length; j++) {
      var uid = chosen[j];
      if (uid === meId()) continue;
      var mail = (form.elements['gmail-' + uid] || {}).value;
      mail = mail ? mail.trim() : '';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { toast('Pon el correo de ' + memberName(uid), true); return; }
      mails[uid] = mail;
      attendees.push({ email: mail });
    }
    try { localStorage.setItem(GMAIL_KEY, JSON.stringify(mails)); } catch (e) { /* ignorar */ }
    if (chosen.indexOf(meId()) >= 0 && S.user && S.user.email) attendees.push({ email: S.user.email, responseStatus: 'accepted' });
    var ev = { summary: title, description: 'Desde la agenda semanal de Family Management App' + (text ? ': ' + text : '') };
    if (p.sh !== '') {
      var tz = localTz();
      var endH = p.eh !== '' ? p.eh : p.sh + 1;
      var endM = p.eh !== '' ? p.em : p.sm;
      var endDate = date;
      if (endH >= 24) { endH -= 24; endDate = addDays(date, 1); }
      var startH = p.sh >= 24 ? 23 : p.sh;
      ev.start = { dateTime: date + 'T' + pad(startH) + ':' + pad(p.sm) + ':00', timeZone: tz };
      ev.end = { dateTime: endDate + 'T' + pad(endH) + ':' + pad(endM) + ':00', timeZone: tz };
    } else {
      ev.start = { date: date };
      ev.end = { date: addDays(date, 1) };
    }
    if (attendees.length) ev.attendees = attendees;
    var btn = form.querySelector('[data-action=gcal-send]');
    if (btn) btn.disabled = true;
    gcalAuthFetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ev)
    }).then(function (res) {
      if (res.status === 401 || res.status === 403) {
        gcalClear();
        throw new Error('Vuelve a conectar Google Calendar y acepta el permiso para crear eventos');
      }
      if (!res.ok) throw new Error('Google Calendar respondió con error ' + res.status);
      toast('Enviado a Google Calendar' + (attendees.length > (chosen.indexOf(meId()) >= 0 ? 1 : 0) ? ' con invitación' : ''));
      if (btn) btn.disabled = false;
    }).catch(function (e) {
      if (btn) btn.disabled = false;
      toast(errMsg(e), true);
      renderAgenda();
    });
  }

  function agendaEditorHtml() {
    var ed = S.agendaEdit;
    if (!ed) return '';
    if (ed.type === 'event') {
      var whoOpts = ['Todos'].concat(S.members.map(function (m) { return m.display_name; }))
        .concat(S.children.map(function (c) { return c.name; }));
      // Con ed.id se edita un evento que ya existe; si no, se crea uno nuevo.
      var old = ed.id ? agendaEventById(ed.id) : null;
      var whoSel = old ? shownName(old.who) : (ed.who || 'Todos');
      if (whoOpts.indexOf(whoSel) < 0) whoOpts.push(whoSel);
      return '<form id="agenda-event-form" class="card form compact"' + (old ? ' data-id="' + esc(old.id) + '"' : '') + '>' +
        '<h2>' + (old ? 'Editar evento' : 'Evento, cita, festivo o cumpleaños') + '</h2>' +
        '<label>Tipo<select name="ekind">' + Object.keys(EVENT_KINDS).map(function (k) {
          return '<option value="' + k + '"' + (old && old.kind === k ? ' selected' : '') + '>' + EVENT_KINDS[k] + '</option>';
        }).join('') + '</select></label>' +
        '<label>Quién<select name="ewho">' + whoOpts.map(function (w) {
          return '<option value="' + esc(w) + '"' + (w === whoSel ? ' selected' : '') + '>' + esc(w) + '</option>';
        }).join('') + '</select></label>' +
        '<label>Texto (opcional)<input name="etitle" maxlength="60" value="' + esc(old ? old.title : '') + '" placeholder="Ej: Dentista, Madrid, Puente, Cumple Santi"></label>' +
        '<label>Desde<input name="estart" type="date" required value="' + esc(old ? old.start_date : (ed.date || weekStart())) + '"></label>' +
        '<label>Hasta (vacío = un solo día; los cumpleaños se repiten cada año)<input name="eend" type="date" value="' + esc(old && old.end_date !== old.start_date ? old.end_date : '') + '"></label>' +
        '<div class="item-actions"><button type="submit" class="btn primary">Guardar</button>' +
        '<button type="button" class="btn" data-action="agenda-cancel">Cancelar</button></div></form>';
    }
    var parts = ed.row.split('|');
    var b = blockByKey(parts[0]);
    var line = parseInt(parts[1], 10);
    var row = agendaRow(parts[0], line);
    var name = b ? b.name : '';
    if (ed.type === 'row') {
      var sch = (row && row.schedule) || {};
      var inputs = DIAS.map(function (d, i) {
        return dayPickerHtml('d' + (i + 1), d, sch[String(i + 1)] || '');
      }).join('');
      return '<form id="agenda-row-form" class="card form compact" data-row="' + esc(ed.row) + '">' +
        '<h2>' + esc(name) + ' · línea ' + line + '</h2>' +
        '<p class="muted">Horario habitual de cada semana. Para cambiar un día concreto, toca su casilla en la tabla.</p>' +
        '<label>Nombre de la línea<input name="rlabel" maxlength="30" value="' + esc(row ? row.label : '') +
        '" placeholder="Ej: insti, jiu jitsu, inglés"></label>' + inputs +
        '<button type="button" class="btn block" data-action="agenda-paste-week">Pegar lo copiado de lunes a viernes</button>' +
        '<div class="item-actions"><button type="submit" class="btn primary">Guardar horario</button>' +
        '<button type="button" class="btn" data-action="agenda-cancel">Cancelar</button></div></form>';
    }
    // Casilla de un día concreto.
    var cell = row ? agendaCell(row.id, ed.date) : null;
    var std = standardText(row, ed.date);
    var cur = b ? cellText(b, row, ed.date).text : '';
    return '<form id="agenda-cell-form" class="card form compact" data-row="' + esc(ed.row) + '" data-date="' + esc(ed.date) + '">' +
      '<h2>' + esc(name) + (row && row.label ? ' (' + esc(row.label) + ')' : '') + ' · ' + DIAS[weekdayOf(ed.date) - 1].toLowerCase() +
      ' ' + fmtDate(ed.date) + '</h2>' +
      '<p class="muted">Habitual de los ' + DIAS[weekdayOf(ed.date) - 1].toLowerCase() + ': ' + (std ? esc(std) : 'nada') + '</p>' +
      dayPickerHtml('c', 'Solo este día', cur) +
      '<div class="item-actions"><button type="submit" class="btn primary">Guardar este día</button>' +
      '<button type="button" class="btn" data-action="agenda-cell-clear">Vaciar este día</button>' +
      (b && cellText(b, row, ed.date).pending ? '<button type="button" class="btn primary" data-action="agenda-cell-validate">Validar tal cual</button>' : '') +
      (cell ? '<button type="button" class="btn" data-action="agenda-cell-reset">Volver al habitual</button>' : '') +
      '<button type="button" class="btn" data-action="agenda-cancel">Cancelar</button></div>' + gcalSendHtml() + '</form>';
  }

  function renderWeek() {
    var start = weekStart();
    var end = addDays(start, 6);
    var html = agendaSwitchHtml();
    if (S.agendaMissing) {
      $('agenda-content').innerHTML = html + '<div class="card"><p>Para usar la agenda semanal falta ejecutar en Supabase el archivo <b>supabase/22_fecha_pago_y_agenda_semanal.sql</b>.</p></div>';
      return;
    }
    html += '<div class="month-nav"><button type="button" class="btn" data-action="week-prev">‹ Anterior</button>' +
      '<b>' + parseInt(start.slice(8, 10), 10) + ' ' + MESES[+start.slice(5, 7) - 1].slice(0, 3) + ' – ' +
      parseInt(end.slice(8, 10), 10) + ' ' + MESES[+end.slice(5, 7) - 1].slice(0, 3) + '</b>' +
      '<button type="button" class="btn" data-action="week-next">Siguiente ›</button></div>';
    if (S.weekStart && S.weekStart !== mondayOf(todayIso())) {
      html += '<div class="item-actions"><button type="button" class="btn" data-action="week-today">Esta semana</button></div>';
    }
    html += weekGridHtml(start);
    if (isKids()) {
      html += '<div class="item-actions"><button type="button" class="btn primary" data-action="agenda-new-event">+ Añadir evento</button></div>';
      if (S.agendaEdit && S.agendaEdit.type === 'event') html += agendaEditorHtml();
    } else {
      html += '<p class="muted">Toca una casilla para cambiar solo ese día, el nombre de la línea para su horario habitual, o el nombre del día para verlo entero.</p>';
      var nPend = weekPendingCount(start);
      html += '<div class="item-actions"><button type="button" class="btn primary" data-action="agenda-new-event">+ Evento, cita, festivo o cumpleaños</button>' +
        '<button type="button" class="btn" data-action="agenda-copy-week">Copiar esta semana a la siguiente</button></div>';
      if (nPend) {
        // La explicación va plegada en la "i" de la esquina; se despliega al tocarla.
        html += '<div class="card wk-pend-card">' +
          '<button type="button" class="info-btn wk-pend-i" data-action="toggle-info-week" aria-expanded="' + !!S.infoWeek + '" aria-label="Información" title="Información">i</button>' +
          (S.infoWeek ? '<p class="wk-pend-txt"><b>' + nPend + (nPend === 1 ? ' casilla pendiente' : ' casillas pendientes') +
          ' sin confirmar</b> en esta semana (en amarillo). Toca una casilla para cambiarla, o la línea para su horario habitual, y valida cuando esté bien.</p>' : '') +
          '<button type="button" class="btn primary block" data-action="agenda-validate-week">Validar toda la semana</button></div>';
      }
      html += agendaEditorHtml();
      // Solo los que aún no han terminado (los ya pasados no se listan).
      var hoy = todayIso();
      var upcoming = S.agendaEvents.filter(function (e) { return e.kind !== 'cumple' && e.end_date >= hoy; })
        .sort(function (x, y) { return x.start_date < y.start_date ? -1 : 1; }).slice(0, 12);
      if (upcoming.length) {
        html += '<h3>Próximos eventos, festivos y viajes</h3>';
        upcoming.forEach(function (e) {
          html += '<div class="item"><div class="item-main"><div class="item-title">' + esc(eventLabel(e)) + '</div>' +
            '<div class="item-sub">' + EVENT_KINDS[e.kind] + ' · ' + fmtDate(e.start_date) +
            (e.end_date !== e.start_date ? ' a ' + fmtDate(e.end_date) : '') + '</div></div>' +
            trashBtnHtml('agenda-delete-event', e.id) + '</div>';
        });
      }
    }
    $('agenda-content').innerHTML = html;
  }

  // ---------- agenda diaria: un día, separado por hijo y Casa / Padres ----------
  function agendaDate() { return S.agendaDate || todayIso(); }

  function goToAgendaDay(date) {
    S.agendaDate = date === todayIso() ? null : date;
    S.agendaEdit = null;
    S.gcalCopy = null;
    renderAgenda();
  }

  function agendaEventById(id) {
    return S.agendaEvents.filter(function (e) { return e.id === id; })[0] || null;
  }

  // Nombre de una línea en la vista Diaria, igual que en la semanal.
  function dayLineName(b, row, line) {
    if (b.key === 'extras' && line === 1) return 'Viajes y salidas';
    if (row && row.label) return row.label;
    return b.key === 'extras' && line === b.lines ? 'Hogar' : 'Línea ' + line;
  }

  function dayCellHtml(it, date) {
    var pt = parseDayText(it.ct.text);
    var time = pt.sh === '' ? '' : fmtHM(pt.sh, pt.sm) + (pt.eh !== '' ? ' a ' + fmtHM(pt.eh, pt.em) : '');
    var attrs = ' data-row="' + esc(it.rk) + '" data-date="' + date + '"';
    var sub = [time ? pt.note : '', it.ct.changed ? 'Solo este día' : '', it.ct.pending ? 'Sin confirmar' : ''].filter(Boolean).join(' · ');
    return '<div class="dayv-item' + (it.ct.pending ? ' pending' : '') + '">' +
      '<div class="item-main" data-action="agenda-cell"' + attrs + '>' +
      '<div class="dayv-name">' + esc(it.name) + '</div>' +
      '<div class="dayv-text">' + esc(time || it.ct.text) + '</div>' +
      (sub ? '<div class="item-sub">' + esc(sub) + '</div>' : '') + '</div>' +
      '<button type="button" class="icon-btn" data-action="agenda-cell"' + attrs + ' aria-label="Editar ' + esc(it.name) + '" title="Editar">' + TODO_PENCIL + '</button>' +
      '<button type="button" class="icon-btn" data-action="day-cell-delete"' + attrs + ' aria-label="Eliminar ' + esc(it.name) + ' de este día" title="Eliminar">' + TRASH_SVG + '</button></div>';
  }

  function dayEventHtml(e, own) {
    // En el bloque de un hijo no se repite su nombre delante del evento.
    var label = own ? (EVENT_ICON[e.kind] || '') + ' ' + (e.title || EVENT_KINDS[e.kind]) : eventLabel(e);
    var when = e.kind === 'cumple' ? 'Cada año'
      : (e.end_date !== e.start_date ? fmtDate(e.start_date) + ' a ' + fmtDate(e.end_date) : 'Todo el día');
    var id = ' data-id="' + esc(e.id) + '"';
    return '<div class="dayv-item"><div class="item-main" data-action="agenda-edit-event"' + id + '>' +
      '<div class="dayv-text">' + esc(label) + '</div>' +
      '<div class="item-sub">' + esc(EVENT_KINDS[e.kind] || 'Evento') + ' · ' + when + '</div></div>' +
      '<button type="button" class="icon-btn" data-action="agenda-edit-event"' + id + ' aria-label="Editar evento" title="Editar">' + TODO_PENCIL + '</button>' +
      trashBtnHtml('agenda-delete-event', e.id) + '</div>';
  }

  // Un bloque (hijo o Casa / Padres): sus eventos, sus horarios por orden de hora y el botón de añadir.
  function dayBlockHtml(b, date, events) {
    var ed = S.agendaEdit;
    var extras = b.key === 'extras';
    var items = [], free = [], emptied = [], hidden = [];
    for (var line = 1; line <= b.lines; line++) {
      var row = agendaRow(b.key, line);
      var it = { rk: b.key + '|' + line, line: line, name: dayLineName(b, row, line), ct: cellText(b, row, date) };
      if (!(extras && line === 1) && agendaRowHidden(it.rk)) {
        if (it.ct.text) hidden.push(it.name);
        continue;
      }
      if (it.ct.text) {
        var p = parseDayText(it.ct.text);
        it.at = p.sh === '' ? -1 : p.sh * 60 + p.sm;
        items.push(it);
      } else {
        free.push(it);
        if (it.ct.changed && standardText(row, date)) emptied.push(it);
      }
    }
    items.sort(function (x, y) { return x.at - y.at || x.line - y.line; });

    var html = '<section class="card dayv-block ' + b.cls + '"><h2>' + esc(extras ? 'Casa / Padres' : b.name) + '</h2>';
    events.forEach(function (e) {
      html += ed && ed.type === 'event' && ed.id === e.id ? agendaEditorHtml() : dayEventHtml(e, !extras);
    });
    var editing = ed && ed.type === 'cell' && ed.date === date ? ed.row : null;
    items.forEach(function (x) { html += x.rk === editing ? agendaEditorHtml() : dayCellHtml(x, date); });
    if (!items.length && !events.length) html += '<p class="empty">Nada este día.</p>';
    emptied.forEach(function (x) {
      if (x.rk === editing) return;
      html += '<div class="dayv-emptied"><span>' + esc(x.name) + ': eliminado este día</span>' +
        '<button type="button" class="btn mini" data-action="day-cell-restore" data-row="' + esc(x.rk) + '" data-date="' + date + '">Recuperar</button></div>';
    });
    if (hidden.length) html += '<p class="muted">Con horario, pero en líneas ocultas de la vista semanal: ' + esc(hidden.join(', ')) + '</p>';

    if (free.some(function (x) { return x.rk === editing; }) || (ed && ed.type === 'event' && !ed.id && ed.block === b.key)) {
      html += agendaEditorHtml();
    } else if (ed && ed.type === 'add' && ed.block === b.key) {
      html += '<div class="dayv-add"><p>¿Qué quieres añadir?</p><div class="dayv-opts">' +
        free.map(function (x) {
          return '<button type="button" class="btn" data-action="agenda-cell" data-row="' + esc(x.rk) + '" data-date="' + date + '">' + esc(x.name) + '</button>';
        }).join('') +
        '<button type="button" class="btn" data-action="agenda-new-event" data-date="' + date + '" data-block="' + esc(b.key) + '" data-who="' + esc(extras ? 'Todos' : b.name) + '">Evento o cita</button>' +
        '<button type="button" class="btn link" data-action="agenda-cancel">Cancelar</button></div></div>';
    } else {
      html += '<button type="button" class="btn dayv-plus" data-action="day-add" data-block="' + esc(b.key) + '">+ Añadir</button>';
    }
    return html + '</section>';
  }

  function dayGoogleHtml(date) {
    if (!gcalConnected()) return '';
    var ym = date.slice(0, 7);
    if (S.gcalMonths[ym] === undefined) loadGcalMonth(ym);
    var data = S.gcalMonths[ym];
    var html = '<section class="card dayv-block"><h2>Google Calendar</h2>';
    if (data === 'loading') return html + '<p class="muted">Cargando eventos de Google…</p></section>';
    if (!Array.isArray(data)) return html + '<p>' + esc((data && data.error) || 'No se pudieron leer los eventos') + '</p></section>';
    var list = data.filter(function (ev) { return eventDays(ev).indexOf(date) >= 0; });
    return html + (list.length ? list.map(function (ev) { return gcalEventHtml(ev, date); }).join('')
      : '<p class="empty">No hay eventos este día.</p>') + '</section>';
  }

  function renderDay() {
    var date = agendaDate();
    var html = agendaSwitchHtml();
    if (S.agendaMissing) {
      $('agenda-content').innerHTML = html + '<div class="card"><p>Para usar la agenda falta ejecutar en Supabase el archivo <b>supabase/22_fecha_pago_y_agenda_semanal.sql</b>.</p></div>';
      return;
    }
    var today = date === todayIso();
    html += '<div class="month-nav"><button type="button" class="btn" data-action="day-prev">‹ Anterior</button>' +
      '<b class="dayv-date">' + (today ? 'Hoy, ' + DIAS[weekdayOf(date) - 1].toLowerCase() : DIAS[weekdayOf(date) - 1]) + '<span>' +
      parseInt(date.slice(8, 10), 10) + ' de ' + MESES[+date.slice(5, 7) - 1] + '</span></b>' +
      '<button type="button" class="btn" data-action="day-next">Siguiente ›</button></div>';
    if (!today) html += '<div class="item-actions"><button type="button" class="btn" data-action="day-today">Ir a hoy</button></div>';
    // Los eventos de un hijo van en su bloque; los de todos o de los padres, en Casa / Padres.
    var names = S.children.map(function (c) { return c.name; });
    var events = eventsOn(date);
    html += '<div class="dayv">' + agendaBlocks().map(function (b) {
      return dayBlockHtml(b, date, events.filter(function (e) {
        return b.key === 'extras' ? names.indexOf(e.who) < 0 : e.who === b.name;
      }));
    }).join('') + dayGoogleHtml(date) + '</div>';
    $('agenda-content').innerHTML = html;
  }

  function afterAgendaSave(msg) {
    S.agendaEdit = null;
    if (msg) toast(msg);
    // En Diaria se vuelve al mismo punto de la pantalla, no arriba del todo.
    var y = agendaView() === 'dia' ? window.pageYOffset : 0;
    return loadAll().then(function () { renderAll(); setTab('agenda'); if (y) window.scrollTo(0, y); });
  }

  // Devuelve la fila (la crea si aún no existe).
  function ensureAgendaRow(key, line) {
    var row = agendaRow(key, line);
    if (row) return Promise.resolve(row);
    return sb.from('agenda_rows').insert({
      household_id: S.householdId,
      child_id: key === 'extras' ? null : key,
      line: line,
      label: '',
      schedule: {}
    }).select('*').single().then(function (r) {
      if (r.error) throw r.error;
      S.agendaRows.push(r.data);
      return r.data;
    });
  }

  function saveAgendaRow(form) {
    var parts = form.getAttribute('data-row').split('|');
    var sch = {};
    for (var i = 1; i <= 7; i++) {
      var v = readDayPicker(form, 'd' + i);
      if (v) sch[String(i)] = v;
    }
    setBusy(form, true);
    ensureAgendaRow(parts[0], parseInt(parts[1], 10)).then(function (row) {
      return sb.from('agenda_rows').update({ label: form.elements.rlabel.value.trim(), schedule: sch }).eq('id', row.id);
    }).then(function (r) {
      if (r.error) throw r.error;
      return afterAgendaSave('Horario guardado');
    }).catch(function (e) { failForm(form, e); });
  }

  function saveAgendaCell(rowKey, date, text, form, msg) {
    var parts = rowKey.split('|');
    if (form) setBusy(form, true);
    ensureAgendaRow(parts[0], parseInt(parts[1], 10)).then(function (row) {
      return sb.from('agenda_cells').upsert({
        household_id: S.householdId,
        row_id: row.id,
        cell_date: date,
        text: text
      }, { onConflict: 'row_id,cell_date' }).then(function (r) {
        // Al guardar un día, deja de estar pendiente de validar (si existe la columna, SQL 25).
        var old = agendaCell(row.id, date);
        if (r.error || !old || !old.pending) return r;
        return sb.from('agenda_cells').update({ pending: false }).eq('id', old.id);
      });
    }).then(function (r) {
      if (r.error) throw r.error;
      return afterAgendaSave(msg || 'Guardado solo para ese día');
    }).catch(function (e) { if (form) failForm(form, e); else toast(errMsg(e), true); });
  }

  // Casillas pendientes de validar en la semana que empieza en start.
  function weekPendingCells(start) {
    var end = addDays(start, 6);
    return S.agendaCells.filter(function (c) { return c.pending && c.cell_date >= start && c.cell_date <= end; });
  }

  // Copia lo que se ve esta semana (horario habitual y cambios) a la semana siguiente,
  // como cambios de un día pendientes de validar. No toca los días ya validados de la otra semana
  // ni copia los días festivos de esta.
  function copyWeekToNext() {
    var start = weekStart();
    var rows = [];
    agendaBlocks().forEach(function (b) {
      for (var line = 1; line <= b.lines; line++) {
        var row = agendaRow(b.key, line);
        if (!row) continue;
        for (var i = 0; i < 7; i++) {
          var d = addDays(start, i);
          var target = addDays(d, 7);
          if (b.key !== 'extras' && (festivoFor(b.name, d) || festivoFor(b.name, target))) continue;
          var existing = agendaCell(row.id, target);
          if (existing && !existing.pending) continue;
          var text = cellText(b, row, d).text;
          if (!existing && text === standardText(row, target) && !text) continue;
          rows.push({ household_id: S.householdId, row_id: row.id, cell_date: target, text: text, pending: true });
        }
      }
    });
    if (!rows.length) { toast('No hay horarios que copiar esta semana', true); return; }
    if (!window.confirm('¿Copiar el horario de esta semana a la siguiente? Quedará pendiente de validar.')) return;
    sb.from('agenda_cells').upsert(rows, { onConflict: 'row_id,cell_date' }).then(function (r) {
      if (r.error) throw r.error;
      S.weekStart = addDays(start, 7);
      return afterAgendaSave('Copiado a la semana siguiente: queda pendiente de validar');
    }).catch(function (e) {
      toast(/pending/.test(errMsg(e)) ? 'Falta ejecutar el SQL 25 en Supabase' : errMsg(e), true);
    });
  }

  // Valida la semana: la marca como confirmada y quita el "pendiente" de sus casillas copiadas.
  function validateWeek(start) {
    var ids = weekPendingCells(start).map(function (c) { return c.id; });
    var req = S.agendaWeeksMissing ? Promise.resolve({}) : sb.from('agenda_weeks').upsert(
      { household_id: S.householdId, week_start: start, validated_by: meId() },
      { onConflict: 'household_id,week_start' });
    req.then(function (r) {
      if (r.error) throw r.error;
      if (!ids.length) return {};
      return sb.from('agenda_cells').update({ pending: false }).in('id', ids);
    }).then(function (r) {
      if (r.error) throw r.error;
      return afterAgendaSave('Semana validada');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function validateCells(ids, msg) {
    if (!ids.length) return;
    sb.from('agenda_cells').update({ pending: false }).in('id', ids).then(function (r) {
      if (r.error) throw r.error;
      return afterAgendaSave(msg);
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function resetAgendaCell(rowKey, date) {
    var parts = rowKey.split('|');
    var row = agendaRow(parts[0], parseInt(parts[1], 10));
    if (!row) return;
    sb.from('agenda_cells').delete().eq('row_id', row.id).eq('cell_date', date).then(function (r) {
      if (r.error) throw r.error;
      return afterAgendaSave('Vuelve al horario habitual');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function saveAgendaEvent(form) {
    var start = form.elements.estart.value;
    var end = form.elements.eend.value || start;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) { toast('Fecha no válida', true); return; }
    if (end < start) { toast('La fecha final es anterior a la inicial', true); return; }
    setBusy(form, true);
    var id = form.getAttribute('data-id');
    var data = {
      kind: form.elements.ekind.value,
      who: storedName(form.elements.ewho.value),
      title: form.elements.etitle.value.trim(),
      start_date: start,
      end_date: form.elements.ekind.value === 'cumple' ? start : end
    };
    if (!id) { data.household_id = S.householdId; data.created_by = meId(); }
    (id ? sb.from('agenda_events').update(data).eq('id', id) : sb.from('agenda_events').insert(data)).then(function (r) {
      if (r.error) throw r.error;
      return afterAgendaSave('Guardado');
    }).catch(function (e) { failForm(form, e); });
  }

  function deleteAgendaEvent(id) {
    var ev = agendaEventById(id);
    var msg = '¿Borrar este evento?';
    if (ev && ev.kind === 'cumple') msg = '¿Borrar este cumpleaños? Se quita de todos los años.';
    else if (ev && ev.end_date !== ev.start_date) msg = '¿Borrar este evento? Va del ' + fmtDate(ev.start_date) + ' al ' + fmtDate(ev.end_date) + ' y se quita de todos esos días.';
    if (!window.confirm(msg)) return;
    sb.from('agenda_events').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      return afterAgendaSave('Borrado');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function renderAgenda() {
    if (agendaView() === 'semana') renderWeek();
    else if (agendaView() === 'dia') renderDay();
    else renderMonthAgenda();
  }

  // ---------- modo niños (tablet de la cocina) ----------
  var KIDS_KEY = 'gf_kids';
  var KIDS_TABS = ['agenda', 'listas'];

  function kidsPin() {
    try {
      var raw = localStorage.getItem(KIDS_KEY);
      return raw ? (JSON.parse(raw).pin || '') : null;
    } catch (e) { return null; }
  }
  function isKids() { return kidsPin() !== null; }

  function applyKidsMode() {
    var on = isKids();
    document.body.classList.toggle('kids-mode', on);
    // En modo niños nunca se ve el resumen de bienvenida (gastos y deudas); solo la ventana del PIN para salir.
    if (on && !document.getElementById('kids-exit-form')) $('welcome').classList.add('hidden');
    if (on && KIDS_TABS.indexOf(S.tab) < 0) S.tab = 'agenda';
  }

  function enterKids(form) {
    var pin = form.elements.kpin.value.trim();
    if (!/^\d{4}$/.test(pin)) { toast('Pon un PIN de 4 números', true); return; }
    try { localStorage.setItem(KIDS_KEY, JSON.stringify({ pin: pin })); } catch (e) { toast('No se pudo guardar en este dispositivo', true); return; }
    form.reset();
    S.agendaEdit = null;
    S.tab = 'agenda';
    applyKidsMode();
    renderAll();
    toast('Modo niños activado');
  }

  function openKidsExit() {
    $('welcome-content').innerHTML = '<form id="kids-exit-form" class="form"><h2>Salir del modo niños</h2>' +
      '<label>PIN<input name="kpin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" required></label>' +
      '<button type="submit" class="btn primary block">Salir</button>' +
      '<button type="button" class="btn block" data-action="close-welcome">Cancelar</button>' +
      '<button type="button" class="btn link block" data-action="kids-forgot">He olvidado el PIN (cerrar sesión)</button></form>';
    $('welcome').classList.remove('hidden');
    var inp = document.querySelector('#kids-exit-form input');
    if (inp) inp.focus();
  }

  function exitKids(form) {
    if (form.elements.kpin.value.trim() !== kidsPin()) { toast('PIN incorrecto', true); form.reset(); return; }
    try { localStorage.removeItem(KIDS_KEY); } catch (e) { /* ignorar */ }
    $('welcome').classList.add('hidden');
    applyKidsMode();
    renderAll();
    toast('Modo adulto');
  }

  // ---------- casa y niños: gastos habituales ----------
  function monthIndex(ym) {
    return parseInt(ym.slice(0, 4), 10) * 12 + parseInt(ym.slice(5, 7), 10) - 1;
  }

  // Meses del año (1-12) en que toca un gasto fijo (house_items.months, SQL 46). null = todos.
  function houseMonthsOf(it) {
    var ms = it && Array.isArray(it.months) ? it.months.map(Number).filter(function (n) { return n >= 1 && n <= 12; }) : [];
    return ms.length && ms.length < 12 ? ms.sort(function (a, b) { return a - b; }) : null;
  }

  function monthAllowed(it, month) {
    var ms = houseMonthsOf(it);
    return !ms || ms.indexOf(parseInt(month.slice(5, 7), 10)) !== -1;
  }

  // Importe propio de un mes (house_items.month_amounts, SQL 52): { "8": 12000, "9": 9500 }.
  // Sin importe propio se usa el importe general del gasto.
  function houseMonthAmounts(it) {
    var src = it && it.month_amounts && typeof it.month_amounts === 'object' ? it.month_amounts : {};
    var out = {};
    Object.keys(src).forEach(function (k) {
      var n = parseInt(k, 10), v = parseInt(src[k], 10);
      if (n >= 1 && n <= 12 && v >= 0) out[n] = v;
    });
    return out;
  }
  // Gasto con "Importe distinto cada mes" (aunque todos los meses estén aún vacíos).
  function housePerMonth(it) { return !!(it && it.month_amounts && typeof it.month_amounts === 'object'); }

  function houseAmountFor(it, month) {
    var own = houseMonthAmounts(it)[parseInt(month.slice(5, 7), 10)];
    if (own != null) return own;
    return housePerMonth(it) ? houseLastAmount(it, month) : it.amount_cents;
  }

  // Mes vacío de un gasto con importe distinto cada mes: su importe es solo una estimación.
  function houseIsEstimate(it, month) {
    return housePerMonth(it) && houseMonthAmounts(it)[parseInt(month.slice(5, 7), 10)] == null;
  }

  // Último valor conocido antes de un mes: lo que se pagó de verdad o, si ese mes no está pagado, su importe puesto a mano.
  function houseLastAmount(it, month) {
    var own = houseMonthAmounts(it);
    for (var k = 1; k <= 24; k++) {
      var m = shiftMonth(month, -k);
      var pay = housePaymentOf(it.id, m);
      if (pay) return pay.amount_cents;
      var v = own[parseInt(m.slice(5, 7), 10)];
      if (v != null && it.start_month && isDue(it, m)) return v;
    }
    return it.amount_cents;
  }

  // Importe de una fila de gasto fijo; "est." si aún no se sabe el real.
  function houseAmountLabel(en, pay) {
    if (pay) return GF.formatCents(pay.amount_cents);
    if (!en.est) return GF.formatCents(en.amount);
    return en.amount ? 'est. ' + GF.formatCents(en.amount) : 'sin importe';
  }

  // Texto corto de los meses elegidos: "ene, abr, jul, oct".
  function houseMonthsLabel(ms) {
    return ms ? ms.map(function (n) { return MESES[n - 1].slice(0, 3); }).join(', ') : 'Todos los meses';
  }

  // Etiqueta de frecuencia en la lista: " · bimestral", " · ene, jul"...
  function houseFreqTag(it) {
    var ms = houseMonthsOf(it);
    return (it.frequency === 'bimestral' ? ' · bimestral' : it.frequency === 'fraccionado' ? ' · fraccionado' :
      it.frequency === 'anual' ? ' · anual' : '') +
      (ms && it.frequency !== 'fraccionado' ? ' · ' + houseMonthsLabelAmounts(it, ms) : '');
  }
  // "ago 150,00 €, sep 95,00 €" cuando hay importes distintos por mes; si no, solo los meses.
  function houseMonthsLabelAmounts(it, ms) {
    var own = houseMonthAmounts(it);
    if (!ms.some(function (n) { return own[n] != null && own[n] !== it.amount_cents; })) return houseMonthsLabel(ms);
    return ms.map(function (n) {
      return MESES[n - 1].slice(0, 3) + ' ' + (own[n] != null ? GF.formatCents(own[n]) : 'sin importe');
    }).join(', ');
  }

  function isDue(item, month) {
    if (month < item.start_month) return false;
    if (item.end_month && month > item.end_month) return false;
    if (!monthAllowed(item, month)) return false;
    if (item.frequency === 'mensual' || item.frequency === 'anual') return true;
    // Cada 2 meses con meses marcados: mandan esos meses. Si además se contara desde el primer mes, un gasto
    // que empieza en enero con los meses pares marcados no tocaría nunca.
    if (houseMonthsOf(item)) return true;
    return (monthIndex(month) - monthIndex(item.start_month)) % 2 === 0;
  }

  function housePaymentOf(itemId, month) {
    for (var i = 0; i < S.housePayments.length; i++) {
      var x = S.housePayments[i];
      if (x.item_id === itemId && x.due_month === month) return x;
    }
    return null;
  }

  // Dueño de un gasto fijo que es 100 % de una sola persona (o null si se reparte).
  function soleOwnerOf(item) {
    if (!item || item.split_tbd || !item.split_member) return null;
    if (item.split_pct === 100) return item.split_member;
    if (item.split_pct === 0) return otherId(item.split_member);
    return null;
  }

  // Aviso: el pago salió de la cuenta común (sin "quién pagó") pero el gasto es de una sola persona.
  // Devuelve el nombre de esa persona, o null si no hay nada que avisar.
  function commonPaidPersonal(item, pay) {
    if (!pay || pay.own_contribution) return null;
    return commonPersonalOwner(item, pay);
  }
  function commonPersonalOwner(item, pay) {
    if (!pay || pay.paid_by || houseOnCard(pay)) return null;
    var owner = soleOwnerOf(item);
    return owner ? memberName(owner) : null;
  }
  // Nombre del dueño si el pago salió de la cuenta común pero está marcado como cubierto con su aporte.
  function coveredBy(item, pay) {
    return pay && pay.own_contribution ? commonPersonalOwner(item, pay) : null;
  }
  // Pagos de gastos fijos del mes que salieron de la cuenta común siendo de una sola persona
  // (la misma condición que el aviso de Balance). who = nombre de la persona, o null para todos.
  function commonPersonalPays(month, who) {
    var out = [];
    S.housePayments.forEach(function (hp) {
      if (payMonth(hp) !== month || hp.paid_by || houseOnCard(hp)) return;
      var it = S.houseItems.filter(function (h) { return h.id === hp.item_id; })[0];
      var n = commonPaidPersonal(it, hp);
      if (it && n && (!who || n === who)) out.push({ item: it, pay: hp, amount: hp.amount_cents });
    });
    return out;
  }

  // Grupo de un gasto fijo: 'casa', 'ninos' o 'personal' (100 % de split_member, SQL 37).
  function houseGroupKey(it) {
    if (it.group_name === 'personal') return 'personal';
    return it.group_name === 'ninos' ? 'ninos' : 'casa';
  }
  // Nombre que se ve: Casa, Niños o "Personal <nombre actual>".
  // Gasto Personal cuya persona no es miembro del hogar (p. ej. un usuario antiguo).
  function houseOrphan(it) {
    return it.group_name === 'personal' && !S.members.some(function (m) { return m.user_id === it.split_member; });
  }
  function houseGroupLabel(it) {
    if (houseOrphan(it)) return 'Personal sin persona del hogar';
    if (it.group_name === 'personal') return 'Personal ' + memberName(it.split_member);
    return it.group_name === 'ninos' ? 'Niños' : 'Casa';
  }
  // Desde enero de 2027 los gastos personales no salen de la cuenta común.
  var PERSONAL_NO_COMMON_FROM = '2027-01';
  function personalNoCommon(it, month) {
    return !!it && it.group_name === 'personal' && month >= PERSONAL_NO_COMMON_FROM;
  }

  function splitLabel(item) {
    if (item.split_tbd) return 'Reparto a determinar';
    if (item.split_pct === 50) return '50 / 50';
    if (item.split_pct === 100) return '100 % ' + memberName(item.split_member);
    var other = 100 - item.split_pct;
    return item.split_pct + ' % ' + memberName(item.split_member) + ' / ' + other + ' % ' +
      (item.split_member === meId() ? partnerName() : memberName(meId()));
  }

  // Los meses van de nómina a nómina: desde el día cycle_day (Ajustes > Hogar) ya cuenta el mes siguiente.
  // Sin el SQL 22 se mantiene el día 28 de siempre.
  function cycleDay() {
    var d = S.household && S.household.cycle_day;
    return d ? d : 28;
  }

  // Día en que empieza un mes de nómina AAAA-MM: el que se haya movido a mano (tabla budget_cycles)
  // o, si no, el día cycle_day del mes anterior.
  function cycleStart(month) {
    var own = cycleOverride(month);
    if (own) return own;
    // Si el mes anterior tiene inicio ajustado, este empieza 30 días después.
    var before = cycleOverride(shiftMonth(month, -1));
    if (before) return addDays(before, 30);
    var prev = shiftMonth(month, -1);
    var last = new Date(parseInt(prev.slice(0, 4), 10), parseInt(prev.slice(5, 7), 10), 0).getDate();
    var d = Math.min(cycleDay(), last);
    if (d <= 1) return month + '-01';
    return prev + '-' + pad(d);
  }

  function cycleOverride(month) {
    for (var i = 0; i < S.budgetCycles.length; i++) {
      if (S.budgetCycles[i].month === month) return S.budgetCycles[i].start_date;
    }
    return null;
  }

  // Último día de un mes de nómina: el día antes de que empiece el siguiente.
  function cycleEnd(month) { return addDays(cycleStart(shiftMonth(month, 1)), -1); }

  // Mes de nómina al que pertenece una fecha AAAA-MM-DD.
  function cycleMonthOf(iso) {
    var m0 = iso.slice(0, 7);
    var next = shiftMonth(m0, 1);
    if (iso >= cycleStart(next)) return next;
    if (iso >= cycleStart(m0)) return m0;
    return shiftMonth(m0, -1);
  }

  function cycleFormHtml(month) {
    return '<form id="cycle-form" class="card form compact" data-month="' + esc(month) + '">' +
      '<h2>Fechas de ' + esc(monthLabel(month)) + '</h2>' +
      '<p class="muted">Pon el día en que empieza el periodo de gastos de este mes. Termina 30 días después, ' +
      'salvo que ajustes el inicio del mes siguiente. Los ingresos y gastos se cuentan según estas fechas.</p>' +
      '<label>Empieza el<input name="cstart" type="date" required value="' + cycleStart(month) + '"></label>' +
      '<label>Día de inicio habitual (para los meses que no ajustes)<input name="cday" type="number" min="1" max="31" inputmode="numeric" value="' + cycleDay() + '"></label>' +
      '<div class="item-actions"><button type="submit" class="btn primary">Guardar fechas</button>' +
      '<button type="button" class="btn" data-action="cycle-cancel">Cancelar</button></div></form>';
  }

  function saveCycle(form) {
    var month = form.getAttribute('data-month');
    var start = form.elements.cstart.value;
    if (!start) { toast('Pon la fecha de inicio', true); return; }
    var cd = parseInt(form.elements.cday.value, 10);
    setBusy(form, true);
    sb.from('budget_cycles').upsert(
      { household_id: S.householdId, month: month, start_date: start },
      { onConflict: 'household_id,month' }
    ).then(function (r) {
      if (r.error) throw r.error;
      if (cd >= 1 && cd <= 31 && cd !== cycleDay()) {
        return sb.from('households').update({ cycle_day: cd }).eq('id', S.householdId).then(function (h) {
          if (h.error) throw h.error;
        });
      }
    }).then(function () {
      S.cycleEdit = false;
      toast('Fechas del mes guardadas');
      return loadAll();
    }).then(function () {
      renderAll();
    }).catch(function (e) {
      setBusy(form, false);
      toast(/budget_cycles/.test(errMsg(e)) ? 'Falta ejecutar el SQL 24 en Supabase' : errMsg(e), true);
    });
  }

  // Mes de presupuesto de hoy.
  function budgetMonth() { return cycleMonthOf(todayIso()); }

  // Salida (versión 190): dinero que pasa de la cuenta común a la cuenta de una persona. No es un gasto.
  // En la base de datos se guarda como 'salida' con esta categoría y sin cuenta (sale del Santander);
  // la persona que lo recibe va en split_member. Aquí se lee como kind 'retirada' para que ningún cálculo la tome por gasto.
  var RETIRADA_CAT = 'Salida a cuenta personal';
  function readMovement(x) {
    if (x.kind !== 'salida' || x.category !== RETIRADA_CAT || x.member_id || x.house_item_id || !x.split_member) return x;
    return Object.assign({}, x, { kind: 'retirada', member_id: x.split_member });
  }

  // Mes en el que cuenta un movimiento de la cuenta común: el elegido a mano, o
  // para los ingresos (nóminas) el mes de nómina, y para las salidas el mes natural.
  function movementMonth(x) {
    if (x.budget_month) return x.budget_month;
    return cycleMonthOf(x.movement_date);
  }

  // Mes del Balance en el que cuenta el pago de un gasto fijo: el elegido a mano (budget_month, SQL 53) o el de su fecha.
  function payMonth(hp) { return hp.budget_month || cycleMonthOf(hp.paid_on); }
  // Opciones de "Pagado con el dinero de": automático (por la fecha) o un mes elegido a mano, del anterior al siguiente al del gasto.
  function budgetMonthOptions(due, selected) {
    var months = [shiftMonth(due, -1), due, shiftMonth(due, 1)];
    if (selected && months.indexOf(selected) < 0) months.push(selected);
    return '<option value=""' + (selected ? '' : ' selected') + '>Automático (por la fecha del pago)</option>' + months.map(function (m) {
      return '<option value="' + esc(m) + '"' + (m === selected ? ' selected' : '') + '>' + esc(monthLabel(m)) + '</option>';
    }).join('');
  }

  // Mes marcado a mano como "No aplica este mes" (house_items.skip_months, SQL 54).
  // Si ese mes ya tiene un pago, manda el pago: el gasto sí cuenta.
  function houseSkipped(it, month) {
    return !!it && Array.isArray(it.skip_months) && it.skip_months.indexOf(month) !== -1 && !housePaymentOf(it.id, month);
  }

  // Botón "No aplica este mes" / "Sí aplica este mes" de un gasto fijo en el mes que se ve.
  // Vacío si no procede: ya pagado, no toca ese mes o es el súper (va por tickets).
  function houseSkipBtnHtml(it, month, cls) {
    var skipped = houseSkipped(it, month);
    if (!skipped && (it.tickets || housePaymentOf(it.id, month) ||
        !houseEntries(month).some(function (en) { return en.item.id === it.id; }))) return '';
    return '<button type="button" class="' + cls + '" data-action="toggle-house-skip" data-id="' + esc(it.id) + '" data-month="' + esc(month) + '">' +
      (skipped ? '↩ Sí aplica este mes' : '🚫 No aplica este mes') + '</button>';
  }

  // Totales de gastos fijos del mes, con la misma lógica que el Balance: pagados, pendientes y total (pagados + pendientes).
  function houseMonthTotals(month) {
    var paid = 0, pend = 0, nPaid = 0, nPend = 0;
    houseEntries(month).forEach(function (en) {
      var pay = housePaymentOf(en.item.id, month);
      if (pay) { paid += pay.amount_cents; nPaid++; } else { pend += en.amount; nPend++; }
    });
    return { paid: paid, pend: pend, total: paid + pend, nPaid: nPaid, nPend: nPend };
  }

  // Cuotas de la casa que caen en un mes: { item, amount }
  function houseEntries(month) {
    var out = [];
    S.houseItems.forEach(function (it) {
      if (houseSkipped(it, month)) return;
      if (it.frequency === 'fraccionado') {
        S.houseSchedule.forEach(function (sc) {
          if (sc.item_id === it.id && sc.due_month === month) out.push({ item: it, amount: sc.amount_cents });
        });
      } else if (it.start_month && isDue(it, month)) {
        out.push({ item: it, amount: houseAmountFor(it, month), est: houseIsEstimate(it, month) });
      }
    });
    return out;
  }

  // Gastos ya activos en el periodo que este mes no tocan (p. ej. bimestrales): se muestran como "No aplica".
  function notAppliesItems(month, entries) {
    var due = {};
    entries.forEach(function (en) { due[en.item.id] = true; });
    var out = [];
    S.houseItems.forEach(function (it) {
      if (due[it.id]) return;
      if (it.frequency === 'fraccionado') {
        var months = S.houseSchedule.filter(function (x) { return x.item_id === it.id; })
          .map(function (x) { return x.due_month; }).sort();
        if (!months.length || month < months[0] || month > months[months.length - 1]) return;
      } else {
        if (!it.start_month || month < it.start_month) return;
        if (it.end_month && month > it.end_month) return;
      }
      out.push(it);
    });
    return out;
  }

  // Tickets de un gasto con seguimiento (supermercado) en un mes.
  function ticketsOf(itemId, month) {
    return S.movements.filter(function (x) {
      return x.house_item_id === itemId && movementMonth(x) === month;
    });
  }

  // Parte que lleva uid en un movimiento (en céntimos de porcentaje).
  function partPct(x, uid) {
    if (x.split_pct === 50) return 50;
    return x.split_member === uid ? x.split_pct : 100 - x.split_pct;
  }

  // Marca manual de "finalizado" del supermercado en un mes (solo en este dispositivo).
  function supCheckKey(itemId, month) { return 'supCheck:' + itemId + ':' + month; }
  function supCheckOn(itemId, month) {
    try { return localStorage.getItem(supCheckKey(itemId, month)) === '1'; } catch (e) { return false; }
  }
  function toggleSupCheck(itemId, month) {
    try {
      var k = supCheckKey(itemId, month);
      if (localStorage.getItem(k) === '1') localStorage.removeItem(k); else localStorage.setItem(k, '1');
    } catch (e) { toast('No se pudo guardar la marca', true); return; }
    renderAll();
  }

  function ticketBlockHtml(it, month) {
    var list = ticketsOf(it.id, month);
    var spent = 0, mine = 0, pt = 0;
    var p = partnerRow();
    var a = meId();
    var b = p ? p.user_id : null;
    list.forEach(function (x) {
      spent += x.amount_cents;
      mine += Math.round(x.amount_cents * partPct(x, a) / 100);
    });
    pt = spent - mine;
    var target = it.amount_cents;
    var myTarget = Math.round(target * partPct({ split_pct: it.split_pct, split_member: it.split_member }, a) / 100);
    var partnerTarget = target - myTarget;
    var left = target - spent;
    // Al tocar el bloque se despliega o se pliega el listado de compras añadidas.
    var editingHere = list.some(function (x) { return x.id === S.ticketEditId; });
    var open = !!S.ticketListOpen[it.id] || editingHere;
    // Fila compacta como el resto de gastos fijos: anillo con lo gastado, concepto, reparto y lo que queda,
    // y a la derecha hacer foto, subir foto y añadir gasto. Al tocarla se despliegan las compras.
    var pct = target ? Math.min(100, Math.round(spent * 100 / target)) : 0;
    var C = 2 * Math.PI * 9;
    var ring = '<span class="gx-ring' + (left < 0 ? ' over' : left === 0 ? ' done' : '') + '" title="' + pct + ' % gastado">' +
      '<svg viewBox="0 0 22 22"><circle class="trk" cx="11" cy="11" r="9"/><circle class="val" cx="11" cy="11" r="9" stroke-dasharray="' +
      (C * pct / 100).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 11 11)"/></svg></span>';
    // Marca manual: la pone Diego al tocar el anillo (no se pone sola). Queda como tilde azul.
    if (supCheckOn(it.id, month)) {
      ring = '<button type="button" class="gx-ring check" data-action="sup-check" data-id="' + esc(it.id) + '" data-month="' + esc(month) + '" title="Marcado a mano. Pulsa para quitar">✓</button>';
    } else {
      ring = '<button type="button" class="gx-ring-btn" data-action="sup-check" data-id="' + esc(it.id) + '" data-month="' + esc(month) + '" title="Pulsa para marcar como finalizado">' + ring + '</button>';
    }
    var det = '';
    if (open) {
      det = '<div class="gx-line">Gastado <b>' + GF.formatCents(spent) + '</b> de ' + GF.formatCents(target) + ' en ' + list.length +
        (list.length === 1 ? ' compra' : ' compras') + ' · <span class="gx-tag">' + esc(shortSplit(it)) + '</span></div><div class="gx-line"><span' + (mine > myTarget ? ' class="over-budget"' : '') + '>' + esc(memberName(a)) + ': gastado <b>' +
        GF.formatCents(mine) + '</b> de ' + GF.formatCents(myTarget) + '</span>' +
        (b ? ' · <span' + (pt > partnerTarget ? ' class="over-budget"' : '') + '>' + esc(memberName(b)) + ': gastado <b>' +
          GF.formatCents(pt) + '</b> de ' + GF.formatCents(partnerTarget) + '</span>' : '') + '</div>';
      if (!list.length) det += '<div class="gx-line">Aún no hay compras este mes.</div>';
    }
    var icon = function (action, svg, label, on) {
      return '<button type="button" class="gx-pen' + (on ? ' on' : '') + '" data-action="' + action + '" data-id="' + esc(it.id) +
        '" aria-label="' + label + '" title="' + label + '">' + svg + '</button>';
    };
    var html = gxRowHtml({
      cls: 'tk-row' + (left > 0 ? ' house-pending' : ''), check: ring, toggle: 'toggle-ticket-list', id: it.id, open: open,
      title: esc(it.name),
      tag: '',
      // Mientras quede presupuesto, a la derecha sale lo que falta por gastar (en naranja) y debajo el total.
      date: left > 0 ? 'queda de ' + GF.formatCents(target)
        : '<span' + (left < 0 ? ' class="over-budget"' : '') + '>' + (left === 0 ? 'gastado todo' : 'te pasaste ' + GF.formatCents(-left)) + '</span>',
      amount: GF.formatCents(left > 0 ? left : target),
      edit: '<div class="gx-icons">' + icon('scan-ticket', ICON_CAM, 'Hacer foto del ticket') + icon('scan-ticket-gallery', ICON_TICKET, 'Subir foto del ticket') +
        icon('add-ticket', S.ticketItemId === it.id ? ICON_CLOSE : ICON_PLUS, S.ticketItemId === it.id ? 'Cerrar' : 'Añadir gasto', S.ticketItemId === it.id) + '</div>',
      detail: det
    });
    if (S.ticketItemId === it.id) {
      html += '<form id="ticket-form" class="card form compact">' +
        '<input type="hidden" name="tid" value="' + esc(it.id) + '">' +
        '<label>Importe (€)<input name="tamount" inputmode="decimal" required placeholder="0,00"></label>' +
        '<label>Fecha<input name="tdate" type="date" required value="' + todayIso() + '"></label>' +
        '<label>Quién pagó<select name="tpaidby">' + payerOptions(null) + '</select></label>' +
        '<label>Cómo<select name="tmethod">' + methodOptions(null) + '</select></label>' +
        '<label>Nota (opcional)<input name="tdesc" maxlength="80" placeholder="Ej: ticket 12 de diciembre"></label>' +
        '<button type="submit" class="btn primary block">Guardar gasto</button>' +
        '</form>';
    }
    var pencil = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/></svg>';
    if (!open) return html;
    list.forEach(function (x) {
      // Editor de la línea: se abre en el mismo sitio, con Guardar y Cancelar.
      if (S.ticketEditId === x.id) {
        html += '<form id="ticket-edit-form" class="card form compact" data-id="' + esc(x.id) + '">' +
          '<label>Nombre<input name="tedesc" maxlength="80" required value="' + esc(x.description || it.name) + '"></label>' +
          '<label>Importe (€)<input name="teamount" inputmode="decimal" required value="' + GF.centsToInput(x.amount_cents) + '"></label>' +
          '<label>Fecha<input name="tedate" type="date" required value="' + esc(x.movement_date) + '"></label>' +
          '<label>Quién pagó<select name="tepaidby">' + payerOptions(x.member_id) + '</select></label>' +
          '<label>Cómo<select name="temethod">' + methodOptions(x.payment_method) + '</select></label>' +
          '<div class="item-actions"><button type="submit" class="btn primary">Guardar</button>' +
          '<button type="button" class="btn" data-action="cancel-ticket-edit">Cancelar</button></div></form>';
        return;
      }
      // Cada compra en una línea compacta: fecha, quién y cómo, importe, lápiz, ticket y papelera.
      var showDesc = x.description && x.description !== it.name;
      html += '<div class="tk-line"><div class="tk-line-main">' +
        (showDesc ? '<div class="tk-line-t">' + esc(x.description) + '</div>' : '') +
        '<div class="tk-line-s">' + fmtDate(x.movement_date) + ' · ' + accountTagHtml(x.member_id) +
        (x.payment_method ? ' · ' + esc(x.payment_method) : '') + '</div></div>' +
        '<div class="tk-line-a">' + GF.formatCents(x.amount_cents) + '</div>' +
        (x.receipt_path ? '<button type="button" class="gx-pen" data-action="view-receipt" data-path="' + esc(x.receipt_path) + '" aria-label="Ver ticket" title="Ver ticket">' + ICON_TICKET + '</button>' : '') +
        '<button type="button" class="gx-pen" data-action="edit-ticket-line" data-id="' + esc(x.id) + '" aria-label="Editar" title="Editar">' + pencil + '</button>' +
        '<button type="button" class="gx-pen danger" data-action="delete-movement" data-id="' + esc(x.id) + '" aria-label="Borrar" title="Borrar">' + TRASH_SVG + '</button></div>';
    });
    return html;
  }

  // Guarda los cambios de una línea de supermercado ya creada.
  function saveTicketEdit(form) {
    var id = form.getAttribute('data-id');
    var desc = form.elements.tedesc.value.trim();
    if (!desc) { toast('Pon un nombre', true); return; }
    var cents = GF.parseEuros(form.elements.teamount.value);
    if (cents === null || cents <= 0) { toast('Importe no válido', true); return; }
    var date = form.elements.tedate.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha no válida', true); return; }
    setBusy(form, true);
    sb.from('account_movements').update({
      description: desc,
      amount_cents: cents,
      movement_date: date,
      member_id: form.elements.tepaidby.value || null,
      payment_method: form.elements.temethod.value || null
    }).eq('id', id).select('id').single().then(function (r) {
      if (r.error) throw r.error;
      S.ticketEditId = null;
      toast('Cambios guardados');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab(S.tab);
    }).catch(function (e) { failForm(form, e); });
  }

  function saveTicket(form) {
    var cents = GF.parseEuros(form.elements.tamount.value);
    if (cents === null || cents <= 0) { toast('Importe no válido', true); return; }
    var date = form.elements.tdate.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha no válida', true); return; }
    var item = null;
    S.houseItems.forEach(function (x) { if (x.id === form.elements.tid.value) item = x; });
    if (!item) return;
    setBusy(form, true);
    sb.from('account_movements').insert({
      household_id: S.householdId,
      kind: 'salida',
      amount_cents: cents,
      movement_date: date,
      member_id: form.elements.tpaidby.value || null,
      description: form.elements.tdesc.value.trim() || item.name,
      category: 'Alimentación',
      split_pct: item.split_pct,
      split_member: item.split_member,
      payment_method: form.elements.tmethod.value || null,
      house_item_id: item.id,
      created_by: meId()
    }).then(function (r) {
      if (r.error) throw r.error;
      S.ticketItemId = null;
      toast('Gasto añadido');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('casa');
    }).catch(function (e) { failForm(form, e); });
  }

  // ---------- lectura de tickets con Gemini ----------
  var GEMINI_KEY = 'gf_gemini_key';
  // Sin nombres fijos de modelo: el modelo sale siempre de la lista que Google devuelve para tu clave.
  // Solo 4 datos (el resto se rellena a mano): así la respuesta es mínima y llega en pocos segundos.
  var TICKET_PROMPT = 'Lee este ticket de compra de España y devuelve SOLO un JSON con 4 campos: ' +
    'store (nombre de la cadena o comercio, por ejemplo Lidl, Ahorramas, Mercadona), ' +
    'date (fecha de la compra en formato YYYY-MM-DD), ' +
    'total_eur (importe TOTAL pagado, número con punto decimal), ' +
    'card_last4 (últimos 4 dígitos de la tarjeta si aparecen, por ejemplo de ************3939 sería 3939; si no, null). ' +
    'No incluyas las líneas de productos. Si no ves un dato, pon null.';

  // "LIDL SUPERMERCADOS S.A.U" -> "Supermercado Lidl".
  var SUPER_CHAINS = [['lidl', 'Lidl'], ['ahorramas', 'Ahorramas'], ['mercadona', 'Mercadona'], ['carrefour', 'Carrefour'],
    ['aldi', 'Aldi'], ['alcampo', 'Alcampo'], ['eroski', 'Eroski'], ['hipercor', 'Hipercor'], ['supercor', 'Supercor'],
    ['consum', 'Consum'], ['dia', 'Dia'], ['bm supermercados', 'BM'], ['simply', 'Simply'], ['coviran', 'Covirán'],
    ['gadis', 'Gadis'], ['froiz', 'Froiz'], ['condis', 'Condis'], ['caprabo', 'Caprabo'], ['bonpreu', 'Bonpreu'],
    ['spar', 'Spar'], ['masymas', 'Masymas'], ['hiperusera', 'Hiperusera'], ['family cash', 'Family Cash']];
  function storeName(raw) {
    var s = String(raw || '').trim();
    var low = s.toLowerCase().normalize ? s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s.toLowerCase();
    for (var i = 0; i < SUPER_CHAINS.length; i++) {
      if (new RegExp('(^|[^a-z])' + SUPER_CHAINS[i][0].replace(' ', '\\s*') + '([^a-z]|$)').test(low.replace(/\s+/g, ' '))) {
        return 'Supermercado ' + SUPER_CHAINS[i][1];
      }
    }
    return s;
  }

  function geminiKey() {
    try { return localStorage.getItem(GEMINI_KEY) || ''; } catch (e) { return ''; }
  }

  function saveGeminiKey(form) {
    var k = $('gemini-key').value.trim();
    try {
      if (k) localStorage.setItem(GEMINI_KEY, k); else localStorage.removeItem(GEMINI_KEY);
    } catch (e) { toast('No se pudo guardar la clave en este móvil', true); return; }
    toast(k ? 'Clave guardada en este móvil' : 'Clave borrada');
    $('gemini-key').value = '';
  }

  // Muestra en Ajustes qué modelo usaría la app con esta clave (y la versión de la app que se está ejecutando).
  function checkGemini() {
    var key = geminiKey();
    var out = $('gemini-model');
    if (!key) { out.textContent = 'Sin clave propia: los tickets se leen en el servidor con la clave de la app (versión ' + verLabel(APP_VERSION) + ').'; return; }
    S.geminiModels = null;
    out.textContent = 'Consultando modelos...';
    pickGeminiModels(key, function (err, list) {
      out.textContent = err ? err.message : ('Modelo que usa la app: ' + list[0] + ' (app versión ' + verLabel(APP_VERSION) + ')');
    });
  }

  // Pide a Google la lista de modelos de esta clave y elige los de visión que sirvan para generateContent.
  function pickGeminiModels(key, cb, signal) {
    if (S.geminiModels) { cb(null, S.geminiModels); return; }
    fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(key),
      signal ? { signal: signal } : undefined)
      .then(function (res) {
        return res.text().then(function (body) {
          if (!res.ok) {
            var detail = '';
            try { detail = JSON.parse(body).error.message; } catch (e) { detail = body.slice(0, 160); }
            cb(new Error('No pude listar los modelos de Gemini (código ' + res.status + '): ' + detail));
            return;
          }
          var list = (JSON.parse(body).models || []).filter(function (m) {
            var methods = m.supportedGenerationMethods || [];
            var name = String(m.name || '').replace('models/', '');
            // Solo modelos estables (sin preview ni experimental) de uso general, que no sean de audio, imagen o voz.
            return methods.indexOf('generateContent') >= 0 && /^gemini-\d/.test(name) &&
              /flash/.test(name) && !/preview|exp|tts|image|embedding|live|audio|thinking/.test(name);
          }).map(function (m) { return String(m.name).replace('models/', ''); });
          list = sortGeminiModels(list);
          if (!list.length) { cb(new Error('Tu clave no tiene ningún modelo de Gemini con visión disponible.')); return; }
          S.geminiModels = list;
          cb(null, list);
        });
      }).catch(function (e) { cb(new Error('Sin conexión con Gemini: ' + errMsg(e))); });
  }

  // Primero los modelos estables y probados para leer tickets; luego el resto, del más nuevo al más antiguo.
  var GEMINI_PREFERRED = ['gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-3.5-flash', 'gemini-3.8-flash'];
  function sortGeminiModels(list) {
    var ver = function (n) { return parseFloat((n.match(/gemini-(\d+(\.\d+)?)/) || [0, '0'])[1]); };
    return list.slice().sort(function (a, b) {
      var pa = GEMINI_PREFERRED.indexOf(a), pb = GEMINI_PREFERRED.indexOf(b);
      if (pa < 0) pa = 99;
      if (pb < 0) pb = 99;
      if (pa !== pb) return pa - pb;
      if (/lite/.test(a) !== /lite/.test(b)) return /lite/.test(a) ? 1 : -1;
      return ver(b) - ver(a);
    });
  }

  // Forma fija de la respuesta: así Gemini no se enrolla ni se queda generando espacios sin fin.
  var TICKET_SCHEMA = {
    type: 'OBJECT',
    properties: {
      store: { type: 'STRING', nullable: true },
      date: { type: 'STRING', nullable: true },
      total_eur: { type: 'NUMBER', nullable: true },
      card_last4: { type: 'STRING', nullable: true }
    }
  };

  // plain: petición mínima, por si un modelo no acepta el esquema o el ajuste de razonamiento.
  function geminiRequestBody(model, b64, plain) {
    var gc = { responseMimeType: 'application/json', maxOutputTokens: 4096 };
    if (!plain) {
      gc.responseSchema = TICKET_SCHEMA;
      // Razonamiento corto: leer un ticket no necesita pensar mucho y así tarda segundos, no minutos.
      if (/^gemini-2\.5-flash/.test(model)) gc.thinkingConfig = { thinkingBudget: 0 };
      else if (/^gemini-([3-9]|\d\d)/.test(model)) gc.thinkingConfig = { thinkingLevel: 'low' };
    }
    return JSON.stringify({
      contents: [{ parts: [{ text: TICKET_PROMPT }, { inline_data: { mime_type: 'image/jpeg', data: b64 } }] }],
      generationConfig: gc
    });
  }

  // Saca el JSON del ticket de la respuesta de Gemini (ignora las partes de "pensamiento").
  function parseGeminiTicket(json) {
    var cand = (json.candidates || [])[0] || {};
    var text = ((cand.content || {}).parts || []).filter(function (p) { return p.text && !p.thought; })
      .map(function (p) { return p.text; }).join('');
    if (!text) throw new Error('respuesta vacía' + (cand.finishReason ? ' (' + cand.finishReason + ')' : ''));
    return JSON.parse(text.replace(/^\s*```(json)?\s*|\s*```\s*$/g, '').trim());
  }

  var GEMINI_MODEL_TIMEOUT_S = 35;

  // Llama a Gemini con el primer modelo de la lista que responda. Si un modelo no existe (404), va saturado
  // (503/429) o tarda más de GEMINI_MODEL_TIMEOUT_S segundos, se prueba el siguiente.
  // signal: permite cancelar la lectura (botón Cancelar o tiempo máximo agotado).
  // onStep: avisa de qué modelo se está probando, para mostrarlo en pantalla.
  function askGemini(key, b64, idx, cb, retried, signal, onStep, plain) {
    if (signal && signal.aborted) return;
    if (!S.geminiModels) {
      if (onStep) onStep('buscando modelos', 0);
      pickGeminiModels(key, function (err) {
        if (err) { cb(err); return; }
        askGemini(key, b64, 0, cb, false, signal, onStep);
      }, signal);
      return;
    }
    var models = S.geminiModels;
    if (idx >= models.length) { cb(new Error('Ningún modelo de Gemini respondió a tiempo. Prueba más tarde.')); return; }
    var model = models[idx];
    var next = function () { askGemini(key, b64, idx + 1, cb, retried, signal, onStep); };
    if (onStep) onStep(model, idx + 1);
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timedOut = false;
    var timer = setTimeout(function () { timedOut = true; if (ctrl) ctrl.abort(); }, GEMINI_MODEL_TIMEOUT_S * 1000);
    var onOuterAbort = function () { if (ctrl) ctrl.abort(); };
    if (signal && signal.addEventListener) signal.addEventListener('abort', onOuterAbort);
    var cleanup = function () {
      clearTimeout(timer);
      if (signal && signal.removeEventListener) signal.removeEventListener('abort', onOuterAbort);
    };
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model +
      ':generateContent?key=' + encodeURIComponent(key);
    fetch(url, {
      method: 'POST',
      signal: ctrl ? ctrl.signal : undefined,
      headers: { 'Content-Type': 'application/json' },
      body: geminiRequestBody(model, b64, plain)
    }).then(function (res) {
      return res.text().then(function (body) {
        cleanup();
        if (signal && signal.aborted) return;
        var busy = res.status === 503 || res.status === 429;
        if (res.status === 400 && !plain) {
          // El modelo no acepta algún ajuste: se repite la petición sin esquema ni razonamiento.
          return askGemini(key, b64, idx, cb, retried, signal, onStep, true);
        }
        if ((res.status === 404 || busy) && idx + 1 < models.length) return next();
        if (busy && !retried) {
          return setTimeout(function () { askGemini(key, b64, 0, cb, true, signal, onStep); }, 2500);
        }
        if (!res.ok) {
          var detail = '';
          try { detail = JSON.parse(body).error.message; } catch (e) { detail = body.slice(0, 160); }
          cb(new Error('Gemini (modelo ' + model + ', app versión ' + verLabel(APP_VERSION) + ') respondió error ' + res.status + ': ' + detail));
          return;
        }
        var data;
        try {
          data = parseGeminiTicket(JSON.parse(body));
        } catch (e) {
          if (idx + 1 < models.length) return next();
          cb(new Error('No pude leer la respuesta de Gemini (modelo ' + model + '): ' + errMsg(e)));
          return;
        }
        cb(null, data, model);
      });
    }).catch(function (e) {
      cleanup();
      if (signal && signal.aborted) return;
      if (timedOut) {
        if (idx + 1 < models.length) return next();
        cb(new Error('Gemini (modelo ' + model + ') no respondió en ' + GEMINI_MODEL_TIMEOUT_S + ' segundos.'));
        return;
      }
      cb(new Error('Sin conexión con Gemini: ' + errMsg(e)));
    });
  }

  // Reduce la foto para que pese poco y devuelve la parte base64 en JPEG.
  function imageToBase64(file, cb) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        // Si algo falla al reducir la foto, se avisa en vez de quedarse esperando para siempre.
        var b64;
        try {
          // Hasta ~3 megapíxeles y 4096 px de lado: los tickets largos (capturas de la app del súper)
          // seguían siendo ilegibles al reducirlos a 1280 px de alto.
          var scale = Math.min(1, Math.sqrt(3000000 / (img.width * img.height)), 4096 / Math.max(img.width, img.height));
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          b64 = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
        } catch (e) {
          cb(new Error('No se pudo preparar la foto: ' + errMsg(e)));
          return;
        }
        if (!b64) { cb(new Error('No se pudo preparar la foto')); return; }
        cb(null, b64);
      };
      img.onerror = function () { cb(new Error('No se pudo abrir la foto')); };
      img.src = reader.result;
    };
    reader.onerror = function () { cb(new Error('No se pudo leer la foto')); };
    reader.readAsDataURL(file);
  }

  // Sin clave propia en el móvil, el ticket se lee en el servidor (función "leer-ticket" de Supabase).
  // Modelos que se piden al servidor, uno por llamada, para poder enseñar cuál se está probando.
  var SERVER_MODELS = ['gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];

  // Llama a la función del servidor con un modelo concreto. cb(err, data, model, retry):
  // retry = true si conviene probar con el siguiente modelo.
  function askServerOnce(b64, model, attempt, signal, cb) {
    var done = false;
    var finish = function (err, data, used, retry) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      cb(err, data, used, retry);
    };
    var timer = setTimeout(function () {
      finish(new Error(model + ': sin respuesta en ' + GEMINI_MODEL_TIMEOUT_S + ' s'), null, model, true);
    }, GEMINI_MODEL_TIMEOUT_S * 1000);
    var opts = { body: { image: b64, mime: 'image/jpeg', model: model, attempt: attempt } };
    if (signal) opts.signal = signal;
    var off = 'Esta instalación no tiene lectura de tickets en el servidor. Pon tu propia clave de Gemini en Ajustes > Lectura de tickets.';
    sb.functions.invoke('leer-ticket', opts).then(function (r) {
      if (!r.error) {
        var d = r.data || {};
        if (!d.data) { finish(new Error(model + ': respuesta vacía del servidor'), null, d.model || model, true); return; }
        finish(null, d.data, d.model || model);
        return;
      }
      var ctx = r.error.context;
      if (ctx && ctx.status === 404) { finish(new Error(off)); return; }
      if (ctx && ctx.json) {
        var status = ctx.status;
        ctx.json().then(function (j) {
          var m = (j && j.error) || r.error.message;
          if (/GEMINI_API_KEY/.test(m)) { finish(new Error(off)); return; }
          var retry = !!(j && j.retry) || status === 502 || status === 503 || status === 504;
          finish(new Error(((j && j.model) || model) + ': ' + m), null, model, retry);
        }, function () { finish(new Error(model + ': ' + r.error.message), null, model, true); });
        return;
      }
      finish(new Error(/Failed to send/.test(r.error.message) ? off : model + ': ' + r.error.message));
    }).catch(function (e) { finish(new Error(model + ': ' + errMsg(e)), null, model, true); });
  }

  // Sin clave propia en el móvil, el ticket se lee en el servidor (función "leer-ticket" de Supabase).
  function askServer(b64, cb, signal, onStep) {
    var tries = [];
    var go = function (i) {
      if (signal && signal.aborted) return;
      if (i >= SERVER_MODELS.length) {
        cb(new Error('Ningún modelo pudo leer el ticket. ' + tries.join(' · ')));
        return;
      }
      if (onStep) onStep(SERVER_MODELS[i], i + 1);
      askServerOnce(b64, SERVER_MODELS[i], i + 1, signal, function (err, data, used, retry) {
        if (signal && signal.aborted) return;
        if (!err) { cb(null, data, used); return; }
        tries.push(err.message);
        if (retry) go(i + 1); else cb(err);
      });
    };
    go(0);
  }

  // Lectura en curso: se puede cancelar y tiene un tiempo máximo, para que nunca se quede colgada.
  var TICKET_TIMEOUT_S = 90;
  var ticketJob = null;

  function stopTicketJob() {
    var job = ticketJob;
    ticketJob = null;
    if (job) {
      clearTimeout(job.timer);
      clearInterval(job.tick);
      if (job.ctrl) { try { job.ctrl.abort(); } catch (e) {} }
    }
    var box = document.getElementById('ticket-reading');
    if (box) box.parentNode.removeChild(box);
  }

  // Aviso fijo en el centro de la pantalla: se ve aunque estés más abajo en la página.
  function showTicketReading(job) {
    var box = document.createElement('div');
    box.id = 'ticket-reading';
    box.className = 'ticket-reading';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-live', 'polite');
    box.innerHTML = '<div class="ticket-reading-card">' +
      '<div class="ticket-reading-spin" aria-hidden="true"></div>' +
      '<p class="ticket-reading-title">Leyendo el ticket…</p>' +
      '<p class="ticket-reading-sub muted" id="ticket-reading-sub">Preparando la foto</p>' +
      '<p class="ticket-reading-hint muted">Suele tardar entre 5 y 20 segundos</p>' +
      '<p class="ticket-reading-model muted" id="ticket-reading-model"></p>' +
      '<button type="button" class="btn block" id="ticket-reading-cancel">Cancelar lectura</button></div>';
    document.body.appendChild(box);
    document.getElementById('ticket-reading-cancel').onclick = cancelTicketRead;
    job.tick = setInterval(function () {
      var sub = document.getElementById('ticket-reading-sub');
      if (!sub) return;
      var secs = Math.round((Date.now() - job.started) / 1000);
      sub.textContent = (job.step ? job.step + ' · ' : '') + secs + ' s' +
        (secs < 25 ? '' : ' · tarda más de lo normal (se para sola a los ' + TICKET_TIMEOUT_S + ' s)');
      var mod = document.getElementById('ticket-reading-model');
      if (mod) mod.textContent = job.model ? 'Modelo: ' + job.model + (job.attempt > 1 ? ' (intento ' + job.attempt + ')' : '') +
        ' · ' + job.via + ' · ' + Math.round((Date.now() - job.modelSince) / 1000) + ' s' : '';
    }, 1000);
  }

  function cancelTicketRead() {
    if (!ticketJob) return;
    stopTicketJob();
    S.ticketRead = null;
    renderTab();
    toast('Lectura del ticket cancelada');
  }

  // Lleva la pantalla hasta la tarjeta con el resultado (o el error), que está arriba de la pestaña.
  function scrollToTicketResult() {
    var list = document.querySelectorAll('.ticket-result');
    for (var i = 0; i < list.length; i++) {
      if (list[i].offsetParent !== null) {
        list[i].scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
  }

  function readTicketFile(file) {
    stopTicketJob();
    var key = geminiKey();
    var fromSuper = !!S.ticketTargetId;
    S.ticketTargetId = null;
    var job = {
      started: Date.now(),
      ctrl: typeof AbortController !== 'undefined' ? new AbortController() : null,
      step: 'Preparando la foto'
    };
    ticketJob = job;
    S.ticketRead = { status: 'loading', file: file, fromSuper: fromSuper };
    renderTab();
    showTicketReading(job);
    var finish = function (err, data, model) {
      if (ticketJob !== job) return; // ya cancelada o caducada: se ignora la respuesta tardía
      stopTicketJob();
      var secs = Math.round((Date.now() - job.started) / 1000);
      S.ticketRead = err ? { status: 'error', message: err.message, info: job.via + ' · ' + secs + ' s · app ' + verLabel(APP_VERSION) } :
        { status: 'ok', data: data || {}, file: file, fromSuper: fromSuper,
          info: 'Leído con ' + (model || '?') + ' · ' + job.via + ' · ' + secs + ' s' };
      renderTab();
      scrollToTicketResult();
    };
    job.timer = setTimeout(function () {
      finish(new Error('La lectura del ticket tardó más de ' + TICKET_TIMEOUT_S + ' segundos y se ha parado ' +
        '(se quedó en: ' + job.step + (job.model ? ', modelo ' + job.model : '') + '). Revisa la conexión y prueba otra vez.'));
    }, TICKET_TIMEOUT_S * 1000);
    imageToBase64(file, function (err, b64) {
      if (ticketJob !== job) return;
      if (err) { finish(err); return; }
      var signal = job.ctrl ? job.ctrl.signal : null;
      var onStep = function (model, attempt) {
        job.model = model;
        job.attempt = attempt;
        job.modelSince = Date.now();
      };
      job.step = 'Leyendo con Gemini';
      if (key) {
        job.via = 'con tu clave';
        askGemini(key, b64, 0, finish, false, signal, onStep);
      } else {
        job.via = 'vía servidor';
        askServer(b64, finish, signal, onStep);
      }
    });
  }

  // El almacén admite 10 MB por foto. Las cámaras de mucha resolución pueden pasarse: solo entonces se reduce a ~12 MP.
  function fitUpload(file) {
    if (!(file.size > 9500000)) return Promise.resolve(file);
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var done = function (f) { URL.revokeObjectURL(url); resolve(f || file); };
      var img = new Image();
      img.onload = function () {
        try {
          var scale = Math.min(1, Math.sqrt(12000000 / (img.width * img.height)));
          var canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(done, 'image/jpeg', 0.9);
        } catch (e) { done(null); }
      };
      img.onerror = function () { done(null); };
      img.src = url;
    });
  }

  // Tarjeta por sus últimos 4 dígitos.
  // Elige forma de pago y quién paga por las 4 últimas cifras de la tarjeta del ticket.
  function cardInfo(last4) {
    var m = last4 ? payMethods().filter(function (x) { return x.last4 === last4; })[0] : null;
    if (m) return { payer: m.owner || '', method: m.name };
    if (!S.payMethods || !S.payMethods.length) {
      if (last4 === '1039') return { payer: meId(), method: 'Tarjeta Diego' };
      if (last4 === '3939' || last4 === '9086') return { payer: '', method: 'Tarjeta Común' };
    }
    return { payer: '', method: payMethods()[0] ? payMethods()[0].name : 'Domiciliado' };
  }

  function ticketConfirmHtml() {
    var r = S.ticketRead;
    if (!r) return '';
    // Mientras lee, el aviso con "Cancelar lectura" va fijo en pantalla (showTicketReading).
    if (r.status === 'loading') return '';
    if (r.status === 'error') return '<div class="card ticket-result"><p>' + esc(r.message) + '</p>' +
      (r.info ? '<p class="muted ticket-info">' + esc(r.info) + '</p>' : '') +
      '<button type="button" class="btn block" data-action="close-ticket">Cerrar</button></div>';
    var d = r.data || {};
    var last4 = d.card_last4 ? String(d.card_last4).replace(/\D/g, '').slice(-4) : '';
    var card = cardInfo(last4.length === 4 ? last4 : '');
    var store = storeName(d.store);
    var isSuper = r.fromSuper || /^Supermercado /.test(store) || /supermerc/i.test(store);
    var total = typeof d.total_eur === 'string' ? parseFloat(d.total_eur.replace(/[^\d,.-]/g, '').replace(',', '.')) : d.total_eur;
    var amount = typeof total === 'number' && isFinite(total) ? GF.centsToInput(Math.round(total * 100)) : '';
    var me = meId();
    var p = partnerRow();
    return '<form id="ticket-confirm-form" class="card form compact ticket-result">' +
      '<h2>Revisa el ticket</h2>' +
      '<label>Comercio<input name="tcstore" value="' + esc(store) + '"></label>' +
      '<label>Fecha<input name="tcdate" type="date" value="' + esc(d.date || todayIso()) + '" required></label>' +
      '<label>Importe (€)<input name="tcamount" inputmode="decimal" value="' + esc(amount) + '" required></label>' +
      '<label>Quién pagó<select name="tcpaidby">' + payerOptions(card.payer || null) + '</select></label>' +
      '<label>Cómo<select name="tcmethod">' + methodOptions(card.method) + '</select></label>' +
      // Supermercado a la izquierda; categoría y reparto (pequeños) a la derecha, solo si no es supermercado.
      '<div class="tc-row"><label class="tc-super"><input type="checkbox" name="tcsuper"' + (isSuper ? ' checked' : '') + '> Supermercado</label>' +
      '<div class="tc-extra"' + (isSuper ? ' hidden' : '') + '>' +
      '<select name="tccat" aria-label="Categoría">' +
      GF.CATEGORIES.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('') +
      '</select>' +
      '<select name="tcsplit" aria-label="Reparto">' + splitOptionsHtml(true, '50|') + '</select></div></div>' +
      '<p class="muted">Revisa el importe antes de guardar.' +
      (last4.length === 4 ? ' Tarjeta terminada en ' + esc(last4) + '.' : '') + '</p>' +
      (r.info ? '<p class="muted ticket-info">' + esc(r.info) + '</p>' : '') +
      '<button type="submit" class="btn primary block">Guardar gasto</button>' +
      '<button type="button" class="btn block" data-action="close-ticket">Cancelar</button>' +
      '</form>';
  }

  function saveTicketRead(form) {
    var cents = GF.parseEuros(form.elements.tcamount.value);
    if (cents === null || cents <= 0) { toast('Importe no válido', true); return; }
    var date = form.elements.tcdate.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha no válida', true); return; }
    var supermarket = form.elements.tcsuper.checked;
    var item = null;
    if (supermarket) {
      S.houseItems.forEach(function (x) { if (x.tickets) item = x; });
      if (!item) { toast('No encuentro el gasto Supermercado en Casa', true); return; }
    }
    var parts = form.elements.tcsplit.value.split('|');
    var payload = {
      household_id: S.householdId,
      kind: 'salida',
      amount_cents: cents,
      movement_date: date,
      member_id: form.elements.tcpaidby.value || null,
      description: form.elements.tcstore.value.trim() || (supermarket ? 'Supermercado' : 'Ticket'),
      category: supermarket ? 'Alimentación' : form.elements.tccat.value,
      split_pct: supermarket ? item.split_pct : parseInt(parts[0], 10),
      split_member: supermarket ? item.split_member : (parts[1] || null),
      payment_method: form.elements.tcmethod.value || null,
      house_item_id: supermarket ? item.id : null,
      created_by: meId()
    };
    if (!supermarket && parts[0] === 'tbd') applySplit(payload, 'tbd|', S.movements);
    var file = S.ticketRead && S.ticketRead.file;
    setBusy(form, true);
    sb.from('account_movements').insert(payload).select('id').single().then(function (r) {
      if (r.error) throw r.error;
      if (!file) return null;
      var ext = (file.name && file.name.split('.').pop()) || 'jpg';
      var path = S.householdId + '/' + r.data.id + '.' + ext.toLowerCase();
      return fitUpload(file).then(function (f) {
        return sb.storage.from('tickets').upload(path, f, { upsert: true, contentType: f.type || 'image/jpeg' });
      }).then(function (up) {
        if (up.error) throw up.error;
        return sb.from('account_movements').update({ receipt_path: path }).eq('id', r.data.id);
      }).then(function (u) { if (u.error) throw u.error; });
    }).then(function () {
      S.ticketRead = null;
      toast('Gasto guardado');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab(S.tab);
    }).catch(function (e) { failForm(form, e); });
  }

  // Sube la foto del ticket de un pago de Casa (house_payments.receipt_path, archivo 28).
  function uploadPayReceipt(payId, file) {
    var ext = ((file.name && file.name.split('.').pop()) || 'jpg').toLowerCase();
    var path = S.householdId + '/pago-' + payId + '.' + ext;
    return sb.storage.from('tickets').upload(path, file, { upsert: true, contentType: file.type || 'image/jpeg' })
      .then(function (up) {
        if (up.error) throw up.error;
        return sb.from('house_payments').update({ receipt_path: path }).eq('id', payId);
      }).then(function (u) {
        if (u.error) throw new Error(/receipt_path/.test(u.error.message) ? 'Falta ejecutar el SQL 28 en Supabase' : u.error.message);
      });
  }

  function viewReceipt(path) {
    sb.storage.from('tickets').createSignedUrl(path, 300).then(function (r) {
      if (r.error) throw r.error;
      window.open(r.data.signedUrl, '_blank');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // Mes que se está viendo en Casa y Deudas (por defecto, el de presupuesto).
  function viewMonth() {
    return S.viewMonth || budgetMonth();
  }

  function shiftMonth(ym, delta) {
    var idx = monthIndex(ym) + delta;
    var y = Math.floor(idx / 12);
    var m = idx % 12 + 1;
    return y + '-' + pad(m);
  }

  function monthNavHtml(month) {
    return '<div class="month-nav">' +
      '<button type="button" class="btn" data-action="month-prev">‹ Anterior</button>' +
      '<div class="month-mid"><b>' + esc(monthLabel(month)) + '</b>' +
      '<button type="button" class="btn mini month-today" data-action="month-today">Mes actual</button></div>' +
      '<button type="button" class="btn" data-action="month-next">Siguiente ›</button>' +
      '</div>';
  }

  function houseUnset() {
    return S.houseItems.filter(function (it) {
      if (it.frequency === 'fraccionado') {
        return !S.houseSchedule.some(function (sc) { return sc.item_id === it.id; });
      }
      return !it.start_month;
    });
  }

  function renderCasa() {
    var el = $('casa-content');
    if (el) el.innerHTML = casaHtml();
  }

  // Buscador de Gastos Fijos: nombre, grupo o importe (como el de Gastos Extra).
  function houseMatches(it, cents, q) {
    return textMatches(q, it.name + ' ' + houseGroupLabel(it), cents);
  }

  // Iconos de los botones de cada gasto fijo (mismo trazo que el lápiz de la lista de la compra).
  var ICON_UNDO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
  var ICON_TICKET = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>';
  var ICON_SAVE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/></svg>';
  var ICON_PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  var ICON_CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  var ICON_PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  var ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  // Fila compacta común a Gastos Fijos y Gastos Extra: casilla, concepto, reparto y fecha en pequeño,
  // importe y lápiz. Al tocar la fila se despliega el detalle (cuenta, ticket, borrar...).
  function gxRowHtml(o) {
    return '<div class="gx-row ' + (o.cls || '') + (o.open ? ' open' : '') + '">' +
      '<div class="gx-top">' + (o.check || '') +
      '<div class="gx-main" data-action="' + o.toggle + '" data-id="' + esc(o.id) + '" role="button" aria-expanded="' + (o.open ? 'true' : 'false') + '">' +
      '<div class="gx-title">' + o.title + '</div>' +
      '<div class="gx-meta">' + (o.tag ? '<span class="gx-tag">' + esc(o.tag) + '</span>' : '') +
      '<span class="gx-date' + (o.dateEst ? ' est' : '') + '">' + (o.dateEst ? 'previsto ' : '') + o.date + '</span></div></div>' +
      '<div class="gx-amount" data-action="' + o.toggle + '" data-id="' + esc(o.id) + '">' + o.amount + '</div>' + (o.edit || '') + '</div>' +
      (o.warn ? '<div class="gx-warn">' + o.warn + '</div>' : '') +
      (o.open && o.detail ? '<div class="gx-detail">' + o.detail + '</div>' : '') +
      '</div>';
  }

  // Reparto corto para la etiqueta: "70 / 30" es lo mío / lo de la pareja.
  function shortSplit(x) {
    if (x.split_tbd) return 'a determinar';
    if (x.split_pct === 50 || x.split_pct == null) return '50 / 50';
    var mine = x.split_member === meId() ? x.split_pct : 100 - x.split_pct;
    if (mine === 100 || mine === 0) return '100 % ' + memberName(mine === 100 ? meId() : (partnerRow() || {}).user_id);
    return mine + ' / ' + (100 - mine);
  }

  // Fecha prevista de pago de un gasto fijo en el mes que se ve (según "cuándo se paga").
  function houseDueDate(it, month) {
    var w = it.pay_when;
    if (!w) return null;
    var y = +month.slice(0, 4), m = +month.slice(5, 7);
    var last = new Date(y, m, 0).getDate();
    var d = w === 'inicio' ? 1 : w === 'mitad' ? 15 : w === 'final' ? last : Math.min(parseInt(w, 10) || 1, last);
    return month + '-' + (d < 10 ? '0' : '') + d;
  }

  // Próximo pago previsto: el mismo día del mes siguiente al pago (dos meses si es bimestral).
  function houseNextDate(it, pay) {
    if (!pay || !pay.paid_on || it.frequency === 'fraccionado') return null;
    var step = it.frequency === 'bimestral' ? 2 : 1;
    var y = +pay.paid_on.slice(0, 4), m = +pay.paid_on.slice(5, 7) + step, d = +pay.paid_on.slice(8, 10);
    while (m > 12) { m -= 12; y++; }
    // Con meses concretos, el siguiente mes elegido. Se saltan los marcados como "No aplica este mes".
    var ms = houseMonthsOf(it);
    for (var guard = 0; ((ms && ms.indexOf(m) === -1) || houseSkipped(it, y + '-' + pad(m))) && guard < 24; guard++) {
      m += step;
      while (m > 12) { m -= 12; y++; }
    }
    d = Math.min(d, new Date(y, m, 0).getDate());
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
  }

  // Un gasto fijo cuenta como pagado si tiene pago este mes; el súper (por tickets), si ya llegó a su presupuesto.
  function houseEntryPaid(en, month, wf) {
    var it = en.item;
    if (it.tickets && !wf) {
      var spent = ticketsOf(it.id, month).reduce(function (t, x) { return t + x.amount_cents; }, 0);
      return spent >= it.amount_cents;
    }
    return !!(en.pay || housePaymentOf(it.id, month));
  }

  // Gastos fijos: ocultar los ya pagados (solo pendientes). Se guarda en este dispositivo.
  function casaHidePaid() {
    try { return localStorage.getItem('gf_casa_hide_paid') === '1'; } catch (e) { return false; }
  }

  // Gastos fijos: vista "Por fecha" (lista única ordenada por fecha) o "Por categoría" (Casa, Niños, Personal).
  function casaView() {
    try { return localStorage.getItem('gf_casa_view') === 'fecha' ? 'fecha' : 'categoria'; } catch (e) { return 'categoria'; }
  }

  function casaDesc() {
    try { return localStorage.getItem('gf_casa_dir') === 'desc'; } catch (e) { return false; }
  }

  function casaHtml() {
    var month = viewMonth();
    var view = casaView(), desc = casaDesc();
    // Filtro que viene del aviso de Balance: solo gastos personales pagados con la cuenta común.
    var wf = S.casaWarnFilter;
    var entries = wf ? commonPersonalPays(month, wf.who) : houseEntries(month);
    // Pendientes arriba; los pagados bajan.
    entries.sort(function (x, y) {
      // El súper cuenta como pendiente hasta que llega a su presupuesto, como el resto de gastos.
      var px = houseEntryPaid(x, month, wf) ? 1 : 0;
      var py = houseEntryPaid(y, month, wf) ? 1 : 0;
      return px - py;
    });
    var notApplies = wf ? [] : notAppliesItems(month, entries);
    var hq = (S.casaSearch || '').trim();
    var paid = 0, pending = 0;
    entries.forEach(function (en) {
      var pay = en.pay || housePaymentOf(en.item.id, month);
      if (pay) paid += pay.amount_cents; else pending += en.amount;
    });
    // El bloque "Casa y niños" (resumen, fotos de ticket y Nuevo Gasto) está ahora en Gastos Extra.
    var html = '<div class="card">' + monthNavHtml(month) + '</div>';
    // Casilla "Ocultar pagados" (no se usa con el filtro de Balance, que solo muestra pagados).
    var hidePaid = !wf && casaHidePaid();
    if (wf) {
      html += '<div class="card warn-filter"><p class="warn-txt"><b>⚠ Solo gastos ' + (wf.who ? 'de ' + esc(wf.who) + ' ' : 'personales ') +
        'pagados con la cuenta común</b> (' + entries.length + (entries.length === 1 ? ' gasto' : ' gastos') + ' · ' + GF.formatCents(paid) + ')</p>' +
        '<p class="muted">Si su dueño ya puso ese dinero en la cuenta común, pulsa «Cubierto con el aporte de…» y el aviso desaparece.</p>' +
        '<p class="muted">Para corregir uno: pulsa ↩ (deshacer pago) y vuelve a marcarlo pagado poniendo quién lo pagó.</p>' +
        '<button type="button" class="btn block" data-action="clear-common-personal">✕ Quitar filtro y ver todos</button></div>';
      if (!entries.length) html += '<p class="empty">No hay gastos personales pagados con la cuenta común este mes.</p>';
    }
    // Totales del mes (versión 308), con el mismo formato que los de Gastos Extra: total del mes y total pendiente.
    if (!wf) {
      var mt = houseMonthTotals(month);
      html += '<div id="casa-totals" class="extra-totals xt-grid casa-xt">' +
        '<div class="xt-box xt-main"><span class="xt-lbl"><span class="acc-tag t-extra">Total de gastos fijos del mes</span></span>' +
        '<b class="xt-amt">' + GF.formatCents(mt.total) + '</b>' +
        '<span class="xt-sub">✔ ' + mt.nPaid + '/' + (mt.nPaid + mt.nPend) + ' pagados</span></div>' +
        '<div class="xt-box"><span class="xt-lbl"><span class="acc-tag t-extra">Total pendiente</span></span>' +
        '<b class="xt-amt">' + GF.formatCents(mt.pend) + '</b>' +
        '<span class="xt-sub' + (mt.nPend ? '' : ' muted') + '">' + (mt.nPend ? mt.nPend + (mt.nPend === 1 ? ' gasto' : ' gastos') : 'nada pendiente') + '</span></div></div>';
    }
    // Fila de filtros, igual que en Gastos Extra: Por fecha, Por categoría, lupa y casilla Ocultar pagados.
    var hOpen = S.casaSearchOpen || !!hq;
    html += '<div class="shop-view extra-view-row casa-view-row">' +
      '<button type="button" class="btn' + (view === 'fecha' ? ' primary' : '') + '" data-action="casa-view" data-view="fecha">Por fecha ' +
      (desc ? '↓' : '↑') + '</button>' +
      '<button type="button" class="btn' + (view === 'categoria' ? ' primary' : '') + '" data-action="casa-view" data-view="categoria">Por categoría</button>' +
      '<button type="button" class="btn search-toggle' + (hOpen ? ' primary' : '') + '" data-action="casa-search-toggle" title="Buscar" aria-label="Buscar">🔍</button>' +
      (wf ? '' : '<span class="extra-valf"><label title="Ocultar los gastos fijos ya pagados"><input type="checkbox" data-casa-hide-paid' +
        (hidePaid ? ' checked' : '') + '><span>Ocultar<br>pagados</span></label></span>') +
      '</div>';
    if (hOpen) html += '<div class="extra-search"><input id="casa-search" type="search" inputmode="search" autocomplete="off" placeholder="Buscar gasto fijo o importe" value="' + esc(S.casaSearch || '') + '">' +
      (hq ? '<button type="button" class="btn mini" data-action="casa-search-clear" aria-label="Borrar búsqueda">✕</button>' : '') + '</div>';
    html += '<div id="casa-list">';
    // Para el contador "X de Y gastos pagados" de cada grupo: cuenta todos los del mes, aunque haya búsqueda.
    var allEntries = entries;
    if (hq) {
      entries = entries.filter(function (en) {
        var pay = en.pay || housePaymentOf(en.item.id, month);
        return houseMatches(en.item, pay ? pay.amount_cents : en.amount, hq);
      });
      notApplies = notApplies.filter(function (it) { return houseMatches(it, it.amount_cents, hq); });
      if (!entries.length && !notApplies.length) html += '<p class="empty">Ningún gasto fijo coincide con «' + esc(hq) + '» este mes.</p>';
    }
    if (hidePaid) {
      entries = entries.filter(function (en) { return !houseEntryPaid(en, month, wf); });
      notApplies = [];
    }
    // El editor de un gasto fijo se abre justo debajo de ese gasto; solo el "Nuevo" va abajo del todo.
    var editShown = false;
    var inlineEdit = function (id) {
      if (S.houseEditId !== id) return '';
      editShown = true;
      var en = allEntries.filter(function (x) { return x.item.id === id; })[0];
      return houseFormHtml(id, housePaymentOf(id, month), en ? { month: month, amount: en.amount } : null);
    };

    // Grupos: Casa, Niños y uno "Personal <nombre>" por cada miembro (yo primero).
    var groups = [['casa', 'Casa', null], ['ninos', 'Niños', null]];
    S.members.slice().sort(function (x, y) { return (x.user_id === meId() ? 0 : 1) - (y.user_id === meId() ? 0 : 1); })
      .forEach(function (m) { groups.push(['personal', 'Personal ' + m.display_name, m.user_id]); });
    // Personal de alguien que ya no está en el hogar (o sin persona): antes no salía en la lista, solo en la tabla.
    groups.push(['personal', 'Personal sin persona del hogar', 'orphan']);
    var inGroup = function (it, g) {
      if (it.group_name === 'personal') return g[0] === 'personal' && (g[2] === 'orphan' ? houseOrphan(it) : it.split_member === g[2]);
      return houseGroupKey(it) === g[0];
    };
    var groupOf = function (it) {
      return groups.filter(function (g) { return inGroup(it, g); })[0] || groups[0];
    };
    // Una fila de gasto fijo (con su detalle, editor y formulario de pago). withGroup: muestra el grupo en la etiqueta (vista Por fecha).
    var rowHtml = function (en, withGroup) {
        var it = en.item;
        if (it.tickets && !wf) {
          html += ticketBlockHtml(it, month);
          return;
        }
        var pay = en.pay || housePaymentOf(it.id, month);
        var warn = commonPaidPersonal(it, pay);
        var covered = coveredBy(it, pay);
        var open = !!S.houseOpen[it.id];
        // Fila compacta (casilla, concepto, reparto, fecha, importe y lápiz); al tocarla se despliega el detalle.
        var det = '';
        if (open) {
          det = '<div class="gx-line">' + (pay
              ? (houseOnCard(pay) ? cardTagHtml(pay.payment_method, pay.paid_on) : accountTagHtml(pay.paid_by || null)) +
                (pay.payment_method ? ' · ' + esc(pay.payment_method) : '')
              : 'Sin pagar · pago previsto el <b>' + (houseDueDate(it, month) ? fmtDate(houseDueDate(it, month)) : 'sin fecha') + '</b>') +
            houseFreqTag(it) + '</div>' +
            (!pay && en.est ? '<div class="gx-line">' + (en.amount ? 'Importe estimado con el último valor.' : 'Aún no hay importe.') +
              ' Pon el real al marcarlo como pagado.</div>' : '') +
            (pay && houseNextDate(it, pay) ? '<div class="gx-line">Próximo pago previsto: <b>' + fmtDate(houseNextDate(it, pay)) + '</b></div>' : '') +
            '<div class="gx-acts">' +
            (it.group_name === 'personal' && it.split_member === meId()
              ? '<button type="button" class="gx-pill" data-action="toggle-house-hidden" data-id="' + esc(it.id) + '" title="' +
                (it.hidden ? 'Oculto: solo lo ves tú. Pulsa para que lo vea ' + esc(partnerName()) : 'Lo ve ' + esc(partnerName()) + '. Pulsa para ocultarlo') + '">' +
                (it.hidden ? '🙈 Oculto' : '👁 Visible') + '</button>' : '') +
            (pay && pay.receipt_path
              ? '<button type="button" class="gx-pill" data-action="view-receipt" data-path="' + esc(pay.receipt_path) + '">' + ICON_TICKET + 'Ver ticket</button>'
              : pay && 'receipt_path' in pay ? '<button type="button" class="gx-pill" data-action="add-receipt-cam" data-id="' + esc(pay.id) + '">' + ICON_CAM + 'Foto</button>' +
                '<button type="button" class="gx-pill" data-action="add-receipt" data-id="' + esc(pay.id) + '">' + ICON_TICKET + 'Subir ticket</button>' : '') +
            houseSkipBtnHtml(it, month, 'gx-pill') +
            (covered ? '<button type="button" class="gx-pill" data-action="toggle-house-covered" data-id="' + esc(pay.id) + '">↩ Quitar «cubierto con el aporte»</button>' : '') +
            '<button type="button" class="gx-pill danger" data-action="delete-house" data-id="' + esc(it.id) + '">' + TRASH_SVG + 'Borrar</button>' +
            '</div>';
        }
        html += gxRowHtml({
          cls: 'house-' + (pay ? 'paid' : 'pending'),
          check: '<button type="button" class="gx-check' + (pay ? ' on' : '') + '" data-action="' + (pay ? 'undo-house-ask' : 'pay-house') + '" data-id="' +
            esc(pay ? pay.id : it.id) + '" role="checkbox" aria-checked="' + (pay ? 'true' : 'false') + '" aria-label="' + (pay ? 'Pagado' : 'Marcar pagado') + '">' + ICON_CHECK + '</button>',
          toggle: 'toggle-house-open', id: it.id, open: open,
          title: esc(it.name) + (it.hidden ? ' ' + PRIVATE_TAG : ''),
          tag: (withGroup ? (groupOf(it)[0] === 'personal' ? 'Personal' : groupOf(it)[1]) + ' · ' : '') + shortSplit(it),
          date: pay ? fmtDate(pay.paid_on) : (houseDueDate(it, month) ? fmtDate(houseDueDate(it, month)) : 'sin fecha'),
          dateEst: !pay,
          warn: warn ? '⚠ Pagado con la cuenta común, pero es un gasto de ' + esc(warn) +
            (personalNoCommon(it, month) ? '. Desde enero los gastos personales no salen de la cuenta común' : '') +
            ('own_contribution' in pay ? '<div class="gx-acts"><button type="button" class="gx-pill" data-action="toggle-house-covered" data-id="' + esc(pay.id) + '">✓ Cubierto con el aporte de ' + esc(warn) + '</button></div>' : '')
            : covered ? '<span class="ok-txt">✓ Pagado con la cuenta común, cubierto con el aporte de ' + esc(covered) + '</span>' : '',
          amount: houseAmountLabel(en, pay),
          edit: '<button type="button" class="gx-pen' + (S.houseEditId === it.id ? ' on' : '') + '" data-action="edit-house" data-id="' + esc(it.id) +
            '" aria-label="Editar" title="Editar">' + (S.houseEditId === it.id ? ICON_CLOSE : ICON_PENCIL) + '</button>',
          detail: det
        });
        html += inlineEdit(it.id);
        if (!pay && S.housePayItem === it.id) {
          html += '<form id="house-pay-form" class="card form compact">' +
            '<input type="hidden" name="hitem" value="' + esc(it.id) + '">' +
            '<input type="hidden" name="hmonth" value="' + esc(month) + '">' +
            '<label>Importe (€)<input name="hamount" inputmode="decimal" required value="' +
            (en.est && !en.amount ? '' : GF.centsToInput(en.amount)) + '"></label>' +
            (en.est && en.amount ? '<p class="muted">Es una estimación con el último valor: cámbialo por el importe real de la factura.</p>' : '') +
            '<label>Fecha<input name="hdate" type="date" required value="' + todayIso() + '"></label>' +
            '<label>Quién pagó<select name="hpaidby">' + housePayerOptions(it, personalNoCommon(it, month) ? it.split_member : null, false) + '</select></label>' +
            (personalNoCommon(it, month) ? '<p class="muted">Gasto personal: desde enero no sale de la cuenta común' + (canCoverPayments() ? '. Si se cobra ahí y su dueño ya puso el dinero, elige «con el aporte de…»' : '') + '.</p>' : '') +
            '<label>Cómo<select name="hmethod">' + methodOptions(null) + '</select></label>' +
            '<label>Pagado con el dinero de<select name="hbudget">' + budgetMonthOptions(month, null) + '</select></label>' +
            '<p class="muted">Si se pagó justo en el cambio de mes, con la nómina del mes siguiente, elige ese mes: entrará en su transferencia y en su PDF.</p>' +
            '<label>Foto del ticket (opcional)<input name="hreceipt" type="file" accept="image/*"></label>' +
            '<button type="submit" class="btn primary block">Guardar pago</button>' +
            '</form>';
        }
    };
    var naRowHtml = function (it) {
        html += '<div class="item house-na"><div class="item-main">' +
          '<div class="item-title">' + esc(it.name) + '</div>' +
          '<div class="item-sub">' + splitLabel(it) + houseFreqTag(it) + '</div>' +
          (houseSkipped(it, month) ? '<div class="gx-acts na-acts">' + houseSkipBtnHtml(it, month, 'gx-pill') + '</div>' : '') +
          '</div><div class="item-amount">No aplica</div>' +
          '<button type="button" class="gx-pen' + (S.houseEditId === it.id ? ' on' : '') + '" data-action="edit-house" data-id="' + esc(it.id) +
          '" aria-label="Editar" title="Editar">' + (S.houseEditId === it.id ? ICON_CLOSE : ICON_PENCIL) + '</button></div>';
        html += inlineEdit(it.id);
    };
    if (view === 'fecha') {
      // Por fecha: una sola lista, por fecha de pago (o la prevista si aún no está pagado).
      var dateKey = function (en) {
        var pay = en.pay || housePaymentOf(en.item.id, month);
        return (pay && pay.paid_on) || houseDueDate(en.item, month) || '9999';
      };
      var byDate = entries.slice().sort(function (x, y) { var a = dateKey(x), b = dateKey(y); return a < b ? -1 : a > b ? 1 : 0; });
      if (desc) byDate.reverse();
      if (!byDate.length && !notApplies.length && !hq && !wf) html += '<p class="empty">' + (hidePaid && allEntries.length ? 'Todo pagado este mes.' : 'Nada este mes.') + '</p>';
      byDate.forEach(function (en) { rowHtml(en, true); });
      if (notApplies.length) html += '<h3>No aplica este mes</h3>';
      notApplies.forEach(naRowHtml);
    } else groups.forEach(function (g) {
      var list = entries.filter(function (en) { return inGroup(en.item, g); });
      var na = notApplies.filter(function (it) { return inGroup(it, g); });
      // Los grupos personales solo salen si tienen algún gasto.
      if ((g[0] === 'personal' || wf || hq) && !list.length && !na.length) return;
      var all = allEntries.filter(function (en) { return inGroup(en.item, g); });
      var nPaid = all.filter(function (en) { return houseEntryPaid(en, month, wf); }).length;
      var countTxt = all.length ? '<span class="grp-count">' + nPaid + ' de ' + all.length + (all.length === 1 ? ' gasto pagado' : ' gastos pagados') + '</span>' : '';
      // La "i" de ayuda va a la derecha de la línea de Casa (no ocupa una línea propia).
      html += '<h3 class="grp-h grp-' + g[0] + '">' + esc(g[1]) + countTxt + (g[0] === 'casa'
        ? '<button type="button" class="info-btn grp-info" data-action="toggle-info-casa" aria-label="Ayuda" title="Ayuda">i</button>'
        : '') + '</h3>';
      if (g[0] === 'casa' && S.infoCasa) {
        html += '<p class="muted">Pulsa la casilla para registrar como pagado y su forma de pago.</p>';
      }
      if (!list.length && !na.length) html += '<p class="empty">' + (hidePaid && all.length ? 'Todo pagado este mes.' : 'Nada este mes.') + '</p>';
      if (g[2] === 'orphan') html += '<p class="muted warn-txt">Estos gastos son "Personal" de una persona que no está en el hogar. Pulsa Editar y elige su grupo.</p>';
      list.forEach(function (en) { rowHtml(en, false); });
      na.forEach(naRowHtml);
    });

    // Los gastos extraordinarios (salidas de la cuenta común) están ahora solo en la pestaña Gastos.

    var unset = wf ? [] : houseUnset().filter(function (it) { return !hq || houseMatches(it, it.amount_cents, hq); });
    if (unset.length) {
      html += '<h3>Sin fecha todavía</h3>';
      unset.forEach(function (it) {
        html += '<div class="item"><div class="item-main"><div class="item-title">' + esc(it.name) +
          '</div><div class="item-sub">' + GF.formatCents(it.amount_cents) + ' · ' + splitLabel(it) +
          '</div></div><button type="button" class="btn primary" data-action="edit-house" data-id="' + esc(it.id) +
          '">' + (S.houseEditId === it.id ? 'Cerrar' : 'Configurar') + '</button></div>';
        html += inlineEdit(it.id);
      });
    }

    if (S.houseEditId && !editShown) html += houseFormHtml(S.houseEditId);
    else html += '<button type="button" class="btn primary block" data-action="new-house">+ Nuevo Gasto fijo</button>';
    html += '</div>';
    // "Lo que transfiero este mes" (antes en Gastos): mismo mes que se está viendo aquí.
    html += transferBlockHtml(month);
    if (S.tab === 'casa') html = ticketConfirmHtml() + html;
    return html;
  }

  // pay: el pago de este gasto en el mes que se está viendo (si ya está pagado), para corregirlo desde el mismo lápiz.
  // due: { month, amount } del mes que se ve si el gasto toca ese mes y aún no está pagado (para marcarlo desde aquí).
  function houseFormHtml(id, pay, due) {
    var it = null;
    if (id !== 'new') S.houseItems.forEach(function (x) { if (x.id === id) it = x; });
    var d = !it && id === 'new' ? S.houseDraft : null;
    var me = meId();
    var p = partnerRow();
    var curSplit = it ? splitSelOf(it) : d ? d.split : '50|';
    var dGroup = d ? d.group : 'casa';
    // Meses elegidos. Un gasto antiguo "fraccionado" (líneas AAAA-MM importe) se pasa al desplegable:
    // sus meses, el importe del primer pago y como primer/último mes el primero/último de sus pagos.
    var selMonths = houseMonthsOf(it);
    var amountCents = it ? it.amount_cents : d ? d.amount_cents : null;
    var startVal = it && it.start_month ? it.start_month : d ? d.start_month : '';
    var endVal = it && it.end_month ? it.end_month : '';
    var freqVal = it ? it.frequency : 'mensual';
    var legacyNote = '';
    var monthAmts = houseMonthAmounts(it);
    if (it && it.frequency === 'fraccionado') {
      var sched = S.houseSchedule.filter(function (sc) { return sc.item_id === it.id; })
        .sort(function (a, b) { return a.due_month.localeCompare(b.due_month); });
      freqVal = 'anual';
      if (sched.length) {
        var nums = {};
        sched.forEach(function (sc) { nums[parseInt(sc.due_month.slice(5, 7), 10)] = true; });
        selMonths = houseMonthsOf({ months: Object.keys(nums) });
        amountCents = sched[0].amount_cents;
        startVal = sched[0].due_month;
        endVal = sched[sched.length - 1].due_month;
        var diff = sched.some(function (sc) { return sc.amount_cents !== sched[0].amount_cents; });
        if (diff) {
          monthAmts = {};
          sched.forEach(function (sc) { monthAmts[parseInt(sc.due_month.slice(5, 7), 10)] = sc.amount_cents; });
        }
        legacyNote = '<p class="muted">Este gasto tenía pagos con fecha y importe sueltos (' +
          esc(sched.map(function (sc) { return sc.due_month + ' ' + GF.centsToInput(sc.amount_cents); }).join(' · ')) +
          '). Al guardar pasa a los meses marcados' + (diff ? ', con el importe de cada mes' : '') + '.</p>';
      }
    }
    var perMonth = housePerMonth(it) || Object.keys(monthAmts).length > 0;
    return '<form id="house-item-form" class="card form">' +
      '<h2>' + (it ? 'Editar gasto' : 'Nuevo gasto') + '</h2>' +
      (d ? '<p class="muted">Copiado de un gasto extra. Revisa los datos y pulsa Guardar; el gasto extra no se cambia.</p>' : '') +
      '<input type="hidden" name="hid" value="' + (it ? esc(it.id) : '') + '">' +
      '<label>Nombre<input name="hname" maxlength="80" required value="' + esc(it ? it.name : d ? d.name : '') + '"></label>' +
      '<label>Grupo<select name="hgroup"><option value="casa"' + ((it ? it.group_name === 'casa' : dGroup === 'casa') ? ' selected' : '') +
      '>Casa</option><option value="ninos"' + ((it ? it.group_name === 'ninos' : dGroup === 'ninos') ? ' selected' : '') + '>Niños</option>' +
      S.members.map(function (m) {
        var sel = it ? it.group_name === 'personal' && it.split_member === m.user_id : dGroup === 'personal|' + m.user_id;
        return '<option value="personal|' + esc(m.user_id) + '"' + (sel ? ' selected' : '') + '>Personal ' + esc(m.display_name) + '</option>';
      }).join('') + '</select></label>' +
      '<p class="muted">Personal = es de esa persona al 100 % (el reparto se pone solo).</p>' +
      '<label>Frecuencia<select name="hfreq">' +
      ['mensual', 'bimestral', 'anual'].map(function (f) {
        var t = { mensual: 'Mensual', bimestral: 'Cada 2 meses', anual: 'Anual (se repite cada año en los mismos meses)' }[f];
        return '<option value="' + f + '"' + (freqVal === f ? ' selected' : '') + '>' + t + '</option>';
      }).join('') + '</select></label>' +
      houseMonthsPickerHtml(selMonths) +
      '<label data-amt-mode' + (selMonths ? '' : ' class="hidden"') + '>Importe<select name="hamtmode">' +
      '<option value="unico"' + (perMonth ? '' : ' selected') + '>Mismo importe todos los meses</option>' +
      '<option value="mes"' + (perMonth ? ' selected' : '') + '>Importe distinto cada mes</option></select></label>' +
      '<label data-amt-single' + (selMonths && perMonth ? ' class="hidden"' : '') + '>Importe mensual o de cada pago (€)<input name="hamount" inputmode="decimal" value="' +
      (amountCents != null ? GF.centsToInput(amountCents) : '') + '"></label>' +
      houseMonthAmountsHtml(selMonths, monthAmts, perMonth, it) + legacyNote +
      '<label>Reparto<select name="hsplit">' + splitOptionsHtml(true, curSplit) + '</select></label>' +
      '<label>Cuándo se suele pagar (aprox.)<select name="hwhen">' + payWhenOptions(it ? it.pay_when : d ? d.pay_when : '') + '</select></label>' +
      '<label>Primer mes (AAAA-MM, vacío si aún no se sabe)<input name="hstart" type="month" value="' +
      esc(startVal || '') + '"></label>' +
      '<label>Último mes (opcional)<input name="hend" type="month" value="' +
      esc(endVal || '') + '"></label>' +
      (it && pay && pay.id
        ? '<h3>Pago de ' + esc(monthLabel(pay.due_month)) + '</h3>' +
          '<input type="hidden" name="ppay" value="' + esc(pay.id) + '">' +
          '<label>Importe pagado este mes (€)<input name="pamount" inputmode="decimal" required value="' + GF.centsToInput(pay.amount_cents) + '"></label>' +
          '<label>Fecha del pago<input name="pdate" type="date" required value="' + esc(pay.paid_on || todayIso()) + '"></label>' +
          ('budget_month' in pay ? '<label>Pagado con el dinero de<select name="pbudget">' + budgetMonthOptions(pay.due_month, pay.budget_month || null) + '</select></label>' : '') +
          '<label>Quién pagó<select name="ppaidby">' + housePayerOptions(it, pay.paid_by || null, !!pay.own_contribution) + '</select></label>' +
          '<p class="muted">Si no salió de la cuenta común, elige la persona: así no resta del balance de la cuenta.</p>' +
          '<label>Cómo<select name="pmethod">' + methodOptions(pay.payment_method || null) + '</select></label>'
        : '') +
      '<button type="submit" class="btn primary block">Guardar</button>' +
      (it ? houseSkipBtnHtml(it, viewMonth(), 'btn block') : '') +
      (it ? '<button type="button" class="btn danger block" data-action="delete-house" data-id="' + esc(it.id) + '">Borrar gasto</button>' : '') +
      '<button type="button" class="btn block" data-action="cancel-house">Cancelar</button>' +
      '</form>';
  }

  // Desplegable de meses del gasto: "Todos" (por defecto) o los meses que se marquen.
  function houseMonthsPickerHtml(sel) {
    var all = !sel;
    return '<div class="field-label">Meses en que se paga' +
      '<details class="month-pick"><summary data-month-sum>' + esc(houseMonthsLabel(sel)) + '</summary>' +
      '<div class="month-pick-list">' +
      '<label class="check-line"><input type="checkbox" data-month-all' + (all ? ' checked' : '') + '> Todos</label>' +
      MESES.map(function (n, i) {
        var on = all || sel.indexOf(i + 1) !== -1;
        return '<label class="check-line"><input type="checkbox" name="hmonth" value="' + (i + 1) + '"' + (on ? ' checked' : '') + '> ' +
          n.charAt(0).toUpperCase() + n.slice(1) + '</label>';
      }).join('') +
      '</div></details></div>';
  }

  // Importe de cada mes marcado (solo con "Importe distinto cada mes").
  function houseMonthAmountsHtml(sel, amts, perMonth, it) {
    amts = amts || {};
    // En los meses vacíos se ve en gris el estimado que se usará la próxima vez que toque ese mes.
    var ph = function (n) {
      if (!housePerMonth(it)) return 'Vacío';
      var m = viewMonth();
      while (parseInt(m.slice(5, 7), 10) !== n) m = shiftMonth(m, 1);
      var c = houseLastAmount(it, m);
      return c ? 'est. ' + GF.centsToInput(c) : 'Vacío';
    };
    return '<div class="month-amts' + (sel && perMonth ? '' : ' hidden') + '" data-month-amts>' +
      '<p class="muted">Deja vacío el mes que aún no sepas. Se usará el último valor como estimado hasta que pongas el real.</p>' +
      MESES.map(function (n, i) {
        var on = sel && sel.indexOf(i + 1) !== -1;
        return '<label class="month-amt' + (on ? '' : ' hidden') + '" data-mamt="' + (i + 1) + '">' +
          n.charAt(0).toUpperCase() + n.slice(1) + ' (€)<input name="hmamt' + (i + 1) + '" inputmode="decimal" placeholder="' + ph(i + 1) + '" value="' +
          (amts[i + 1] != null ? GF.centsToInput(amts[i + 1]) : '') + '"></label>';
      }).join('') + '</div>';
  }

  // Muestra el importe único o los importes por mes según los meses marcados y el modo elegido.
  function syncHouseAmounts(form) {
    if (!form || !form.elements.hamtmode) return;
    var ms = houseMonthsFromForm(form);
    var some = !!(ms && ms.length);
    var perMonth = some && form.elements.hamtmode.value === 'mes';
    form.querySelector('[data-amt-mode]').classList.toggle('hidden', !some);
    form.querySelector('[data-amt-single]').classList.toggle('hidden', perMonth);
    var wrap = form.querySelector('[data-month-amts]');
    wrap.classList.toggle('hidden', !perMonth);
    Array.prototype.forEach.call(wrap.querySelectorAll('[data-mamt]'), function (l) {
      l.classList.toggle('hidden', !some || ms.indexOf(parseInt(l.getAttribute('data-mamt'), 10)) === -1);
    });
  }

  // Importes de cada mes marcado con "Importe distinto cada mes". Los vacíos no se guardan (se estiman).
  // null si es importe único; false si alguno no vale.
  function houseMonthAmountsFromForm(form, months) {
    if (!months || !form.elements.hamtmode || form.elements.hamtmode.value !== 'mes') return null;
    var out = {}, bad = false;
    months.forEach(function (n) {
      var el = form.elements['hmamt' + n];
      if (!el || !el.value.trim()) return;
      var c = GF.parseEuros(el.value);
      if (c === null || c < 0) { bad = true; return; }
      out[n] = c;
    });
    return bad ? false : out;
  }

  // Meses marcados en el formulario (null = todos).
  function houseMonthsFromForm(form) {
    var ms = Array.prototype.filter.call(form.querySelectorAll('input[name=hmonth]'), function (x) { return x.checked; })
      .map(function (x) { return parseInt(x.value, 10); });
    return ms.length === 12 ? null : ms;
  }

  // Al tocar una casilla del desplegable: "Todos" marca o quita todas; el resumen se actualiza.
  function syncMonthsPicker(box, fromAll) {
    var pick = box.closest('.month-pick');
    if (!pick) return;
    var boxes = pick.querySelectorAll('input[name=hmonth]');
    var allBox = pick.querySelector('[data-month-all]');
    if (fromAll) Array.prototype.forEach.call(boxes, function (x) { x.checked = allBox.checked; });
    var ms = Array.prototype.filter.call(boxes, function (x) { return x.checked; }).map(function (x) { return parseInt(x.value, 10); });
    allBox.checked = ms.length === 12;
    var sum = pick.querySelector('[data-month-sum]');
    if (sum) sum.textContent = ms.length === 12 ? 'Todos los meses' : ms.length ? houseMonthsLabel(ms) : 'Ningún mes';
    syncHouseAmounts(box.form);
  }

  function saveHouseItem(form) {
    var name = form.elements.hname.value.trim();
    if (!name) { toast('Pon un nombre', true); return; }
    var payEdit = housePayEditFromForm(form);
    if (payEdit === false) return;
    var freq = form.elements.hfreq.value;
    var group = form.elements.hgroup.value;
    var sp = splitPayload(form.elements.hsplit.value);
    // Personal <nombre>: siempre 100 % de esa persona.
    if (group.indexOf('personal|') === 0) {
      sp = { split_pct: 100, split_member: group.split('|')[1], split_tbd: false };
      group = 'personal';
    }
    var split = sp.split_pct;
    var member = sp.split_member;
    var start = form.elements.hstart.value || null;
    var end = form.elements.hend.value || null;
    var schedule = [];
    var months = houseMonthsFromForm(form);
    if (months && !months.length) { toast('Marca al menos un mes', true); return; }
    if (freq === 'anual' && !months) { toast('Un gasto anual: marca los meses en que se paga', true); return; }
    var monthAmts = houseMonthAmountsFromForm(form, months);
    if (monthAmts === false) { toast('Hay un importe de un mes que no es válido', true); return; }
    // Con importe distinto cada mes, el importe general es el del primer mes con importe;
    // si están todos vacíos, el que ya tenía el gasto (o 0).
    var amount = GF.parseEuros(form.elements.hamount.value);
    if (monthAmts) {
      var known = months.filter(function (n) { return monthAmts[n] != null; });
      amount = known.length ? monthAmts[known[0]] : amount || 0;
    }
    if (amount === null || amount < 0) { toast('Importe no válido', true); return; }
    if (!start) start = null;
    var payload = {
      name: name,
      group_name: group,
      amount_cents: amount,
      split_pct: split,
      split_member: member,
      frequency: freq,
      start_month: start,
      end_month: end
    };
    if (sp.split_tbd || S.houseItems.some(function (x) { return 'split_tbd' in x; })) payload.split_tbd = sp.split_tbd;
    // months existe tras el SQL 46: solo se envía si ya está la columna o si se eligieron meses.
    if (months || S.houseItems.some(function (x) { return 'months' in x; })) payload.months = months;
    // month_amounts existe tras el SQL 52: solo se envía si ya está la columna o si se pusieron importes por mes.
    if (monthAmts || S.houseItems.some(function (x) { return 'month_amounts' in x; })) payload.month_amounts = monthAmts;
    // pay_when existe tras el SQL 22: solo se envía si ya está la columna o si se eligió una fecha.
    var when = form.elements.hwhen ? form.elements.hwhen.value : '';
    if (when || S.houseItems.some(function (x) { return 'pay_when' in x; })) payload.pay_when = when || null;
    var id = form.elements.hid.value;
    // Un gasto oculto que deja de ser Personal (o cambia de dueño) vuelve a verse para los dos (SQL 40).
    var prevIt = id ? S.houseItems.filter(function (x) { return x.id === id; })[0] : null;
    if (prevIt && prevIt.hidden && (group !== 'personal' || member !== prevIt.split_member)) payload.hidden = false;
    var logBefore = houseImpact(viewMonth());
    setBusy(form, true);
    var req = id
      ? sb.from('house_items').update(payload).eq('id', id).select('id').single()
      : sb.from('house_items').insert(Object.assign({ household_id: S.householdId }, payload)).select('id').single();
    req.then(function (r) {
      if (r.error) throw r.error;
      var itemId = r.data.id;
      if (freq !== 'fraccionado' && !id) return itemId;
      return sb.from('house_schedule').delete().eq('item_id', itemId).then(function (d) {
        if (d.error) throw d.error;
        if (!schedule.length) return itemId;
        return sb.from('house_schedule').insert(schedule.map(function (x) {
          return { item_id: itemId, household_id: S.householdId, due_month: x.due_month, amount_cents: x.amount_cents };
        })).then(function (ins) {
          if (ins.error) throw ins.error;
          return itemId;
        });
      });
    }).then(function (itemId) {
      if (payEdit) return replaceHousePayment(payEdit.old, payEdit.row, itemId || id);
    }).then(function () {
      S.houseEditId = null;
      S.houseDraft = null;
      toast('Gasto guardado');
      return loadAll().then(function () { return writeHouseLog(name, prevIt, logBefore, payload, !id); });
    }).then(function () {
      renderAll();
      if (S.sheetEditId) { S.sheetEditId = null; renderTab(); openSheet(true); return; }
      setTab('casa');
    }).catch(function (e) {
      if (/month_amounts|frequency_check/.test(errMsg(e))) { setBusy(form, false); toast('Para importes distintos por mes falta ejecutar el SQL 52 en Supabase', true); return; }
      if (/months/.test(errMsg(e))) { setBusy(form, false); toast('Para elegir meses falta ejecutar el SQL 46 en Supabase', true); return; }
      failForm(form, e);
    });
  }

  function deleteHouseItem(id) {
    if (!window.confirm('¿Borrar este gasto y sus pagos?')) return;
    sb.from('house_items').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      S.houseEditId = null;
      return loadAll();
    }).then(function () {
      renderAll();
      if (S.sheetEditId) { S.sheetEditId = null; renderTab(); openSheet(true); return; }
      setTab('casa');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function saveHousePayment(form) {
    var cents = GF.parseEuros(form.elements.hamount.value);
    if (cents === null || cents < 0) { toast('Importe no válido', true); return; }
    var date = form.elements.hdate.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha no válida', true); return; }
    var method = form.elements.hmethod.value;
    var itemId = form.elements.hitem.value;
    var pItem = S.houseItems.filter(function (x) { return x.id === itemId; })[0];
    var covered = form.elements.hpaidby.value === 'aporte';
    if (!form.elements.hpaidby.value && personalNoCommon(pItem, form.elements.hmonth.value) &&
        !window.confirm('Es un gasto personal de ' + memberName(pItem.split_member) +
          ' y desde enero no debería salir de la cuenta común. ¿Guardarlo igualmente como pagado con la cuenta común?')) return;
    setBusy(form, true);
    var row = {
      household_id: S.householdId,
      item_id: itemId,
      due_month: form.elements.hmonth.value,
      amount_cents: cents,
      paid_on: date,
      paid_by: covered ? null : form.elements.hpaidby.value || null,
      payment_method: method || null
    };
    if (covered) row.own_contribution = true;
    if (form.elements.hbudget && form.elements.hbudget.value) row.budget_month = form.elements.hbudget.value;
    sb.from('house_payments').insert(row).select().single().then(function (r) {
      if (r.error) throw r.error;
      var f = form.elements.hreceipt && form.elements.hreceipt.files && form.elements.hreceipt.files[0];
      return (f ? uploadPayReceipt(r.data.id, f) : Promise.resolve()).then(function () { return r; });
    }).then(function (r) {
      S.housePayItem = null;
      addHouseLedger(r.data, itemId);
      toast('Pago registrado');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('casa');
    }).catch(function (e) { failForm(form, e); });
  }

  // Parte que corresponde al otro miembro en un gasto de casa (según 70/30, 50/50 o 100 %).
  function sharePctFor(item, uid) {
    if (item.split_pct === 50) return 50;
    if (item.split_pct === 100) return item.split_member === uid ? 100 : 0;
    return item.split_member === uid ? item.split_pct : 100 - item.split_pct;
  }

  // Si lo pagó un miembro con su dinero, el otro queda debiendo su parte (diferencia enlazada al pago).
  function addHouseLedger(hp, itemId) {
    if (!hp || !hp.paid_by || houseOnCard(hp)) return; // con tarjeta de crédito va a la deuda de la tarjeta
    var item = S.houseItems.filter(function (i) { return i.id === itemId; })[0];
    var p = partnerRow();
    var other = hp.paid_by === meId() ? (p ? p.user_id : null) : meId();
    if (!item || !other) return;
    var amt = Math.round(hp.amount_cents * sharePctFor(item, other) / 100);
    if (amt <= 0) return;
    sb.from('debt_ledger').insert({
      household_id: S.householdId, debt_id: null, house_payment_id: hp.id,
      debtor_id: other, creditor_id: hp.paid_by, amount_cents: amt,
      origin: item.name + ' · ' + monthLabel(hp.due_month), origin_date: hp.paid_on, created_by: meId()
    }).then(function (r) {
      if (r.error) throw r.error;
    }).catch(function (e) {
      toast('Pago guardado, pero no se pudo registrar la diferencia: ' + errMsg(e), true);
    });
  }

  // Lee del editor del gasto los datos del pago del mes. null = no hay pago o no cambió nada;
  // false = dato no válido (ya avisado).
  function housePayEditFromForm(form) {
    var el = form.elements;
    if (!el.ppay) return null;
    var old = S.housePayments.filter(function (x) { return x.id === el.ppay.value; })[0];
    if (!old) return null;
    var cents = GF.parseEuros(el.pamount.value);
    if (cents === null || cents < 0) { toast('Importe del pago no válido', true); return false; }
    var date = el.pdate.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha del pago no válida', true); return false; }
    var covered = el.ppaidby.value === 'aporte';
    var paidBy = covered ? null : el.ppaidby.value || null;
    var method = el.pmethod.value || null;
    // Mes con cuyo dinero se pagó: se guarda si se eligió a mano; en automático (null) manda la fecha del pago.
    var bm = old.budget_month || null;
    if (el.pbudget) bm = el.pbudget.value || null;
    if (bm === (old.budget_month || null) && cents === old.amount_cents && date === old.paid_on && paidBy === (old.paid_by || null) &&
        method === (old.payment_method || null) && covered === !!old.own_contribution) return null;
    var row = {
      household_id: S.householdId, item_id: old.item_id, due_month: old.due_month,
      amount_cents: cents, paid_on: date, paid_by: paidBy, payment_method: method
    };
    if (old.receipt_path) row.receipt_path = old.receipt_path;
    if (bm) row.budget_month = bm;
    if (covered) row.own_contribution = true;
    return { old: old, row: row };
  }

  // Corrige un pago ya registrado. Solo puede haber un pago por gasto y mes: primero se borra el
  // anterior (con su diferencia en Deudas) y luego se crea el corregido. Si falla, se repone el anterior.
  function replaceHousePayment(old, row, itemId) {
    if (!old) {
      return sb.from('house_payments').insert(row).select().single().then(function (r) {
        if (r.error) throw r.error;
        addHouseLedger(r.data, itemId);
      });
    }
    var restore = {};
    ['household_id', 'item_id', 'due_month', 'amount_cents', 'paid_on', 'paid_by', 'payment_method', 'receipt_path', 'budget_month', 'own_contribution'].forEach(function (k) {
      if (k in old) restore[k] = old[k];
    });
    return sb.from('house_payments').delete().eq('id', old.id).then(function (d) {
      if (d.error) throw d.error;
      return sb.from('house_payments').insert(row).select().single().then(function (r) {
        if (!r.error) { addHouseLedger(r.data, itemId); return; }
        return sb.from('house_payments').insert(restore).select().single().then(function (back) {
          if (!back.error) addHouseLedger(back.data, itemId);
          throw r.error;
        });
      });
    });
  }

  function undoHousePayment(id) {
    sb.from('house_payments').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('casa');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // ---------- listas: compra habitual y extras ----------
  // Categorías amplias, en el orden de los pasillos habituales.
  var SHOP_CATEGORIES = ['Frutas y verduras', 'Panadería', 'Carnes', 'Charcutería', 'Pescado', 'Lácteos', 'Despensa',
    'Bebidas', 'Congelados', 'Limpieza', 'Higiene personal', 'Bebé y niños', 'Otros'];

  // Palabras clave por categoría. Se miran en este orden: la primera que coincide gana.
  var SHOP_KEYWORDS = [
    ['Limpieza', 'detergente|lavavajillas|lejía|lejia|suavizante|estropajo|bayeta|fregasuelos|friegasuelos|ariel|limpi|papel higi|papel de cocina|servilleta|bolsas de basura'],
    ['Higiene personal', 'champú|champu|gel de ducha|jabón|jabon|dentífrico|dentifrico|pasta de dientes|desodorante|compresa|maquinilla|crema|colonia'],
    ['Bebé y niños', 'pañal|panal|toallitas|bebé|bebe|papilla'],
    ['Congelados', 'congelad|helado|croqueta'],
    ['Charcutería', 'jamón|jamon|fiambre|salchichón|salchichon|fuet|mortadela|chopped|salami|charcut'],
    ['Pescado', 'pescado|merluza|salmón|salmon|atún|atun|gambas|pulpo|sardina|bacalao|mejillón|mejillon'],
    ['Carnes', 'pollo|pavo|ternera|cerdo|carne|hamburguesa|chorizo|salchicha|longaniza|bacon|filete|pechuga|picadillo|lomo|costilla'],
    ['Despensa', 'triturado|galleta|cereal|muesli|arroz|pasta|macarr|espagueti|harina|aceite|vinagre|sal |azúcar|azucar|legumbre|lenteja|garbanzo|alubia|conserva|cacao|salsa|mayonesa|ketchup|miel|mermelada|tortita|nuez|almendra|frutos secos|patatas fritas|snack|chocolate|colacao|ñoquis|noquis|sopa'],
    ['Lácteos', 'leche|yogur|yogurt|queso|mantequilla|nata|huevo|kéfir|kefir|requesón'],
    ['Bebidas', 'agua|zumo|refresco|cerveza|vino|yerba|té |infusión|tónica|tonica|cola|café|cafe|bebida|sidra|cava'],
    ['Panadería', 'pan |pan$|pan de|baguette|bollo|magdalena|bizcocho|croissant|tostada'],
    ['Frutas y verduras', 'manzana|plátan|platan|banana|naranja|pera|tomate|patata|cebolla|calabaza|lechuga|zanahoria|fruta|verdura|limón|limon|kiwi|uva|fresa|pimiento|ajo|champiñ|champin|pepino|aguacate|cebolleta|puerro|espinaca|melón|melon|sandía|sandia|mandarina']
  ];

  function categoryFor(name) {
    var n = ' ' + String(name || '').toLowerCase() + ' ';
    for (var i = 0; i < SHOP_KEYWORDS.length; i++) {
      var parts = SHOP_KEYWORDS[i][1].split('|');
      for (var j = 0; j < parts.length; j++) {
        if (n.indexOf(parts[j]) >= 0) return SHOP_KEYWORDS[i][0];
      }
    }
    return 'Otros';
  }

  function categoryOf(item) {
    // Una categoría guardada que ya no existe (nombre antiguo) se muestra en la calculada, para que
    // el producto no desaparezca de la vista Por categorías.
    if (item.category && SHOP_CATEGORIES.indexOf(item.category) >= 0) return item.category;
    return categoryFor(item.name);
  }

  function catOptions(selected) {
    return SHOP_CATEGORIES.map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === selected ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
  }

  // Para quién es un extra: Casa o el nombre de un hijo.
  function forName(x) {
    if (!x.for_who || x.for_who === 'casa') return 'Casa';
    var pos = parseInt(x.for_who.replace('hijo', ''), 10);
    var child = S.children[pos - 1];
    return child ? child.name : 'Hijo ' + pos;
  }

  function forOptions(selected) {
    var list = [['casa', 'Casa']];
    for (var i = 1; i <= 3; i++) {
      var c = S.children[i - 1];
      list.push(['hijo' + i, c ? c.name : 'Hijo ' + i]);
    }
    return list.map(function (o) {
      return '<option value="' + o[0] + '"' + (selected === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('');
  }

  // Lista de la compra: ocultar lo ya comprado (solo pendientes). Se guarda en este dispositivo.
  function shopOnlyPending() {
    try { return localStorage.getItem('gf_shop_pending') === '1'; } catch (e) { return false; }
  }

  function shopView() {
    try { return localStorage.getItem('gf_shop_view') === 'alfabetico' ? 'alfabetico' : 'categorias'; } catch (e) { return 'categorias'; }
  }

  function setShopView(v) {
    try { localStorage.setItem('gf_shop_view', v); } catch (e) { /* ignorar */ }
    renderListas();
  }

  // ---------- vista en tabla (miniatura, tipo Excel) de cada pestaña ----------
  function sheetCell(v, cls) {
    return '<td' + (cls ? ' class="' + cls + '"' : '') + '>' + (v === null || v === undefined || v === '' ? '—' : esc(String(v))) + '</td>';
  }

  // Pestañas cuya tabla lleva filtro y orden en cada columna y lupa para buscar en toda la tabla.
  var SHEET_TOOLS = ['casa', 'gastos', 'balance'];
  function sheetHasTools() { return SHEET_TOOLS.indexOf(S.tab) >= 0; }
  // Estado de la tabla de cada pestaña: orden, filtros por columna y búsqueda.
  function sheetView() {
    if (!S.sheetViews) S.sheetViews = {};
    return S.sheetViews[S.tab] || (S.sheetViews[S.tab] = { sort: null, filters: {}, q: '' });
  }

  // Texto de cada celda de una fila (la casilla de Validado cuenta como Sí / No).
  var sheetTpl = null;
  function sheetRowTexts(cells) {
    if (!sheetTpl) sheetTpl = document.createElement('template');
    sheetTpl.innerHTML = '<table><tbody><tr>' + cells + '</tr></tbody></table>';
    return Array.prototype.map.call(sheetTpl.content.querySelectorAll('td'), function (td) {
      var chk = td.querySelector('input[type=checkbox]');
      if (chk) return chk.checked ? 'Sí' : 'No';
      var t = td.textContent.trim();
      return t === '—' ? '' : t;
    });
  }

  // Clave para ordenar: fechas dd/mm/aaaa e importes como números; el resto como texto.
  function sheetSortKey(t) {
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
    if (m) return Number(m[3] + m[2] + m[1]);
    var v = sheetValue(t);
    return typeof v === 'number' ? v : t;
  }
  function sheetCompare(a, b) {
    if (a === '' || b === '') return a === b ? 0 : a === '' ? 1 : -1; // vacíos al final
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    if (typeof a === 'number') return -1;
    if (typeof b === 'number') return 1;
    return a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });
  }

  var FUNNEL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18l-7 8.5V19l-4 2v-7.5z" fill="currentColor"/></svg>';

  function sheetTable(head, rows) {
    var tools = sheetHasTools();
    var v = tools ? sheetView() : null;
    var items = rows.map(function (r, i) {
      var o = (r && r.cells !== undefined) ? r : { cells: Array.isArray(r) ? r.join('') : r };
      return { id: o.id || null, kind: o.kind || 'mov', pin: !!o.pin, cells: o.cells, idx: i, texts: tools ? sheetRowTexts(o.cells) : null };
    });
    S.sheetRows = items;
    var shown = items;
    if (tools) {
      var pinned = items.filter(function (x) { return x.pin; });
      shown = items.filter(function (x) { return !x.pin; });
      Object.keys(v.filters).forEach(function (c) {
        var allow = v.filters[c];
        if (!allow) return;
        shown = shown.filter(function (x) { return allow.indexOf(x.texts[c] || '') >= 0; });
      });
      if (v.sort) {
        var c = v.sort.col, dir = v.sort.dir;
        shown = shown.slice().sort(function (x, y) {
          return (sheetCompare(sheetSortKey(x.texts[c] || ''), sheetSortKey(y.texts[c] || '')) * dir) || (x.idx - y.idx);
        });
      }
      shown = pinned.concat(shown);
    }
    var h = '<tr>' + head.map(function (t, i) {
      var num = i >= head.length - 3 && /Importe|Cuota|Total|Pendiente|Pagado|Gastos|Saldo/.test(t);
      if (!tools) return '<th' + (num ? ' class="num"' : '') + '>' + esc(t) + '</th>';
      var fOn = !!v.filters[i];
      var sOn = v.sort && v.sort.col === i;
      return '<th class="th-tools' + (num ? ' num' : '') + '"><span class="th-l">' + esc(t) + '</span><span class="th-btns">' +
        '<button type="button" class="th-btn' + (fOn || S.sheetFilterCol === i ? ' on' : '') + '" data-action="sheet-filter" data-col="' + i + '" title="Filtrar" aria-label="Filtrar ' + esc(t) + '">' + FUNNEL_SVG + '</button>' +
        '<button type="button" class="th-btn' + (sOn ? ' on' : '') + '" data-action="sheet-sort" data-col="' + i + '" title="Ordenar" aria-label="Ordenar ' + esc(t) + '">' +
        (sOn ? (v.sort.dir > 0 ? '↑' : '↓') : '↕') + '</button></span></th>';
    }).join('') + '</tr>';
    var formShown = false;
    var b = shown.map(function (r) {
      // Fila editable: al pulsarla se abre debajo el mismo formulario que en la lista.
      if (r.id) {
        var sel = S.sheetEditId === r.id;
        var html = '<tr class="sheet-edit' + (sel ? ' sel' : '') + '" data-action="sheet-row" data-kind="' + r.kind + '" data-id="' + esc(r.id) + '">' + r.cells + '</tr>';
        if (sel && !formShown) {
          var form = '';
          if (r.kind === 'house') {
            if (S.houseItems.some(function (x) { return x.id === r.id; })) form = houseFormHtml(r.id);
          } else {
            var mv = S.movements.filter(function (m) { return m.id === r.id; })[0];
            if (mv) form = movementFormHtml(mv.kind, mv);
          }
          if (form) { formShown = true; html += '<tr class="sheet-form"><td colspan="' + head.length + '">' + form + '</td></tr>'; }
        }
        return html;
      }
      return '<tr>' + r.cells + '</tr>';
    }).join('');
    var empty = items.length ? 'Ninguna fila con estos filtros' : 'Sin datos';
    return '<table class="table sheet-table"><thead>' + h + '</thead><tbody>' + (b || '<tr><td colspan="' + head.length + '">' + empty + '</td></tr>') + '</tbody></table>';
  }

  // Barra de la tabla: lupa para buscar en toda la tabla, filtros activos y panel del filtro de una columna.
  function sheetToolsHtml(head) {
    if (!sheetHasTools()) return '';
    var v = sheetView();
    var html = '<div class="sheet-search">' +
      '<span class="sheet-lupa" aria-hidden="true">🔍</span>' +
      '<input id="sheet-search" type="search" inputmode="search" autocomplete="off" placeholder="Buscar en toda la tabla" value="' + esc(v.q) + '">' +
      '<span id="sheet-hits" class="sheet-hits"></span>' +
      '<button type="button" class="btn mini" data-action="sheet-search-next" title="Siguiente coincidencia" aria-label="Siguiente coincidencia">↓</button>' +
      (v.q ? '<button type="button" class="btn mini" data-action="sheet-search-clear" aria-label="Borrar búsqueda">✕</button>' : '') +
      '</div>';
    var act = Object.keys(v.filters).filter(function (c) { return v.filters[c]; });
    if (act.length || v.sort) {
      html += '<div class="sheet-active">' +
        (act.length ? 'Filtro: ' + act.map(function (c) { return '<b>' + esc(head[c] || '') + '</b>'; }).join(', ') : '') +
        (v.sort ? (act.length ? ' · ' : '') + 'Orden: <b>' + esc(head[v.sort.col] || '') + ' ' + (v.sort.dir > 0 ? '↑' : '↓') + '</b>' : '') +
        ' <button type="button" class="btn mini" data-action="sheet-reset">✕ Quitar filtros y orden</button></div>';
    }
    var c = S.sheetFilterCol;
    if (c !== null && c !== undefined && head[c] !== undefined) {
      // Valores de esa columna en las filas que dejan pasar los demás filtros.
      var rows = (S.sheetRows || []).filter(function (x) {
        return !x.pin && Object.keys(v.filters).every(function (k) {
          return Number(k) === c || !v.filters[k] || v.filters[k].indexOf(x.texts[k] || '') >= 0;
        });
      });
      var counts = {};
      rows.forEach(function (x) { var t = x.texts[c] || ''; counts[t] = (counts[t] || 0) + 1; });
      var vals = Object.keys(counts).sort(function (a, b) { return sheetCompare(sheetSortKey(a), sheetSortKey(b)); });
      var cur = v.filters[c];
      html += '<div class="sheet-filter"><div class="sf-head"><b>Filtrar: ' + esc(head[c]) + '</b>' +
        '<button type="button" class="btn mini" data-action="sheet-filter-close" aria-label="Cerrar">✕</button></div>' +
        (vals.length > 8 ? '<input id="sheet-filter-find" type="search" autocomplete="off" placeholder="Buscar valor">' : '') +
        '<div class="sf-btns"><button type="button" class="btn mini" data-action="sheet-filter-all">Todos</button>' +
        '<button type="button" class="btn mini" data-action="sheet-filter-none">Ninguno</button></div>' +
        '<div class="sf-list">' + vals.map(function (t) {
          return '<label class="sf-opt" data-sf="' + esc(normText(t)) + '"><input type="checkbox" value="' + esc(t) + '"' +
            (!cur || cur.indexOf(t) >= 0 ? ' checked' : '') + '> <span>' + (t ? esc(t) : '<i>(vacío)</i>') + '</span> <span class="muted">' + counts[t] + '</span></label>';
        }).join('') + '</div>' +
        '<div class="sf-btns"><button type="button" class="btn mini primary" data-action="sheet-filter-apply">Aplicar</button>' +
        (cur ? '<button type="button" class="btn mini" data-action="sheet-filter-clear">Quitar filtro</button>' : '') + '</div></div>';
    }
    return html;
  }

  // Resalta en la tabla lo que se busca (sin distinguir mayúsculas ni acentos).
  function sheetFold(ch) {
    var f = ch.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return f.length === 1 ? f : ch.toLowerCase();
  }
  function sheetHighlight(jump) {
    var body = $('sheet-body');
    var hitsEl = $('sheet-hits');
    if (!body) return;
    body.querySelectorAll('mark.sheet-mark').forEach(function (mk) {
      var p = mk.parentNode;
      p.replaceChild(document.createTextNode(mk.textContent), mk);
      p.normalize();
    });
    body.querySelectorAll('tr.sheet-hit').forEach(function (tr) { tr.classList.remove('sheet-hit'); });
    var q = sheetHasTools() ? (sheetView().q || '').trim() : '';
    if (!q) { if (hitsEl) hitsEl.textContent = ''; S.sheetHit = -1; return; }
    var needles = [Array.prototype.map.call(q, sheetFold).join('')];
    // "12.42" también encuentra "12,42".
    if (/^[\d.]+$/.test(q) && q.indexOf('.') >= 0) needles.push(q.replace(/\./g, ','));
    var marks = [];
    body.querySelectorAll('tbody tr:not(.sheet-form) td').forEach(function (td) {
      var walker = document.createTreeWalker(td, NodeFilter.SHOW_TEXT, null);
      var nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(function (node) {
        var txt = node.nodeValue;
        var folded = Array.prototype.map.call(txt, sheetFold).join('');
        var ranges = [];
        needles.forEach(function (n) {
          var from = 0, k;
          while (n && (k = folded.indexOf(n, from)) >= 0) { ranges.push([k, k + n.length]); from = k + n.length; }
        });
        if (!ranges.length) return;
        ranges.sort(function (a, b) { return a[0] - b[0]; });
        var frag = document.createDocumentFragment();
        var pos = 0;
        ranges.forEach(function (r) {
          if (r[0] < pos) return;
          if (r[0] > pos) frag.appendChild(document.createTextNode(txt.slice(pos, r[0])));
          var mk = document.createElement('mark');
          mk.className = 'sheet-mark';
          mk.textContent = txt.slice(r[0], r[1]);
          frag.appendChild(mk);
          marks.push(mk);
          pos = r[1];
        });
        if (pos < txt.length) frag.appendChild(document.createTextNode(txt.slice(pos)));
        node.parentNode.replaceChild(frag, node);
        var tr = td.parentNode;
        if (tr) tr.classList.add('sheet-hit');
      });
    });
    var rowsHit = body.querySelectorAll('tr.sheet-hit').length;
    if (hitsEl) hitsEl.textContent = marks.length ? rowsHit + (rowsHit === 1 ? ' fila' : ' filas') : 'Nada';
    if (!marks.length) { S.sheetHit = -1; return; }
    if (jump) {
      S.sheetHit = jump === 'next' ? (S.sheetHit + 1) % marks.length : 0;
      var cur = marks[S.sheetHit];
      cur.classList.add('cur');
      if (cur.scrollIntoView) cur.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }

  function sheetData(tab) {
    var a = meId();
    var p = partnerRow();
    var b = p ? p.user_id : null;
    if (tab === 'casa') {
      var month = viewMonth();
      var head = ['Concepto', 'Grupo', 'Importe mes', 'Reparto', 'Estado', 'Pagado por', 'Cómo', 'Fecha pago'];
      var rows = houseEntries(month).map(function (en) {
        var pay = housePaymentOf(en.item.id, month);
        return { id: en.item.id, kind: 'house', cells: sheetCell(en.item.name) + sheetCell(houseGroupLabel(en.item)) +
          sheetCell(houseAmountLabel(en, pay), 'num') + sheetCell(splitLabel(en.item)) +
          sheetCell(pay ? 'Pagado' : 'Pendiente', pay ? 'st-paid' : 'st-pend') +
          sheetCell(pay ? (pay.paid_by ? memberName(pay.paid_by) : 'Cuenta común') : '') +
          sheetCell(pay ? pay.payment_method : '') + sheetCell(pay ? fmtDate(pay.paid_on) : '') };
      });
      notAppliesItems(month, houseEntries(month)).forEach(function (it) {
        rows.push({ id: it.id, kind: 'house', cells: sheetCell(it.name) + sheetCell(houseGroupLabel(it)) +
          sheetCell('No aplica') + sheetCell(splitLabel(it)) + sheetCell('No aplica') + sheetCell('') + sheetCell('') + sheetCell('') });
      });
      return { title: 'Casa y niños · ' + monthLabel(month), head: head, rows: rows };
    }
    if (tab === 'gastos') {
      // Misma lista que se ve en Gastos Extra (mes, filtro Para quién y orden actuales).
      var xl = S.extraShown || [];
      var xh = ['Validado', 'Bloque', 'Categoría', 'Fecha', 'Descripción', 'Hijo', 'Importe', 'Cuenta', 'Reparto'];
      var xr = xl.map(function (x) {
        return { id: x.id, kind: 'mov', cells: '<td class="val-cell">' + validatedBoxHtml(x) + '</td>' + sheetCell('Gasto extra') + sheetCell(x.category) + sheetCell(fmtDate(x.movement_date)) + sheetCell(x.description) +
          sheetCell(forWhoText(x)) + sheetCell(GF.formatCents(x.amount_cents), 'num') + sheetCell(accountLabel(x.member_id)) +
          sheetCell(movSplitText(x)) };
      });
      return { title: 'Gastos extra · ' + monthLabel(viewMonth()), head: xh, rows: xr };
    }
    if (tab === 'balance') {
      var bs = S.balanceShown || { month: viewMonth(), rows: [] };
      var op = openingBalance(bs.month);
      var run = op;
      var bh = ['Fecha', 'Concepto', 'Tipo', 'Detalle', 'Importe', 'Saldo'];
      var br = [];
      if (op) br.push({ pin: true, cells: sheetCell('') + sheetCell('Saldo inicial') + sheetCell('') + sheetCell('') + sheetCell('') + sheetCell(GF.formatCents(op), 'num') });
      bs.rows.forEach(function (r) {
        run += r.cents;
        var cells = sheetCell(fmtDate(r.date)) + sheetCell(r.text) +
          sheetCell(r.type === 'in' ? 'Entrada' : r.type === 'fijo' ? 'Gasto fijo' : r.type === 'personal' ? 'Tarjeta personal' : r.type === 'retirada' ? 'Salida' : 'Gasto extra') + sheetCell(r.sub) +
          sheetCell(GF.formatCents(r.cents), 'num') + sheetCell(GF.formatCents(run), 'num');
        br.push(r.id ? { id: r.id, kind: 'mov', cells: cells } : r.itemId ? { id: r.itemId, kind: 'house', cells: cells } : cells);
      });
      return { title: 'Balance cuenta común · ' + monthLabel(bs.month), head: bh, rows: br };
    }
    if (tab === 'resumen' || tab === 'saldo') {
      var gh = ['Bloque', 'Categoría', 'Fecha', 'Descripción', 'Hijo', 'Importe', 'Pagó', 'Reparto'];
      var gsorted = filteredExpenses().slice().sort(function (x, y) {
        return EXP_BLOCKS.indexOf(expenseBlock(x)) - EXP_BLOCKS.indexOf(expenseBlock(y)) ||
          expenseCat(x).localeCompare(expenseCat(y), 'es') || (x.expense_date < y.expense_date ? -1 : 1);
      });
      var gr = gsorted.map(function (e) {
        return sheetCell(expenseBlockTitle(expenseBlock(e))) + sheetCell(expenseCat(e)) + sheetCell(fmtDate(e.expense_date)) + sheetCell(e.description) +
          sheetCell(childName(e.child_id)) + sheetCell(GF.formatCents(e.amount_cents), 'num') +
          sheetCell(e.paid_by ? memberName(e.paid_by) : 'Cuenta común') + sheetCell(splitText(e));
      });
      return { title: 'Gastos por bloque y categoría (filtros actuales)', head: gh, rows: gr };
    }
    if (tab === 'listas') {
      var lh = ['Tipo', 'Producto', 'Categoría / para', 'Estado', 'Fecha'];
      var lr = S.shoppingItems.map(function (x) {
        return sheetCell(x.kind === 'extra' ? 'Extra' : 'Compra') + sheetCell(x.name) +
          sheetCell(x.kind === 'extra' ? forName(x) : categoryOf(x)) +
          sheetCell(x.done ? 'Comprado' : 'Pendiente', x.done ? 'st-paid' : 'st-pend') +
          sheetCell(x.done && x.done_on ? fmtDate(x.done_on) : '');
      });
      return { title: 'Listas', head: lh, rows: lr };
    }
    if (tab === 'deudas') {
      var dh = ['Deuda', 'Total', 'Saldado', '%', 'Queda', 'Reparto', 'Adelantó', 'Cómo'];
      var dr = S.debts.map(function (d) {
        var sums = debtSums(d);
        return sheetCell(d.name) + sheetCell(GF.formatCents(sums.total), 'num') +
          sheetCell(GF.formatCents(sums.paid), 'num') + sheetCell(sums.pct + ' %', 'num') +
          sheetCell(GF.formatCents(sums.rem), 'num' + (sums.done ? ' st-paid' : '')) +
          sheetCell(debtAssignedText(d)) + sheetCell(d.paid_by ? memberName(d.paid_by) : '') + sheetCell(d.payment_method);
      });
      return { title: 'Deudas', head: dh, rows: dr };
    }
    return null;
  }

  function openSheet(keepScroll) {
    try {
      var sc = keepScroll ? $('sheet-body').scrollTop : 0;
      var data = sheetData(S.tab);
      if (!data) { toast('Esta pestaña no tiene tabla', true); return; }
      $('sheet-title').textContent = data.title;
      $('sheet-body').innerHTML = sheetTable(data.head, data.rows);
      var hadFocus = document.activeElement && document.activeElement.id === 'sheet-search';
      var tl = $('sheet-tools');
      if (tl) tl.innerHTML = sheetToolsHtml(data.head);
      if (hadFocus && $('sheet-search')) { var si = $('sheet-search'); si.focus(); si.setSelectionRange(si.value.length, si.value.length); }
      $('sheet').classList.remove('hidden');
      $('sheet-body').scrollTop = sc;
      sheetHighlight(false);
    } catch (e) {
      toast('No se pudo crear la tabla: ' + errMsg(e), true);
    }
  }

  // ---------- gráficos de la pestaña (Gastos Fijos, Gastos Extra y Balance) ----------
  // Muestran cómo se reparte lo que se ve en la pestaña: por categoría, por persona, etc.
  // Tarta (donut) o barras, dibujados aquí mismo en SVG/HTML, sin librerías (funciona sin conexión).
  var CHART_TABS = ['casa', 'gastos', 'balance'];
  var CHART_MAX = 7; // a partir del 8º, todo junto en "Otros"
  var PIE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 3.05A9 9 0 1 0 20.95 13H11z" fill="currentColor"/><path d="M13 1.05V11h9.95A10 10 0 0 0 13 1.05z" fill="currentColor" opacity=".55"/></svg>';

  // Vistas de cada pestaña: [clave, nombre del botón]. 'cruce' = barras apiladas por persona.
  var CHART_DIMS = {
    casa: [['grupo', 'Grupo'], ['concepto', 'Concepto'], ['persona', 'Persona'], ['cruce', 'Grupo y persona'], ['pagador', 'Quién pagó'], ['estado', 'Estado']],
    gastos: [['categoria', 'Categoría'], ['persona', 'Persona'], ['cruce', 'Categoría y persona'], ['para', 'Para quién'], ['cuenta', 'Cuenta']],
    balance: [['tipo', 'Tipo de gasto'], ['categoria', 'Categoría'], ['persona', 'Persona'], ['cruce', 'Categoría y persona'], ['entradas', 'Entradas']]
  };

  function chartView() {
    if (!S.chartViews) S.chartViews = {};
    return S.chartViews[S.tab] || (S.chartViews[S.tab] = { dim: CHART_DIMS[S.tab][0][0], type: 'tarta', pick: null });
  }

  // Los dos miembros, siempre en el mismo orden (y con el mismo color) en todos los gráficos.
  function chartMembers() {
    return S.members.map(function (m) { return m.user_id; }).slice(0, 2);
  }

  // Reparte un importe entre los miembros según el % del primero (pctA). null = reparto a determinar.
  function chartShare(add, cents, pctA, cat) {
    var ms = chartMembers();
    if (pctA === null || ms.length < 2) { add(cat, 'A determinar', cents, 'tbd'); return; }
    var pa = Math.round(cents * pctA / 100);
    if (pa) add(cat, memberName(ms[0]), pa, 'm0');
    if (cents - pa) add(cat, memberName(ms[1]), cents - pa, 'm1');
  }
  function movPctA(x) {
    if (x.split_tbd) return null;
    var a = chartMembers()[0];
    if (x.split_pct === 50 || !x.split_member) return 50;
    return x.split_member === a ? x.split_pct : 100 - x.split_pct;
  }
  function housePctA(it, month) {
    if (it.split_tbd) return null;
    var a = chartMembers()[0];
    var pct = pickFor(it.id, month, a);
    return pct === null ? defaultPctFor(it, a) : pct;
  }

  // Datos del gráfico: { title, unit, items: [{label, cents, key}] } o, para 'cruce', { rows: [{label, total, parts}] }.
  function chartData(tab, dim) {
    var groups = {}, order = [];
    var cross = dim === 'cruce';
    // add(cat, serie, cents, clave de color fija opcional)
    function add(cat, label, cents, key) {
      if (!cents) return;
      var k = cross ? cat : label;
      if (!groups[k]) { groups[k] = { label: k, cents: 0, key: cross ? null : (key || null), parts: {} }; order.push(k); }
      groups[k].cents += cents;
      if (cross) groups[k].parts[key || label] = (groups[k].parts[key || label] || 0) + cents;
    }
    function plain(label, cents, key) { add(null, label, cents, key); }
    var title = '';
    if (tab === 'casa') {
      var month = viewMonth();
      title = 'Gastos fijos · ' + monthLabel(month);
      houseEntries(month).forEach(function (en) {
        var it = en.item;
        var pay = housePaymentOf(it.id, month);
        var c = pay ? pay.amount_cents : en.amount;
        if (dim === 'grupo') plain(houseGroupLabel(it), c);
        else if (dim === 'concepto') plain(it.name, c);
        else if (dim === 'persona') chartShare(add, c, housePctA(it, month), null);
        else if (dim === 'cruce') chartShare(add, c, housePctA(it, month), houseGroupLabel(it));
        else if (dim === 'pagador') plain(!pay ? 'Pendiente de pagar' : pay.paid_by ? memberName(pay.paid_by) : 'Cuenta común', c, !pay ? 'pend' : null);
        else if (dim === 'estado') plain(pay ? 'Pagado' : 'Pendiente', c, pay ? 'paid' : 'pend');
      });
    } else if (tab === 'gastos') {
      title = 'Gastos extra · ' + monthLabel(viewMonth());
      (S.extraShown || []).forEach(function (x) {
        var c = x.amount_cents;
        var cat = x.category || 'Sin categoría';
        if (dim === 'categoria') plain(cat, c);
        else if (dim === 'persona') chartShare(add, c, movPctA(x), null);
        else if (dim === 'cruce') chartShare(add, c, movPctA(x), cat);
        else if (dim === 'cuenta') plain(accountShort(x.member_id), c);
        else if (dim === 'para') {
          // Un gasto para varios se reparte a partes iguales entre ellos.
          var opts = forWhoOpts();
          var names = (x.for_who || []).map(function (k) {
            var o = opts.filter(function (o) { return o[0] === k; })[0];
            return o ? o[1] : '';
          }).filter(Boolean);
          if (!names.length) { plain('Sin indicar', c); return; }
          var each = Math.floor(c / names.length), rest = c - each * names.length;
          names.forEach(function (n, i) { plain(n, each + (i === 0 ? rest : 0)); });
        }
      });
    } else if (tab === 'balance') {
      var bs = S.balanceShown || { month: viewMonth(), rows: [] };
      title = 'Balance · ' + monthLabel(bs.month);
      bs.rows.forEach(function (r) {
        var mv = r.id ? S.movements.filter(function (m) { return m.id === r.id; })[0] : null;
        var it = r.itemId ? S.houseItems.filter(function (h) { return h.id === r.itemId; })[0] : null;
        if (r.type === 'in') {
          if (dim === 'entradas') plain(mv && mv.member_id ? memberName(mv.member_id) : 'Otros ingresos', r.cents);
          return;
        }
        if (dim === 'entradas' || r.type === 'retirada') return; // una salida a una cuenta personal no es un gasto
        var c = -r.cents;
        var cat = r.type === 'fijo' ? 'Fijos · ' + (it ? houseGroupLabel(it) : 'otros') : (mv && mv.category) || 'Sin categoría';
        var pctA = mv ? movPctA(mv) : it ? housePctA(it, bs.month) : null;
        if (dim === 'tipo') plain(r.type === 'fijo' ? 'Gastos fijos' : r.type === 'personal' ? 'Tarjetas personales' : 'Gastos extra', c);
        else if (dim === 'categoria') plain(cat, c);
        else if (dim === 'persona') chartShare(add, c, pctA, null);
        else if (dim === 'cruce') chartShare(add, c, pctA, cat);
      });
    }
    var items = order.map(function (k) { return groups[k]; }).filter(function (g) { return g.cents > 0; })
      .sort(function (x, y) { return y.cents - x.cents; });
    // En Persona el orden es fijo (primer miembro, segundo, a determinar), para que el color siga a la persona.
    if (dim === 'persona') {
      var rank = { m0: 0, m1: 1, tbd: 2 };
      items.sort(function (x, y) { return rank[x.key] - rank[y.key]; });
    }
    if (!cross && items.length > CHART_MAX + 1) {
      var rest = items.slice(CHART_MAX);
      items = items.slice(0, CHART_MAX);
      items.push({ label: 'Otros (' + rest.length + ')', cents: rest.reduce(function (t, g) { return t + g.cents; }, 0), key: 'otros' });
    }
    return { title: title, items: items, cross: cross };
  }

  // Color de cada porción: las personas y los estados tienen color fijo; el resto va por orden.
  function chartColor(it, i) {
    var fixed = { m0: 'var(--c1)', m1: 'var(--c2)', tbd: 'var(--c-gray)', otros: 'var(--c-gray)', paid: 'var(--c6)', pend: 'var(--c4)' };
    if (it.key && fixed[it.key]) return fixed[it.key];
    return 'var(--c' + ((i % 8) + 1) + ')';
  }

  function chartPct(c, total) {
    if (!total) return '0 %';
    var p = c * 100 / total;
    return (p >= 10 || p === 0 ? Math.round(p) : p.toFixed(1).replace('.', ',')) + ' %';
  }

  // Tarta en forma de anillo; la porción elegida se separa un poco y su importe sale en el centro.
  function pieSvg(items, total, pick) {
    var R = 90, r = 54, cx = 100, cy = 100;
    function pt(rad, a) { return [cx + rad * Math.sin(a), cy - rad * Math.cos(a)]; }
    var a0 = 0, paths = '';
    items.forEach(function (it, i) {
      var frac = it.cents / total;
      var a1 = a0 + frac * Math.PI * 2;
      var col = chartColor(it, i);
      var sel = pick === i;
      var mid = (a0 + a1) / 2, off = sel ? 6 : 0;
      var dx = off * Math.sin(mid), dy = -off * Math.cos(mid);
      var d;
      if (frac >= 0.9999) {
        d = 'M' + (cx) + ' ' + (cy - R) + 'A' + R + ' ' + R + ' 0 1 1 ' + (cx - 0.01) + ' ' + (cy - R) + 'Z' +
          'M' + (cx) + ' ' + (cy - r) + 'A' + r + ' ' + r + ' 0 1 0 ' + (cx - 0.01) + ' ' + (cy - r) + 'Z';
      } else {
        var big = a1 - a0 > Math.PI ? 1 : 0;
        var p1 = pt(R, a0), p2 = pt(R, a1), p3 = pt(r, a1), p4 = pt(r, a0);
        d = 'M' + p1.join(' ') + 'A' + R + ' ' + R + ' 0 ' + big + ' 1 ' + p2.join(' ') +
          'L' + p3.join(' ') + 'A' + r + ' ' + r + ' 0 ' + big + ' 0 ' + p4.join(' ') + 'Z';
      }
      paths += '<path d="' + d + '" fill="' + col + '" fill-rule="evenodd" transform="translate(' + dx.toFixed(2) + ' ' + dy.toFixed(2) + ')"' +
        ' class="pie-slice' + (pick !== null && !sel ? ' dim' : '') + '" data-action="chart-pick" data-i="' + i + '">' +
        '<title>' + esc(it.label + ': ' + GF.formatCents(it.cents) + ' (' + chartPct(it.cents, total) + ')') + '</title></path>';
      a0 = a1;
    });
    var center = pick !== null && items[pick]
      ? '<text x="100" y="92" class="pie-c-l">' + esc(items[pick].label.length > 16 ? items[pick].label.slice(0, 15) + '…' : items[pick].label) + '</text>' +
        '<text x="100" y="112" class="pie-c-v">' + esc(GF.formatCents(items[pick].cents)) + '</text>' +
        '<text x="100" y="128" class="pie-c-l">' + chartPct(items[pick].cents, total) + '</text>'
      : '<text x="100" y="96" class="pie-c-l">Total</text><text x="100" y="116" class="pie-c-v">' + esc(GF.formatCents(total)) + '</text>';
    return '<svg class="pie" viewBox="0 0 200 200" role="img" aria-label="Gráfico de tarta">' + paths + center + '</svg>';
  }

  // Leyenda con importe y porcentaje (hace también de tabla del gráfico).
  function chartLegend(items, total, pick) {
    return '<div class="chart-legend">' + items.map(function (it, i) {
      return '<button type="button" class="cl-row' + (pick === i ? ' on' : '') + '" data-action="chart-pick" data-i="' + i + '">' +
        '<span class="cl-dot" style="background:' + chartColor(it, i) + '"></span>' +
        '<span class="cl-l">' + esc(it.label) + '</span>' +
        '<span class="cl-v">' + esc(GF.formatCents(it.cents)) + '</span>' +
        '<span class="cl-p">' + chartPct(it.cents, total) + '</span></button>';
    }).join('') + '<div class="cl-row cl-total"><span class="cl-dot"></span><span class="cl-l">Total</span><span class="cl-v">' + esc(GF.formatCents(total)) + '</span><span class="cl-p">100 %</span></div></div>';
  }

  function chartBars(items, total, pick) {
    var max = items.reduce(function (m, it) { return Math.max(m, it.cents); }, 0) || 1;
    return '<div class="chart-bars">' + items.map(function (it, i) {
      return '<button type="button" class="cb-row' + (pick === i ? ' on' : '') + (pick !== null && pick !== i ? ' dim' : '') + '" data-action="chart-pick" data-i="' + i + '">' +
        '<span class="cb-l">' + esc(it.label) + '</span>' +
        '<span class="cb-track"><span class="cb-bar" style="width:' + Math.max(1, it.cents * 100 / max).toFixed(1) + '%;background:' + chartColor(it, i) + '"></span></span>' +
        '<span class="cb-v">' + esc(GF.formatCents(it.cents)) + ' <small>' + chartPct(it.cents, total) + '</small></span></button>';
    }).join('') + '<div class="cb-row cb-total"><span class="cb-l">Total</span><span class="cb-track"></span><span class="cb-v">' + esc(GF.formatCents(total)) + '</span></div></div>';
  }

  // Barras apiladas: cada categoría partida en lo que le toca a cada persona.
  function chartCross(items, total) {
    var ms = chartMembers();
    var series = [['m0', ms[0] ? memberName(ms[0]) : 'Yo'], ['m1', ms[1] ? memberName(ms[1]) : 'Pareja'], ['tbd', 'A determinar']];
    var used = series.filter(function (s) { return items.some(function (it) { return it.parts[s[0]]; }); });
    var max = items.reduce(function (m, it) { return Math.max(m, it.cents); }, 0) || 1;
    var sums = {};
    var rows = items.map(function (it) {
      var segs = used.map(function (s) {
        var c = it.parts[s[0]] || 0;
        sums[s[0]] = (sums[s[0]] || 0) + c;
        if (!c) return '';
        return '<span class="cb-seg" style="width:' + (c * 100 / max).toFixed(2) + '%;background:' + chartColor({ key: s[0] }, 0) + '" title="' + esc(s[1] + ': ' + GF.formatCents(c)) + '"></span>';
      }).join('');
      var detail = used.map(function (s) { return it.parts[s[0]] ? esc(s[1]) + ' ' + esc(GF.formatCents(it.parts[s[0]])) : ''; }).filter(Boolean).join(' · ');
      return '<div class="cb-row cb-cross"><span class="cb-l">' + esc(it.label) + '</span>' +
        '<span class="cb-track cb-stack">' + segs + '</span>' +
        '<span class="cb-v">' + esc(GF.formatCents(it.cents)) + '</span>' +
        '<span class="cb-detail">' + detail + '</span></div>';
    }).join('');
    var legend = '<div class="chart-legend chart-legend-inline">' + used.map(function (s) {
      return '<div class="cl-row"><span class="cl-dot" style="background:' + chartColor({ key: s[0] }, 0) + '"></span><span class="cl-l">' + esc(s[1]) + '</span>' +
        '<span class="cl-v">' + esc(GF.formatCents(sums[s[0]] || 0)) + '</span><span class="cl-p">' + chartPct(sums[s[0]] || 0, total) + '</span></div>';
    }).join('') + '</div>';
    return legend + '<div class="chart-bars">' + rows + '<div class="cb-row cb-total"><span class="cb-l">Total</span><span class="cb-track"></span><span class="cb-v">' + esc(GF.formatCents(total)) + '</span></div></div>';
  }

  function chartToolsHtml() {
    var v = chartView();
    var dims = CHART_DIMS[S.tab];
    var html = '<div class="chart-chips">' + dims.map(function (d) {
      return '<button type="button" class="chip' + (v.dim === d[0] ? ' on' : '') + '" data-action="chart-dim" data-dim="' + d[0] + '">' + esc(d[1]) + '</button>';
    }).join('') + '</div>';
    if (v.dim !== 'cruce') {
      html += '<div class="chart-type">' +
        '<button type="button" class="chip' + (v.type === 'tarta' ? ' on' : '') + '" data-action="chart-type" data-type="tarta">Tarta</button>' +
        '<button type="button" class="chip' + (v.type === 'barras' ? ' on' : '') + '" data-action="chart-type" data-type="barras">Barras</button></div>';
    }
    return html;
  }

  function openCharts() {
    try {
      if (CHART_TABS.indexOf(S.tab) < 0) { toast('Esta pestaña no tiene gráficos', true); return; }
      var v = chartView();
      var data = chartData(S.tab, v.dim);
      var total = data.items.reduce(function (t, it) { return t + it.cents; }, 0);
      if (v.pick !== null && !data.items[v.pick]) v.pick = null;
      $('charts-title').textContent = data.title;
      $('charts-tools').innerHTML = chartToolsHtml();
      var body;
      if (!data.items.length) body = '<p class="empty">No hay gastos que mostrar este mes.</p>';
      else if (data.cross) body = chartCross(data.items, total);
      else if (v.type === 'barras') body = chartBars(data.items, total, v.pick);
      else body = '<div class="chart-pie-wrap">' + pieSvg(data.items, total, v.pick) + chartLegend(data.items, total, v.pick) + '</div>';
      var note = { persona: 'Lo que le toca a cada uno según el reparto de cada gasto.', cruce: 'Lo que le toca a cada uno según el reparto de cada gasto.',
        para: 'Un gasto para varios se reparte a partes iguales entre ellos.', entradas: 'Ingresos de la cuenta común en el mes.' }[v.dim];
      if (S.tab === 'gastos') note = (note ? note + ' ' : '') + 'Con el filtro Para quién y la búsqueda de la pestaña.';
      $('charts-body').innerHTML = body + (note ? '<p class="muted chart-note">' + esc(note) + '</p>' : '');
      $('charts').classList.remove('hidden');
    } catch (e) {
      toast('No se pudo crear el gráfico: ' + errMsg(e), true);
    }
  }

  // ---------- exportar la tabla abierta a Excel (.xlsx) y compartirla ----------
  var XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = XLSX_URL;
      sc.onload = function () { window.XLSX ? resolve(window.XLSX) : reject(new Error('Excel no disponible')); };
      sc.onerror = function () { reject(new Error('Sin conexión para crear el Excel')); };
      document.head.appendChild(sc);
    });
  }

  // "1.234,56 €" -> 1234.56; el resto se deja como texto.
  function sheetValue(t) {
    t = (t || '').trim();
    if (t === '—') return '';
    if (/^-?[\d.]+(,\d+)?\s*€?$/.test(t) && /\d/.test(t)) {
      var n = Number(t.replace(/€/g, '').trim().replace(/\./g, '').replace(',', '.'));
      if (!isNaN(n)) return n;
    }
    return t;
  }

  function exportSheetExcel() {
    var table = document.querySelector('#sheet-body table');
    if (!table) { toast('No hay tabla que exportar', true); return; }
    var title = $('sheet-title').textContent || 'Tabla';
    var rows = [];
    table.querySelectorAll('tr').forEach(function (tr) {
      if (tr.classList.contains('sheet-form')) return;
      var r = [];
      tr.querySelectorAll('th,td').forEach(function (c) {
        var lab = c.tagName === 'TH' ? c.querySelector('.th-l') : null;
        r.push(c.tagName === 'TH' ? (lab || c).textContent.trim() : sheetValue(c.textContent));
      });
      rows.push(r);
    });
    toast('Creando Excel…');
    loadXlsx().then(function (X) {
      var ws = X.utils.aoa_to_sheet(rows);
      ws['!cols'] = (rows[0] || []).map(function (_, i) {
        var w = 8;
        rows.forEach(function (r) { w = Math.max(w, String(r[i] === undefined ? '' : r[i]).length + 2); });
        return { wch: Math.min(w, 40) };
      });
      var wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, ws, title.replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31) || 'Tabla');
      var out = X.write(wb, { bookType: 'xlsx', type: 'array' });
      var name = title.replace(/[^\wáéíóúñü·\- ]+/gi, '').replace(/\s+/g, '_') + '_' + new Date().toISOString().slice(0, 10) + '.xlsx';
      var mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      var file = null;
      try { file = new File([out], name, { type: mime }); } catch (e) { file = null; }
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: title }).catch(function (e) {
          if (e && e.name === 'AbortError') return;
          downloadBlob(new Blob([out], { type: mime }), name);
        });
      }
      downloadBlob(new Blob([out], { type: mime }), name);
    }).catch(function (e) { toast('No se pudo crear el Excel: ' + errMsg(e), true); });
  }

  function downloadBlob(blob, name, msg) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
    if (msg !== '') toast(msg || 'Excel descargado: ' + name);
  }

  var SHOP_TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
  var SHOP_PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/></svg>';

  // Quita el plural sencillo (tomates -> tomate, limones -> limon) para comparar palabras.
  function shopStem(w) {
    if (w.length > 4 && /es$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && /s$/.test(w)) return w.slice(0, -1);
    return w;
  }

  // ¿El producto coincide con lo escrito? Cada palabra escrita tiene que estar en el nombre, en cualquier
  // orden y sin importar tildes, mayúsculas ni plurales: "cocido jamon" encuentra "Jamón cocido" y
  // "tomates" encuentra "Tomate".
  function shopNameMatches(name, q) {
    var n = normText(name);
    if (n.indexOf(q) >= 0) return true;
    var words = n.split(' ').map(shopStem);
    return q.split(' ').every(function (qw) {
      var sq = shopStem(qw);
      return words.some(function (w) { return w.indexOf(sq) === 0 || sq.indexOf(w) === 0 && w.length >= 3; });
    });
  }

  // Lista del supermercado (solo las filas). Con texto en el buscador muestra lo que coincide,
  // comprado o no, para poder quitar el tilde; sin texto respeta "Solo pendientes".
  function shopCompraListHtml(compra) {
    var html = '';
    var view = shopView();
    var onlyPend = shopOnlyPending();
    var q = normText(S.shopQuery || '');
    if (q) {
      compra = compra.filter(function (x) { return shopNameMatches(x.name, q); });
      if (!compra.length) {
        return '<p class="empty shop-nomatch">"' + esc((S.shopQuery || '').trim()) + '" no está en la lista. Pulsa Añadir para crearlo.</p>';
      }
      html += '<p class="muted shop-found">' + compra.length + (compra.length === 1 ? ' producto coincide' : ' productos coinciden') + '. Toca la casilla para incluirlo.</p>';
    } else {
      var doneN = compra.filter(function (x) { return x.done; }).length;
      if (onlyPend) compra = compra.filter(function (x) { return !x.done; });
      if (onlyPend && !compra.length && doneN) html += '<p class="empty">Todo comprado. Quita "Solo pendientes" para ver lo comprado.</p>';
    }
    // Versión 159: las papeleras solo se ven con "Ver eliminar producto" marcado (al final de la lista).
    var trash = S.shopShowTrash ? SHOP_TRASH : '', pencil = SHOP_PENCIL;
    var byPend = function (x, y) { return (x.done ? 1 : 0) - (y.done ? 1 : 0); };
    var byName = function (x, y) { return String(x.name).localeCompare(String(y.name), 'es'); };
    var rowHtml = function (x) {
      if (S.shopEditId === x.id) {
        return '<form id="shop-edit-form" class="card form compact" data-id="' + esc(x.id) + '">' +
          '<label>Nombre<input name="sname" maxlength="80" required value="' + esc(x.name) + '"></label>' +
          '<label>Categoría<select name="scat">' + catOptions(categoryOf(x)) + '</select></label>' +
          '<div class="item-actions"><button type="submit" class="btn primary">Guardar</button>' +
          '<button type="button" class="btn" data-action="cancel-shop-edit">Cancelar</button></div></form>';
      }
      return shopRowHtml(x, 'toggle-shop', x.note ? '<span class="gx-tag">' + esc(x.note) + '</span>' : '', pencil, trash);
    };

    if (view === 'alfabetico') {
      compra.slice().sort(function (x, y) { return byPend(x, y) || byName(x, y); }).forEach(function (x) {
        html += rowHtml(x);
      });
    } else {
      // Por categorías: dentro de cada grupo, pendientes arriba y orden alfabético.
      SHOP_CATEGORIES.forEach(function (cat) {
        var group = compra.filter(function (x) { return categoryOf(x) === cat; })
          .sort(function (x, y) { return byPend(x, y) || byName(x, y); });
        if (!group.length) return;
        var pend = group.filter(function (x) { return !x.done; }).length;
        html += '<h3>' + esc(cat) + ' <span class="muted">(' + pend + ' por comprar)</span></h3>';
        group.forEach(function (x) { html += rowHtml(x); });
      });
    }

    return html;
  }

  function renderListas() {
    var html = '';
    // Pendientes arriba; los comprados bajan. Pulsar Comprar en un producto lo sube otra vez.
    var compra = S.shoppingItems.filter(function (x) { return x.kind === 'compra'; })
      .sort(function (x, y) { return (x.done ? 1 : 0) - (y.done ? 1 : 0); });
    var extras = S.shoppingItems.filter(function (x) { return x.kind === 'extra'; });
    var compraPend = compra.filter(function (x) { return !x.done; }).length;
    var extrasPend = extras.filter(function (x) { return !x.done; }).length;

    // El cuadro de añadir también busca: al escribir, la lista de abajo se filtra (versión 141).
    var q = S.shopQuery || '';
    html += '<div class="card shop-add"><div class="shop-add-row">' +
      '<input id="shop-compra-name" maxlength="80" placeholder="Buscar o añadir (ej: leche)" aria-label="Buscar o añadir producto" autocomplete="off" value="' + esc(q) + '">' +
      (q ? '<button type="button" class="btn mini" data-action="shop-search-clear" aria-label="Borrar búsqueda">✕</button>' : '') +
      '<button type="button" class="btn primary" data-action="add-shop" data-kind="compra">Añadir</button></div>' +
      '<p class="muted">Al escribir se busca en la lista. Si no está, pulsa Añadir. Doble toque en un producto para editarlo.</p></div>';
    if (!compra.length) html += '<p class="empty">La lista de la compra está vacía.</p>';

    // Vista elegida: por categorías (con cabeceras) o alfabética (una sola lista). Pendientes arriba en ambas.
    var view = shopView();
    html += '<div class="shop-view">' +
      '<button type="button" class="btn' + (view === 'categorias' ? ' primary' : '') + '" data-action="shop-view" data-view="categorias">Por categorías</button>' +
      '<button type="button" class="btn' + (view === 'alfabetico' ? ' primary' : '') + '" data-action="shop-view" data-view="alfabetico">Alfabético</button></div>';
    var onlyPend = shopOnlyPending();
    html += '<label class="bal-switch shop-pend"><input type="checkbox" data-shop-pending' + (onlyPend ? ' checked' : '') + '>' +
      '<span>Solo pendientes</span></label>';
    var shopListAt = html.length;

    // Productos sin categoría guardada: se guarda la calculada, una sola vez.
    compra.forEach(function (x) {
      if (!x.category) {
        sb.from('shopping_items').update({ category: categoryFor(x.name) }).eq('id', x.id).then(function () {});
      }
    });
    // Versión 141: nueva categoría Charcutería. Jamón, jamón cocido y fiambres que estaban en Carnes
    // pasan a Charcutería una sola vez (igual que supabase/45_categoria_charcuteria.sql).
    var charcOk = false;
    try { charcOk = localStorage.getItem('gf_shop_charcuteria') === '1'; } catch (e) { charcOk = true; }
    if (!charcOk && compra.length) {
      compra.forEach(function (x) {
        if (x.category === 'Carnes' && categoryFor(x.name) === 'Charcutería') {
          x.category = 'Charcutería';
          sb.from('shopping_items').update({ category: 'Charcutería' }).eq('id', x.id).then(function () {});
        }
      });
      try { localStorage.setItem('gf_shop_charcuteria', '1'); } catch (e) { /* ignorar */ }
    }
    html = html.slice(0, shopListAt) + '<div id="shop-list">' + shopCompraListHtml(compra) + '</div>' +
      (compra.length ? '<label class="bal-switch shop-trash-sw"><span>Ver eliminar producto 🗑</span>' +
        '<input type="checkbox" data-shop-trash' + (S.shopShowTrash ? ' checked' : '') + '></label>' : '') +
      html.slice(shopListAt);

    // En modo niños solo se ve la lista de la compra (sin extras, que llevan importes), sin desplegable.
    if (isKids()) { $('listas-content').innerHTML = html + todoBlockHtml(); return; }
    // Finalizar compra: el total del ticket va a Gastos Fijos > Supermercado, como una línea más.
    html += '<button type="button" class="btn primary block shop-finish" data-action="shop-finish">' +
      (S.shopFinishOpen ? 'Cerrar' : '🛒 Finalizar compra') + '</button>';
    if (S.shopFinishOpen) {
      html += '<form id="shop-finish-form" class="card form compact">' +
        '<label>Supermercado<input name="fstore" maxlength="80" required list="shop-stores" placeholder="Ej: Mercadona" autocomplete="off"></label>' +
        '<datalist id="shop-stores">' + ['Mercadona', 'Lidl', 'Aldi', 'Carrefour', 'Dia', 'Ahorramás', 'Alcampo', 'Eroski', 'Consum', 'Hipercor']
          .map(function (n) { return '<option value="' + n + '">'; }).join('') + '</datalist>' +
        '<label>Total gastado (€)<input name="famount" inputmode="decimal" required placeholder="0,00"></label>' +
        '<label>Fecha<input name="fdate" type="date" required value="' + todayIso() + '"></label>' +
        '<label>Quién pagó<select name="fpaidby">' + payerOptions(null) + '</select></label>' +
        '<label>Cómo pagaste<select name="fmethod">' + methodOptions(null) + '</select></label>' +
        '<button type="submit" class="btn primary block">Guardar en Gastos Fijos</button>' +
        '</form>';
    }
    var compraHtml = html;

    // Extras: mismas líneas que el supermercado (botón comprar, lápiz y papelera).
    var trash = SHOP_TRASH, pencil = SHOP_PENCIL;
    html = '<div class="card form">' +
      '<label>Qué hace falta<input id="shop-extra-name" maxlength="80" placeholder="Ej: abrigo, zapatillas"></label>' +
      '<label>Para quién<select id="shop-extra-for">' + forOptions('casa') + '</select></label>' +
      '<button type="button" class="btn primary block" data-action="add-shop" data-kind="extra">Añadir extra</button></div>';
    if (!extras.length) html += '<p class="empty">No hay extras pendientes.</p>';
    extras.forEach(function (x) {
      if (S.shopEditId === x.id) {
        html += '<form id="shop-edit-form" class="card form compact" data-id="' + esc(x.id) + '">' +
          '<label>Nombre<input name="sname" maxlength="80" required value="' + esc(x.name) + '"></label>' +
          '<label>Para quién<select name="sfor">' + forOptions(x.for_who || 'casa') + '</select></label>' +
          '<div class="item-actions"><button type="submit" class="btn primary">Guardar</button>' +
          '<button type="button" class="btn" data-action="cancel-shop-edit">Cancelar</button></div></form>';
        return;
      }
      var who = forName(x);
      html += shopRowHtml(x, x.done ? 'undo-extra' : 'buy-extra',
        '<span class="gx-tag">Para ' + esc(who) + '</span>' + (x.done ? '<span class="gx-date">comprado el ' + fmtDate(x.done_on) + '</span>' : ''),
        pencil, trash, S.shopBuyId === x.id);
      if (!x.done && S.shopBuyId === x.id) {
        html += '<form id="extra-buy-form" class="card form compact">' +
          '<input type="hidden" name="xid" value="' + esc(x.id) + '">' +
          '<label>Importe (€)<input name="xamount" inputmode="decimal" required placeholder="0,00"></label>' +
          '<label>Fecha<input name="xdate" type="date" required value="' + todayIso() + '"></label>' +
          '<label>Quién pagó<select name="xpaidby">' + payerOptions(null) + '</select></label>' +
          '<label>Cómo<select name="xmethod">' + methodOptions(null) + '</select></label>' +
          '<div id="xsplit-wrap" style="display:none"><label>¿Qué reparto tiene?<select name="xsplit">' +
          splitOptionsHtml(true, '50|') + '</select></label></div>' +
          '<button type="submit" class="btn primary block">Guardar como gasto extra</button>' +
          '</form>';
      }
    });
    var extrasHtml = html;

    // Al entrar solo se ven los dos botones; cada uno despliega su lista.
    var fold = function (key, title, right, body) {
      var open = !!S.shopOpen[key];
      return '<div class="shop-fold' + (open ? ' is-open' : '') + '">' +
        '<button type="button" class="shop-fold-head" data-action="shop-fold" data-kind="' + key + '" aria-expanded="' + open + '">' +
        '<span>' + title + '</span><span class="shop-fold-r">' + right +
        ' <span class="shop-fold-arrow">' + (open ? '▾' : '▸') + '</span></span></button>' +
        (open ? '<div class="shop-fold-body">' + body + '</div>' : '') + '</div>';
    };
    html = fold('compra', 'SUPERMERCADO', compraPend ? compraPend + ' por comprar' : 'Nada por comprar', compraHtml) +
      fold('extra', 'EXTRAS', extrasPend ? extrasPend + (extrasPend === 1 ? ' pendiente' : ' pendientes') : 'Nada pendiente', extrasHtml) +
      todoBlockHtml();
    $('listas-content').innerHTML = html;
  }

  // Guarda el total de la compra como una línea del gasto Supermercado de Casa (Gastos Fijos), igual que un ticket.
  function saveShopFinish(form) {
    var store = form.elements.fstore.value.trim();
    if (!store) { toast('Escribe el supermercado', true); return; }
    var cents = GF.parseEuros(form.elements.famount.value);
    if (cents === null || cents <= 0) { toast('Importe no válido', true); return; }
    var date = form.elements.fdate.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha no válida', true); return; }
    var item = null;
    S.houseItems.forEach(function (x) { if (x.tickets) item = x; });
    if (!item) { toast('No encuentro el gasto Supermercado en Gastos Fijos', true); return; }
    setBusy(form, true);
    sb.from('account_movements').insert({
      household_id: S.householdId,
      kind: 'salida',
      amount_cents: cents,
      movement_date: date,
      member_id: form.elements.fpaidby.value || null,
      description: store,
      category: 'Alimentación',
      split_pct: item.split_pct,
      split_member: item.split_member,
      payment_method: form.elements.fmethod.value || null,
      house_item_id: item.id,
      created_by: meId()
    }).then(function (r) {
      if (r.error) throw r.error;
      S.shopFinishOpen = false;
      toast('Compra añadida a Gastos Fijos > ' + item.name);
      return refreshListas();
    }).catch(function (e) { failForm(form, e); });
  }

  // Casilla de color delante de cada producto (supermercado y extras): marcar = comprado.
  // Versión 135: mismo formato y colores que las filas de Gastos Fijos y Gastos Extra (gx-row).
  function shopCheck(x, action) {
    return '<button type="button" class="gx-check' + (x.done ? ' on' : '') + '" data-action="' + action + '" data-id="' + esc(x.id) + '" role="checkbox" aria-checked="' + (x.done ? 'true' : 'false') + '" ' +
      'aria-label="' + (x.done ? 'Volver a pendiente' : 'Marcar como comprado') + '" title="' + (x.done ? 'Volver a pendiente' : 'Comprado') + '">' + ICON_CHECK + '</button>';
  }

  // Versión 157: cantidad de cada producto del supermercado (x1 a x10). x1 no se muestra.
  var SHOP_QTY_MAX = 10;
  function shopQty(x) {
    var n = parseInt(x && x.qty, 10);
    return n >= 1 ? Math.min(n, SHOP_QTY_MAX) : 1;
  }

  // Botones "- x2 +" al lado del nombre (solo en productos pendientes del supermercado).
  function shopQtyHtml(x) {
    if (x.kind !== 'compra') return '';
    var n = shopQty(x);
    var badge = n > 1 ? '<span class="shop-qty-n">x' + n + '</span>' : '';
    if (x.done) return badge ? '<div class="shop-qty">' + badge + '</div>' : '';
    // El botón − solo aparece desde x2 (versión 158).
    return '<div class="shop-qty">' +
      (n > 1 ? '<button type="button" class="shop-qty-btn" data-action="shop-qty" data-id="' + esc(x.id) + '" data-delta="-1" aria-label="Menos">−</button>' : '') +
      badge +
      '<button type="button" class="shop-qty-btn" data-action="shop-qty" data-id="' + esc(x.id) + '" data-delta="1" aria-label="Más"' + (n >= SHOP_QTY_MAX ? ' disabled' : '') + '>+</button>' +
      '</div>';
  }

  // Repinta solo la lista del supermercado (no se pierde lo escrito en el buscador ni en Finalizar compra).
  function repaintShopList() {
    var sl = $('shop-list');
    if (!sl) { renderListas(); return; }
    sl.innerHTML = shopCompraListHtml(S.shoppingItems.filter(function (x) { return x.kind === 'compra'; }));
  }

  // Cambia la cantidad al momento en pantalla y la guarda en Supabase.
  function changeShopQty(id, delta) {
    var item = null;
    S.shoppingItems.forEach(function (x) { if (x.id === id) item = x; });
    if (!item) return;
    var before = item.qty;
    var n = Math.max(1, Math.min(SHOP_QTY_MAX, shopQty(item) + delta));
    if (n === shopQty(item)) return;
    item.qty = n;
    repaintShopList();
    sb.from('shopping_items').update({ qty: n }).eq('id', id).then(function (r) {
      if (r.error) throw r.error;
    }).catch(function (e) {
      item.qty = before;
      repaintShopList();
      var msg = errMsg(e);
      if (/qty/i.test(msg)) msg = 'Falta ejecutar en Supabase el SQL 48_cantidad_compra.sql';
      toast(msg, true);
    });
  }

  function shopRowHtml(x, action, meta, pencil, trash, active) {
    return '<div class="gx-row shop-gx' + (x.done ? ' done' : '') + '"><div class="gx-top">' +
      shopCheck(x, action) +
      '<div class="gx-main" data-shop-row="' + esc(x.id) + '"><div class="gx-title">' + esc(x.name) + '</div>' +
      (meta ? '<div class="gx-meta">' + meta + '</div>' : '') + '</div>' +
      shopQtyHtml(x) +
      '<button type="button" class="gx-pen' + (active || S.shopEditId === x.id ? ' on' : '') + '" data-action="edit-shop" data-id="' + esc(x.id) + '" aria-label="Editar" title="Editar">' + pencil + '</button>' +
      (trash ? '<button type="button" class="gx-pen" data-action="delete-shop" data-id="' + esc(x.id) + '" aria-label="Borrar" title="Borrar">' + trash + '</button>' : '') +
      '</div></div>';
  }

  function addShopItem(kind) {
    var nameEl = kind === 'compra' ? $('shop-compra-name') : $('shop-extra-name');
    var name = nameEl.value.trim();
    if (!name) { toast('Escribe qué hace falta', true); return; }
    if (kind === 'compra') {
      // Si ya está en la lista (mismo nombre), no se duplica: si estaba comprado, vuelve a pendientes.
      var same = null;
      S.shoppingItems.forEach(function (x) { if (x.kind === 'compra' && normText(x.name) === normText(name)) same = x; });
      if (same) {
        S.shopQuery = '';
        if (!same.done) { toast(same.name + ' ya está en la lista'); renderListas(); return; }
        toast(same.name + ' vuelve a la lista');
        toggleShop(same.id);
        return;
      }
    }
    var payload = { household_id: S.householdId, kind: kind, name: name, created_by: meId() };
    if (kind === 'compra') payload.category = categoryFor(name);
    if (kind === 'extra') payload.for_who = $('shop-extra-for').value || 'casa';
    sb.from('shopping_items').insert(payload).then(function (r) {
      if (r.error) throw r.error;
      nameEl.value = '';
      if (kind === 'compra') S.shopQuery = '';
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('listas');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function saveShopEdit(form) {
    var id = form.getAttribute('data-id');
    var name = form.elements.sname.value.trim();
    if (!name) { toast('Pon un nombre', true); return; }
    var upd = form.elements.sfor
      ? { name: name, for_who: form.elements.sfor.value || 'casa' }
      : { name: name, category: form.elements.scat.value || categoryFor(name) };
    sb.from('shopping_items').update(upd).eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      S.shopEditId = null;
      return refreshListas();
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  function refreshListas() {
    return loadAll().then(function () {
      renderAll();
      setTab('listas');
    });
  }

  function toggleShop(id) {
    var item = null;
    S.shoppingItems.forEach(function (x) { if (x.id === id) item = x; });
    if (!item) return;
    var upd = { done: !item.done, done_on: item.done ? null : todayIso() };
    // Al volver a la lista, la cantidad empieza otra vez en x1.
    if (item.done && item.qty != null && item.qty !== 1) upd.qty = 1;
    // Cambio en pantalla al momento y solo se repinta la lista: así no se desplaza la página.
    var before = { done: item.done, done_on: item.done_on, qty: item.qty };
    item.done = upd.done; item.done_on = upd.done_on;
    if (upd.qty != null) item.qty = upd.qty;
    repaintShopList();
    sb.from('shopping_items').update(upd)
      .eq('id', id).then(function (r) {
        if (r.error) throw r.error;
      }).catch(function (e) {
        item.done = before.done; item.done_on = before.done_on; item.qty = before.qty;
        repaintShopList();
        toast(errMsg(e), true);
      });
  }

  function deleteShop(id) {
    if (!window.confirm('¿Borrar este elemento de la lista?')) return;
    sb.from('shopping_items').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      return refreshListas();
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // Un extra comprado queda como gasto extraordinario en la cuenta común.
  function saveExtraBuy(form) {
    var cents = GF.parseEuros(form.elements.xamount.value);
    if (cents === null || cents <= 0) { toast('Importe no válido', true); return; }
    var item = null;
    S.shoppingItems.forEach(function (x) { if (x.id === form.elements.xid.value) item = x; });
    if (!item) return;
    // Si lo paga la cuenta común, el reparto es 50/50 de forma automática.
    var parts = (form.elements.xpaidby.value ? form.elements.xsplit.value : '50|').split('|');
    var tbdX = parts[0] === 'tbd';
    if (tbdX) parts = ['50', ''];
    setBusy(form, true);
    sb.from('account_movements').insert(Object.assign(tbdX ? { split_tbd: true } : {}, {
      household_id: S.householdId,
      kind: 'salida',
      amount_cents: cents,
      movement_date: form.elements.xdate.value,
      member_id: form.elements.xpaidby.value || null,
      description: 'Extra: ' + item.name + (item.for_who && item.for_who !== 'casa' ? ' (' + forName(item) + ')' : ''),
      category: 'Ropa',
      payment_method: form.elements.xmethod.value || null,
      split_pct: parseInt(parts[0], 10),
      split_member: parts[1] || null,
      created_by: meId()
    })).select('id').single().then(function (r) {
      if (r.error) throw r.error;
      return sb.from('shopping_items').update({
        done: true, done_on: form.elements.xdate.value, movement_id: r.data.id
      }).eq('id', item.id);
    }).then(function (r) {
      if (r.error) throw r.error;
      S.shopBuyId = null;
      toast('Extra comprado y registrado como gasto');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('listas');
    }).catch(function (e) { failForm(form, e); });
  }

  // Deshacer un extra quita también el gasto que se registró.
  function undoExtra(id) {
    var item = null;
    S.shoppingItems.forEach(function (x) { if (x.id === id) item = x; });
    if (!item) return;
    if (item.movement_id && !window.confirm('¿Volver a ponerlo pendiente? Se borrará el gasto que se registró al comprarlo.')) return;
    var chain = item.movement_id
      ? sb.from('account_movements').delete().eq('id', item.movement_id)
      : Promise.resolve({ error: null });
    chain.then(function (r) {
      if (r.error) throw r.error;
      return sb.from('shopping_items').update({ done: false, done_on: null, movement_id: null }).eq('id', id);
    }).then(function (r) {
      if (r.error) throw r.error;
      return refreshListas();
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // ---------- formulario de gasto ----------
  function openExpenseForm(id) {
    var e = null;
    if (id) {
      for (var i = 0; i < S.expenses.length; i++) {
        if (S.expenses[i].id === id) e = S.expenses[i];
      }
    }
    S.editingId = e ? e.id : null;
    var p = partnerRow();

    $('ef-title').textContent = e ? 'Editar gasto' : 'Nuevo gasto';
    $('ef-delete').classList.toggle('hidden', !e);

    $('ef-payer').innerHTML = '<option value="' + esc(meId()) + '">Yo</option>' +
      (p ? '<option value="' + esc(p.user_id) + '">' + esc(p.display_name) + '</option>' : '');
    var efSplits = splitChoices(true);
    if (e && e.split_pct !== 50 && !e.split_tbd) {
      var efMine = e.split_member === meId() ? e.split_pct : 100 - e.split_pct;
      if (!efSplits.some(function (o) { return o[2] === efMine; })) efSplits.push(['', efMine + ' % yo / ' + (100 - efMine) + ' %', efMine]);
    }
    $('ef-split').innerHTML = efSplits.map(function (o) {
      return '<option value="' + o[2] + '">' + esc(o[1]) + '</option>';
    }).join('');
    var ch = '<option value="">General</option>';
    S.children.forEach(function (c) {
      ch += '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>';
    });
    $('ef-child').innerHTML = ch;
    var cats = '';
    GF.CATEGORIES.forEach(function (c) {
      cats += '<option value="' + esc(c) + '">' + esc(c) + '</option>';
    });
    $('ef-category').innerHTML = cats;

    $('ef-desc').value = e ? e.description : '';
    $('ef-amount').value = e ? GF.centsToInput(e.amount_cents) : '';
    $('ef-date').value = e ? e.expense_date : todayIso();
    $('ef-payer').value = e ? e.paid_by : meId();
    var split = '50';
    if (e && e.split_tbd) split = 'tbd';
    else if (e && e.split_pct !== 50) {
      split = String(e.split_member === meId() ? e.split_pct : 100 - e.split_pct);
    }
    $('ef-split').value = split;
    $('ef-child').value = e && e.child_id ? e.child_id : '';
    $('ef-category').value = e ? e.category : 'Otros';
    setTab('form');
  }

  function saveExpense(form) {
    var desc = $('ef-desc').value.trim();
    if (!desc) { toast('Escribe una descripción', true); return; }
    var cents = GF.parseEuros($('ef-amount').value);
    if (cents === null || cents <= 0) { toast('Importe no válido (ej: 12,50)', true); return; }
    var date = $('ef-date').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha no válida', true); return; }

    var payload = {
      household_id: S.householdId,
      description: desc,
      amount_cents: cents,
      expense_date: date,
      paid_by: $('ef-payer').value,
      split_pct: $('ef-split').value === 'tbd' ? 50 : parseInt($('ef-split').value, 10),
      split_member: meId(),
      child_id: $('ef-child').value || null,
      category: $('ef-category').value
    };
    if (!S.editingId) payload.created_by = meId();
    var tbd = $('ef-split').value === 'tbd';
    if (tbd || S.expenses.some(function (x) { return 'split_tbd' in x; })) payload.split_tbd = tbd;

    setBusy(form, true);
    var req = S.editingId
      ? sb.from('expenses').update(payload).eq('id', S.editingId)
      : sb.from('expenses').insert(payload);
    req.then(function (r) {
      if (r.error) throw r.error;
      S.editingId = null;
      toast('Gasto guardado');
      return loadAll();
    }).then(function () {
      setBusy(form, false);
      renderAll();
      setTab('gastos');
    }).catch(function (e) { failForm(form, e); });
  }

  function deleteExpense() {
    if (!S.editingId) return;
    if (!window.confirm('¿Borrar este gasto?')) return;
    sb.from('expenses').delete().eq('id', S.editingId).then(function (r) {
      if (r.error) throw r.error;
      S.editingId = null;
      toast('Gasto borrado');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('gastos');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // ---------- liquidaciones ----------
  function saveSettlement(form) {
    var cents = GF.parseEuros(form.elements.amount.value);
    if (cents === null || cents <= 0) { toast('Importe no válido', true); return; }
    var date = form.elements.date.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Fecha no válida', true); return; }
    var note = form.elements.note.value.trim();
    setBusy(form, true);
    sb.from('settlements').insert({
      household_id: S.householdId,
      from_member: form.elements.from.value,
      to_member: form.elements.to.value,
      amount_cents: cents,
      paid_on: date,
      note: note || null,
      created_by: meId()
    }).then(function (r) {
      if (r.error) throw r.error;
      S.showSettlement = false;
      toast('Liquidación registrada');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('saldo');
    }).catch(function (e) { failForm(form, e); });
  }

  function deleteSettlement(id) {
    if (!window.confirm('¿Borrar esta liquidación?')) return;
    sb.from('settlements').delete().eq('id', id).then(function (r) {
      if (r.error) throw r.error;
      toast('Liquidación borrada');
      return loadAll();
    }).then(function () {
      renderAll();
      setTab('saldo');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // ---------- ajustes ----------
  function saveProfile(form) {
    var name = $('profile-name').value.trim();
    if (!name) { toast('Escribe tu nombre', true); return; }
    setBusy(form, true);
    var contrib = GF.parseEuros($('profile-contrib').value);
    if (contrib === null) { toast('Aportación mensual no válida', true); return; }
    sb.from('household_members').update({ display_name: name, monthly_contribution_cents: contrib })
      .eq('user_id', meId()).then(function (r) {
      if (r.error) throw r.error;
      toast('Nombre guardado');
      return loadAll();
    }).then(function () {
      setBusy(form, false);
      renderAll();
      setTab('ajustes');
    }).catch(function (e) { failForm(form, e); });
  }

  function saveHousehold(form) {
    var name = $('household-name').value.trim();
    if (!name) { toast('Escribe un nombre para el hogar', true); return; }
    setBusy(form, true);
    var upd = { name: name };
    var cd = parseInt(($('household-cycle') || {}).value, 10);
    if (cd >= 1 && cd <= 31 && cd !== cycleDay()) upd.cycle_day = cd;
    var splitsTxt = $('household-splits') ? $('household-splits').value : '';
    if (splitsTxt && splitsTxt !== splitRatiosText()) {
      var ratios = parseSplitRatios(splitsTxt);
      if (!ratios) { toast('Revisa los repartos (ej: 50/50, 70/30, 60/40, 100/0)', true); return; }
      if (!('split_options' in S.household)) { toast('Falta ejecutar el SQL 24 en Supabase', true); return; }
      upd.split_options = ratios;
    }
    sb.from('households').update(upd).eq('id', S.householdId).then(function (r) {
      if (r.error) throw r.error;
      toast('Nombre del hogar guardado');
      return loadAll();
    }).then(function () {
      setBusy(form, false);
      renderAll();
      setTab('ajustes');
    }).catch(function (e) { failForm(form, e); });
  }

  // Ajustes > Familia: tu nombre, hijos, nombre del hogar y repartos en un solo guardado.
  function saveFamily(form) {
    var me = $('profile-name').value.trim();
    if (!me) { toast('Escribe tu nombre', true); return; }
    var contrib = GF.parseEuros($('profile-contrib').value);
    if (contrib === null) { toast('Aportación mensual no válida', true); return; }
    var hname = $('household-name').value.trim();
    if (!hname) { toast('Escribe un nombre para el hogar', true); return; }
    var upd = { name: hname };
    var splitsTxt = $('household-splits').value;
    if (splitsTxt && splitsTxt !== splitRatiosText()) {
      var ratios = parseSplitRatios(splitsTxt);
      if (!ratios) { toast('Revisa los repartos (ej: 50/50, 70/30, 60/40, 100/0)', true); return; }
      if (!('split_options' in S.household)) { toast('Falta ejecutar el SQL 24 en Supabase', true); return; }
      upd.split_options = ratios;
    }
    var jobs = [
      sb.from('household_members').update({ display_name: me, monthly_contribution_cents: contrib }).eq('user_id', meId()),
      sb.from('households').update(upd).eq('id', S.householdId)
    ];
    // Nombre de la pareja: función set_partner_name (SQL 35), solo si ha cambiado.
    var pr = partnerRow();
    var pname = $('partner-name').value.trim();
    if (pr && pname && pname !== pr.display_name && pname !== pr.real_name) {
      jobs.push(sb.rpc('set_partner_name', { p_name: pname }).then(function (r) {
        if (r.error && /set_partner_name/.test(errMsg(r.error))) r.error = { message: 'Para cambiar el nombre de tu pareja falta ejecutar el SQL 35 en Supabase' };
        return r;
      }));
    }
    S.children.forEach(function (c, i) {
      var el = $('child-name-' + (i + 1));
      var name = (el && el.value.trim()) || ('Hijo ' + (i + 1));
      if (name !== c.name) jobs.push(sb.from('children').update({ name: name }).eq('id', c.id));
    });
    setBusy(form, true);
    Promise.all(jobs).then(function (res) {
      for (var i = 0; i < res.length; i++) if (res[i].error) throw res[i].error;
      toast('Familia guardada');
      return loadAll();
    }).then(function () {
      setBusy(form, false);
      renderAll();
      setTab('ajustes');
    }).catch(function (e) { failForm(form, e); });
  }

  function saveChildren(form) {
    var jobs = [];
    S.children.forEach(function (c, i) {
      var name = $('child-name-' + (i + 1)).value.trim() || ('Hijo ' + (i + 1));
      jobs.push(sb.from('children').update({ name: name }).eq('id', c.id));
    });
    setBusy(form, true);
    Promise.all(jobs).then(function (res) {
      for (var i = 0; i < res.length; i++) {
        if (res[i].error) throw res[i].error;
      }
      toast('Nombres de hijos guardados');
      return loadAll();
    }).then(function () {
      setBusy(form, false);
      renderAll();
      setTab('ajustes');
    }).catch(function (e) { failForm(form, e); });
  }

  function addChild() {
    var pos = S.children.reduce(function (m, c) { return Math.max(m, c.position || 0); }, 0) + 1;
    sb.from('children').insert({ household_id: S.householdId, position: pos, name: 'Hijo ' + (S.children.length + 1) }).then(function (r) {
      if (r.error) throw r.error;
      toast('Hijo añadido: cámbiale el nombre y pulsa Guardar familia');
      return loadAll();
    }).then(function () { renderAll(); setTab('ajustes'); })
      .catch(function (e) { toast(/position/.test(errMsg(e)) ? 'Falta ejecutar el SQL 26 en Supabase' : errMsg(e), true); });
  }

  function removeChild() {
    var last = S.children[S.children.length - 1];
    if (!last) return;
    if (!window.confirm('¿Quitar a ' + last.name + '? Sus gastos quedan como "General" y se borran sus líneas de la agenda.')) return;
    sb.from('children').delete().eq('id', last.id).then(function (r) {
      if (r.error) throw r.error;
      toast('Hijo quitado');
      return loadAll();
    }).then(function () { renderAll(); setTab('ajustes'); })
      .catch(function (e) { toast(errMsg(e), true); });
  }

  // ---------- autenticación y hogar ----------
  function setAuthMode(mode) {
    S.authMode = mode;
    $('login-form').classList.toggle('hidden', mode !== 'login');
    $('signup-form').classList.toggle('hidden', mode !== 'signup');
    $('toggle-auth').textContent = mode === 'login' ? '¿No tienes cuenta? Regístrate' : 'Ya tengo cuenta, entrar';
  }

  function submitLogin(form) {
    setBusy(form, true);
    sb.auth.signInWithPassword({
      email: $('li-email').value.trim(),
      password: $('li-password').value
    }).then(function (r) {
      if (r.error) throw r.error;
      setBusy(form, false);
      S.session = r.data.session;
      return route();
    }).catch(function (e) { failForm(form, e); });
  }

  function submitSignup(form) {
    var name = $('su-name').value.trim();
    setBusy(form, true);
    sb.auth.signUp({
      email: $('su-email').value.trim(),
      password: $('su-password').value,
      options: { data: { display_name: name || 'Yo' } }
    }).then(function (r) {
      if (r.error) throw r.error;
      setBusy(form, false);
      if (r.data.session) {
        S.session = r.data.session;
        return route();
      }
      toast('Revisa tu correo para confirmar la cuenta y luego entra con tu email y contraseña.');
      setAuthMode('login');
    }).catch(function (e) { failForm(form, e); });
  }

  function createHousehold(form) {
    setBusy(form, true);
    sb.rpc('create_household', {
      p_name: $('create-name').value.trim(),
      p_display_name: displayNameFromSession()
    }).then(function (r) {
      if (r.error) throw r.error;
      setBusy(form, false);
      toast('Hogar creado');
      return route();
    }).catch(function (e) { failForm(form, e); });
  }

  // ---------- cambio de contraseña temporal (user_metadata.must_change_password) ----------
  function openPasswordChange() {
    $('welcome-content').innerHTML = '<form id="pwd-form" class="form"><h2>Elige tu contraseña</h2>' +
      '<p class="muted">Has entrado con una contraseña temporal. Puedes poner una tuya ahora o seguir con la temporal.</p>' +
      '<label>Nueva contraseña<input name="pw1" type="password" autocomplete="new-password" minlength="6"></label>' +
      '<label>Repítela<input name="pw2" type="password" autocomplete="new-password" minlength="6"></label>' +
      '<button type="submit" class="btn primary block">Guardar contraseña nueva</button>' +
      '<button type="button" class="btn block" data-action="pwd-keep">Mantener la temporal</button></form>';
    $('welcome').classList.remove('hidden');
  }

  function savePassword(form) {
    var a = form.elements.pw1.value, b = form.elements.pw2.value;
    if (a.length < 6) { toast('La contraseña debe tener al menos 6 caracteres', true); return; }
    if (a !== b) { toast('Las dos contraseñas no coinciden', true); return; }
    setBusy(form, true);
    sb.auth.updateUser({ password: a, data: { must_change_password: false } }).then(function (r) {
      if (r.error) throw r.error;
      if (r.data && r.data.user) S.user = r.data.user;
      $('welcome').classList.add('hidden');
      toast('Contraseña cambiada');
    }).catch(function (e) { failForm(form, e); });
  }

  function keepPassword() {
    sb.auth.updateUser({ data: { must_change_password: false } }).then(function (r) {
      if (r.error) throw r.error;
      if (r.data && r.data.user) S.user = r.data.user;
      $('welcome').classList.add('hidden');
      toast('Sigues con la contraseña temporal');
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // ---------- invitación por enlace (SQL 34) ----------
  function inviteUrl(token) {
    return location.origin + location.pathname.replace(/index\.html$/, '') + '?invite=' + token;
  }

  function createInvite(form) {
    var email = $('invite-email').value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Escribe un correo válido', true); return; }
    setBusy(form, true);
    sb.from('household_invites').insert({ household_id: S.householdId, email: email, created_by: meId() })
      .select('token').single().then(function (r) {
        if (r.error) throw r.error;
        setBusy(form, false);
        S.inviteLink = inviteUrl(r.data.token);
        $('invite-link').textContent = S.inviteLink;
        $('invite-link-box').classList.remove('hidden');
        toast('Enlace creado: envíaselo');
      }).catch(function (e) {
        setBusy(form, false);
        toast(/household_invites/.test(errMsg(e)) ? 'Falta ejecutar el SQL 34 en Supabase' : errMsg(e), true);
      });
  }

  function copyText(t, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { toast(msg); }, function () { toast('No se pudo copiar', true); });
    } else toast('No se pudo copiar', true);
  }

  // Al abrir la app con ?invite=..., se guarda el enlace hasta que la persona tenga sesión.
  function captureInvite() {
    var m = /[?&]invite=([0-9a-f-]{36})/i.exec(location.search);
    if (m) {
      try { localStorage.setItem('gf_invite', m[1]); } catch (e) { /* ignorar */ }
      history.replaceState(null, '', location.pathname);
    }
    var has = false;
    try { has = !!localStorage.getItem('gf_invite'); } catch (e) { has = false; }
    var b = document.getElementById('invite-banner');
    if (b) b.classList.toggle('hidden', !has);
  }

  function tryJoinWithInvite() {
    var tok = null;
    try { tok = localStorage.getItem('gf_invite'); } catch (e) { tok = null; }
    if (!tok) return Promise.resolve(false);
    return sb.rpc('join_with_invite', { p_token: tok, p_display_name: displayNameFromSession() }).then(function (r) {
      try { localStorage.removeItem('gf_invite'); } catch (e) { /* ignorar */ }
      if (r.error) { toast(errMsg(r.error), true); return false; }
      toast('Te has unido al hogar');
      return true;
    });
  }

  function joinHousehold(form) {
    var code = $('join-code').value.trim().toUpperCase();
    if (!code) { toast('Escribe el código de invitación', true); return; }
    setBusy(form, true);
    sb.rpc('join_household', {
      p_code: code,
      p_display_name: displayNameFromSession()
    }).then(function (r) {
      if (r.error) throw r.error;
      setBusy(form, false);
      toast('Te has unido al hogar');
      return route();
    }).catch(function (e) { failForm(form, e); });
  }

  // ---------- pantalla de bienvenida: resumen de un vistazo ----------
  function tile(label, value, cls) {
    return '<div class="tile ' + (cls || '') + '"><div class="tile-value">' + value +
      '</div><div class="tile-label">' + esc(label) + '</div></div>';
  }

  function renderWelcome() {
    if (isKids()) { $('welcome').classList.add('hidden'); return; }
    var month = budgetMonth();
    var entries = houseEntries(month);
    var paidN = 0, pendN = 0, paidC = 0, pendC = 0;
    entries.forEach(function (en) {
      var pay = housePaymentOf(en.item.id, month);
      var ticketsSum = en.item.tickets ? ticketsOf(en.item.id, month).reduce(function (t, x) { return t + x.amount_cents; }, 0) : 0;
      if (pay || (en.item.tickets && ticketsSum >= en.amount)) { paidN++; paidC += en.item.tickets ? ticketsSum : en.amount; }
      else { pendN++; pendC += en.item.tickets ? Math.max(0, en.amount - ticketsSum) : en.amount; }
    });
    var comprar = S.shoppingItems.filter(function (x) { return x.kind === 'compra' && !x.done; }).length;
    var comprados = S.shoppingItems.filter(function (x) { return x.kind === 'compra' && x.done; }).length;
    var extrasPend = S.shoppingItems.filter(function (x) { return x.kind === 'extra' && !x.done; }).length;
    // Deuda pendiente real: lo que queda por pagar de cada partida, repartido entre los dos.
    var a = meId();
    var pr = partnerRow();
    var b = pr ? pr.user_id : null;
    var debtRem = 0, myDebt = 0, partnerDebt = 0;
    S.debts.forEach(function (d) {
      var st = GF.debtStatus(d, [], a, b);
      var rem = debtSums(d).rem;
      debtRem += rem;
      var mine = d.total_cents ? Math.round(rem * st.shareA / d.total_cents) : 0;
      myDebt += mine;
      partnerDebt += rem - mine;
    });
    var ledgerOpen = S.debtLedger.filter(function (x) { return !x.settled_on; });
    var ledgerMe = 0, ledgerPartner = 0;
    ledgerOpen.forEach(function (x) {
      if (x.debtor_id === a) ledgerMe += x.amount_cents; else ledgerPartner += x.amount_cents;
    });
    var totalMes = paidC + pendC;
    var pct = totalMes ? Math.round(paidC * 100 / totalMes) : 0;
    var nombre = memberName(a);

    var tpl = document.getElementById('logo-fx-tpl');
    var html = '<div class="wel-logo">' + (tpl ? tpl.innerHTML : '') + '</div>' +
      '<div class="wel-head"><div class="wel-sub">Hola ' + esc(nombre) + '</div>' +
      '<h2>Resumen de ' + esc(monthLabel(month)) + '</h2></div>' +
      // Casa: primero y más grande. Cada tarjeta lleva a su pestaña.
      '<button type="button" class="wel-card wel-main wel-go" data-action="welcome-go" data-tab="casa">' +
      '<div class="wel-label">Casa · total del mes</div>' +
      '<div class="wel-huge">' + GF.formatCents(totalMes) + '</div>' +
      '<div class="wel-bar"><div style="width:' + pct + '%"></div></div>' +
      '<div class="wel-row"><div><span>Pagado</span><b class="ok-txt">' + GF.formatCents(paidC) + '</b> · ' + paidN +
      '</div><div><span>Pendiente</span><b class="warn-txt">' + GF.formatCents(pendC) + '</b> · ' + pendN + '</div></div>' +
      '<div class="wel-more">Ir a Casa ›</div></button>' +
      '<button type="button" class="wel-card wel-hero wel-go" data-action="welcome-go" data-tab="deudas">' +
      '<div class="wel-label">Deuda pendiente total</div>' +
      '<div class="wel-big">' + GF.formatCents(debtRem) + '</div>' +
      '<div class="wel-row"><div><span>Tú debes</span><b>' + GF.formatCents(myDebt) + '</b></div>' +
      '<div><span>' + esc(partnerName()) + ' debe</span><b>' + GF.formatCents(partnerDebt) + '</b></div></div>' +
      (ledgerOpen.length ? '<div class="wel-foot">Diferencias sin saldar: tú debes ' + GF.formatCents(ledgerMe) +
        ' · te deben ' + GF.formatCents(ledgerPartner) + '</div>' : '') +
      '<div class="wel-more">Ir a Deudas ›</div></button>' +
      '<div class="wel-kpis">' +
      '<button type="button" class="wel-card wel-go" data-action="welcome-go" data-tab="listas" data-fold="compra"><div class="wel-label">Por comprar</div><div class="wel-big">' + comprar + '</div></button>' +
      '<button type="button" class="wel-card wel-go" data-action="welcome-go" data-tab="listas" data-fold="extra"><div class="wel-label">Extras</div><div class="wel-big">' + extrasPend + '</div></button>' +
      '<button type="button" class="wel-card wel-go" data-action="welcome-go" data-tab="listas" data-fold="todo"><div class="wel-label">Tareas</div><div class="wel-big">' + todoPending().length + '</div></button>' +
      '</div>' +
      '<button type="button" class="btn primary block big" data-action="close-welcome">Entrar</button>';
    $('welcome-content').innerHTML = html;
    $('welcome').classList.remove('hidden');
  }

  // Perdón de deuda: oculto de momento. Poner en true para reactivarlo (el código y las tablas siguen).
  var FEATURE_PERDON = false;
  // Número interno: siempre entero y sin punto, igual que en version.json (con él se detectan las actualizaciones).
  // En pantalla se muestra con punto: 210 -> 2.10.
  var APP_VERSION = '322';
  function verLabel(v) {
    v = String(v);
    return /^\d{3,}$/.test(v) ? v.slice(0, -2) + '.' + v.slice(-2) : v;
  }

  // ---------- modo de color: claro, oscuro o automático (sistema) ----------
  function themePref() {
    try { return localStorage.getItem('gf_theme') || 'auto'; } catch (e) { return 'auto'; }
  }

  function applyTheme() {
    var pref = themePref();
    var dark = pref === 'oscuro' || (pref === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#1a2335' : '#ffffff');
    var btns = document.querySelectorAll('[data-action="set-theme"]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('primary', btns[i].getAttribute('data-theme') === pref);
    }
  }

  function setTheme(v) {
    try { localStorage.setItem('gf_theme', v); } catch (e) { toast('No se pudo guardar el modo en este móvil', true); return; }
    applyTheme();
  }

  if (window.matchMedia) {
    var darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
    if (darkQuery.addEventListener) darkQuery.addEventListener('change', applyTheme);
  }
  applyTheme();
  checkUpdateResult();
  checkPendingUpdate();
  setInterval(checkPendingUpdate, 10 * 60 * 1000);
  // Botón Atrás de Android: el navegador puede devolver una copia vieja de la app guardada en memoria
  // (de antes de actualizar). Si vuelve así y en el servidor hay otra versión, se recarga la buena.
  window.addEventListener('pageshow', function (ev) {
    if (ev.persisted) reloadIfOutdated();
  });
  // Quita ?force=...&v=... de la dirección tras actualizar, para que no se quede una dirección vieja.
  if (/[?&](force|v)=/.test(location.search) && window.history && history.replaceState) {
    history.replaceState(null, '', location.pathname + location.hash);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') checkPendingUpdate();
  });

  // Pantalla de carga: logo animado (plantilla logo-fx-tpl de index.html); se desvanece a los 2 s.
  (function () {
    var sp = document.getElementById('splash');
    if (!sp) return;
    setTimeout(function () {
      sp.classList.add('splash-out');
      setTimeout(function () { sp.classList.add('hidden'); }, 460);
    }, 2000);
  })();

  // Borra la caché de la app y el service worker, y recarga la última versión publicada.
  // Compara con version.json para avisar si hay una versión nueva.
  // No toca la sesión de Supabase (localStorage) ni las cookies, ni los datos (están en Supabase).
  // Recargar datos: trae de Supabase los cambios de la otra persona (no toca la versión ni la caché).
  function reloadData() {
    var btn = document.querySelector('.reload-btn');
    if (btn) btn.classList.add('spinning');
    loadAll().then(function () {
      renderAll();
      toast('Datos actualizados');
    }).catch(function (e) {
      toast('No se pudieron recargar los datos: ' + errMsg(e), true);
    }).then(function () {
      if (btn) btn.classList.remove('spinning');
    });
  }

  // Actualizar: compara con version.json, borra SW y cachés, refresca los archivos de la app y recarga la versión publicada.
  function withTimeout(p, ms) {
    return Promise.race([p, new Promise(function (res) { setTimeout(function () { res(null); }, ms); })]);
  }

  function cleanCaches() {
    var jobs = [];
    if ('serviceWorker' in navigator) {
      jobs.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
        return Promise.all(regs.map(function (r) { return r.unregister(); }));
      }).catch(function () { return null; }));
    }
    if ('caches' in window) {
      jobs.push(caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches.delete(k); }));
      }).catch(function () { return null; }));
    }
    return Promise.all(jobs);
  }

  // Al abrir la app: si venimos de "Actualizar a la última versión", se compara la versión que se ejecuta de verdad.
  function checkUpdateResult() {
    var expect = null;
    try {
      expect = localStorage.getItem('gf_update_expect');
      localStorage.removeItem('gf_update_expect');
    } catch (e) { expect = null; }
    if (!expect) return;
    var msg = expect === APP_VERSION
      ? 'Actualizada a la versión ' + verLabel(APP_VERSION) + '.'
      : 'No se pudo actualizar: sigue instalada la versión ' + verLabel(APP_VERSION) + ' y la última es la ' + verLabel(expect) +
        '. Prueba a borrar datos del sitio en el navegador.';
    try { localStorage.setItem('gf_update_msg', msg); } catch (e) { /* ignorar */ }
  }

  // Aviso "hay actualización pendiente": compara la versión cargada con version.json del servidor (sin caché).
  // Se muestra solo si el servidor tiene una versión más nueva; al tocarlo (o al recargar) se aplica.
  function checkPendingUpdate() {
    if (!window.fetch) return;
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var el = document.getElementById('update-pending');
        if (!el || !j) return;
        var remote = String(j.version);
        var newer = remote !== APP_VERSION && !(Number(remote) < Number(APP_VERSION));
        el.classList.toggle('hidden', !newer);
      })
      .catch(function () { /* sin conexión: no se avisa */ });
  }

  // Si la versión cargada no es la del servidor, recarga la página (la red manda, ver sw.js).
  function reloadIfOutdated() {
    if (!window.fetch) return;
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && String(j.version) !== APP_VERSION) window.location.reload();
      })
      .catch(function () { /* sin conexión: se queda como está */ });
  }

  function refreshApp() {
    var btn = document.querySelector('.refresh-btn');
    if (btn) btn.classList.add('spinning');
    toast('Actualizando la app…');
    var remoteP = withTimeout(fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) { return String(j.version); })
      .catch(function () { return null; }), 5000);
    remoteP.then(function (remote) {
      if (!remote) {
        try { localStorage.setItem('gf_update_msg', 'No se pudo comprobar la última versión (sin conexión).'); } catch (e) { /* ignorar */ }
        window.location.reload();
        return;
      }
      // La comprobación real se hace al abrir la página nueva (checkUpdateResult), no antes.
      try { localStorage.setItem('gf_update_expect', remote); } catch (e) { /* ignorar */ }
      // 1) Quitar el service worker y todas las cachés antes de recargar.
      return withTimeout(cleanCaches(), 4000).then(function () {
        // 2) Pedir de nuevo los archivos de la app para actualizar la copia del navegador.
        var files = ['index.html', 'app.js', 'lib.js', 'config.js', 'styles.css', 'sw.js', 'version.json'];
        return Promise.all(files.map(function (f) {
          return withTimeout(fetch(f, { cache: 'reload' }).catch(function () { return null; }), 4000);
        }));
      }).then(function () {
        // 3) Recargar con una dirección nueva: el servidor de la página no puede devolver la copia vieja.
        window.location.replace(window.location.pathname + '?force=' + Date.now() + '&v=' + remote);
      });
    }).catch(function () {
      window.location.reload();
    });
  }

  function logout() {
    gcalClear();
    try { localStorage.removeItem(KIDS_KEY); } catch (e) { /* ignorar */ }
    document.body.classList.remove('kids-mode');
    sb.auth.signOut().then(function () {
      S.session = null;
      S.household = null;
      S.members = [];
      S.children = [];
      S.expenses = [];
      S.settlements = [];
      S.tab = 'casa';
      S.filterMonth = null;
      S.filterChild = '';
      S.showSettlement = false;
      return route();
    }).catch(function (e) { toast(errMsg(e), true); });
  }

  // ---------- eventos (delegación) ----------
  function onClick(ev) {
    if (ev.target.closest && ev.target.closest('.val-chk')) return;
    var el = ev.target.closest ? ev.target.closest('[data-tab],[data-action]') : null;
    if (!el) return;
    // Los botones con data-action (p. ej. las tarjetas de bienvenida) se tratan abajo aunque lleven data-tab.
    if (el.hasAttribute('data-tab') && !el.hasAttribute('data-action')) {
      // Al abrir la lista de compra, Supermercado y Extras empiezan plegados.
      if (el.getAttribute('data-tab') === 'listas' && S.tab !== 'listas') {
        S.shopOpen = { compra: false, extra: false };
        S.todoOpen = false;
        renderListas();
      }
      setTab(el.getAttribute('data-tab'));
      return;
    }
    var id = el.getAttribute('data-id');
    switch (el.getAttribute('data-action')) {
      case 'new-expense': openExpenseForm(null); break;
      case 'edit-expense': openExpenseForm(id); break;
      case 'cancel-form': setTab('gastos'); break;
      case 'delete-expense': deleteExpense(); break;
      case 'toggle-settlement':
        S.showSettlement = !S.showSettlement;
        renderSaldo();
        break;
      case 'delete-settlement': deleteSettlement(id); break;
      case 'toggle-debt-pay':
        S.payDebtFull = false;
        S.payDebtId = S.payDebtId === id ? null : id;
        renderDeudas();
        break;
      case 'settle-debt':
        S.payDebtFull = true;
        S.payDebtId = id;
        renderDeudas();
        break;
      case 'edit-debt':
        S.editingDebtId = id;
        renderDeudas();
        scrollToForm('debt-form');
        break;
      case 'toggle-debt-add':
        if (S.editingDebtId) { S.editingDebtId = null; S.debtAddOpen = false; }
        else S.debtAddOpen = !S.debtAddOpen;
        renderDeudas();
        if (S.debtAddOpen) scrollToForm('debt-form');
        break;
      case 'cancel-debt-edit':
        S.editingDebtId = null;
        S.debtAddOpen = false;
        renderDeudas();
        break;
      case 'delete-debt': deleteDebt(id); break;
      case 'toggle-debt-open':
        S.openDebtId = S.openDebtId === id ? null : id;
        renderDeudas();
        break;
      case 'debt-fill-rem':
        var fd = S.debts.filter(function (x) { return x.id === id; })[0];
        if (fd && $('debt-pay-form')) $('debt-pay-form').elements.pamount.value = GF.centsToInput(debtSums(fd).rem);
        break;
      case 'undo-installment': undoInstallment(id); break;
      case 'plan-new-toggle': S.planFormOpen = !S.planFormOpen; renderDeudas(); break;
      case 'plan-pay-open': S.planPayOpenId = S.planPayOpenId === id ? null : id; renderDeudas(); break;
      case 'plan-edit-toggle': S.planEditId = S.planEditId === id ? null : id; renderDeudas(); break;
      case 'plan-pay-del': deletePlanPayment(id); break;
      case 'plan-delete': deletePlan(id); break;
      case 'toggle-hide-done': S.hideDone = !S.hideDone; renderDeudas(); break;
      case 'toggle-diff': S.diffOpen = !S.diffOpen; renderDeudas(); break;
      case 'ledger-pay-open': S.ledgerPayOpenId = S.ledgerPayOpenId === id ? null : id; renderDeudas(); break;
      case 'ledger-pay-del': deleteLedgerPayment(id); break;
      case 'void-prev-payment': voidPrevPayment(id); break;
      case 'settle-ledger': settleLedger(id); break;
      case 'toggle-forgive':
        S.forgiveOpenId = S.forgiveOpenId === id ? null : id;
        renderDeudas();
        break;
      case 'forgive-debt': forgiveDebt(id, el.getAttribute('data-assumer')); break;
      case 'unforgive-debt': unforgiveDebt(id); break;
      case 'new-movement':
        S.extraAddOpen = false;
        S.movementKind = el.getAttribute('data-kind');
        renderAll();
        scrollToForm('movement-form');
        var md = document.querySelector('#movement-form [name=mdesc]');
        if (md) md.focus();
        break;
      case 'copy-to-house': {
        var mv = S.movements.filter(function (m) { return m.id === id; })[0];
        if (!mv) break;
        S.houseDraft = houseDraftFromMovement(mv);
        S.houseEditId = 'new';
        S.movementEditId = null;
        if (S.sheetEditId) { S.sheetEditId = null; $('sheet').classList.add('hidden'); }
        if (S.tab !== 'casa') setTab('casa'); else renderCasa();
        scrollToForm('house-item-form');
        break;
      }
      case 'copy-month-open':
        S.movementCopyId = id;
        if (S.sheetEditId) openSheet(true); else renderTab();
        break;
      case 'copy-month-cancel':
        S.movementCopyId = null;
        if (S.sheetEditId) openSheet(true); else renderTab();
        break;
      case 'copy-month-do': {
        var sel = $('copy-month-to');
        copyMovementToMonth(id, sel && sel.value);
        break;
      }
      case 'edit-movement':
        S.movementCopyId = null;
        S.movementKind = null;
        S.movementEditId = S.movementEditId === id ? null : id;
        renderTab();
        break;
      case 'cancel-movement':
        S.movementKind = null;
        S.movementEditId = null;
        if (S.sheetEditId) { S.sheetEditId = null; openSheet(true); break; }
        renderAll();
        break;
      case 'delete-movement': deleteMovement(id); break;
      case 'pay-house':
        S.housePayItem = S.housePayItem === id ? null : id;
        renderCasa();
        break;
      case 'undo-house': undoHousePayment(id); break;
      case 'undo-house-ask':
        if (window.confirm('¿Deshacer el pago de este mes?')) undoHousePayment(id);
        break;
      case 'toggle-house-open':
        S.houseOpen[id] = !S.houseOpen[id];
        renderCasa();
        break;
      case 'toggle-mov-open':
        S.movOpen[id] = !S.movOpen[id];
        renderTab();
        break;
      case 'month-prev':
        S.viewMonth = shiftMonth(viewMonth(), -1);
        renderTab();
        break;
      case 'month-next':
        S.viewMonth = shiftMonth(viewMonth(), 1);
        renderTab();
        break;
      case 'month-today':
        S.viewMonth = null;
        renderTab();
        break;
      // La foto se hace con la cámara del propio móvil (trasera, pantalla completa): <input capture> en index.html.
      // Se limpia el destino por si antes se canceló una foto de Supermercado.
      case 'read-ticket':
        S.ticketTargetId = null;
        $('ticket-cam').click();
        break;
      case 'read-ticket-gallery':
        S.ticketTargetId = null;
        $('ticket-file').click();
        break;
      case 'scan-ticket':
        S.ticketTargetId = id;
        $('ticket-cam').click();
        break;
      case 'scan-ticket-gallery':
        S.ticketTargetId = id;
        $('ticket-file').click();
        break;
      case 'view-receipt': viewReceipt(el.getAttribute('data-path')); break;
      case 'close-ticket':
        stopTicketJob();
        S.ticketRead = null;
        renderTab();
        break;
      case 'add-ticket':
        S.ticketItemId = S.ticketItemId === id ? null : id;
        renderCasa();
        break;
      case 'toggle-ticket-list':
        S.ticketListOpen[id] = !S.ticketListOpen[id];
        if (!S.ticketListOpen[id]) S.ticketEditId = null;
        renderTab();
        break;
      case 'edit-ticket-line':
        S.ticketEditId = S.ticketEditId === id ? null : id;
        renderTab();
        break;
      case 'cancel-ticket-edit':
        S.ticketEditId = null;
        renderTab();
        break;
      case 'new-house':
        S.houseEditId = 'new';
        S.houseDraft = null;
        if (S.tab !== 'casa') setTab('casa'); else renderCasa();
        scrollToForm('house-item-form');
        break;
      case 'toggle-house-hidden': toggleHouseHidden(id); break;
      case 'edit-house':
        // Se despliega debajo del gasto pulsado; pulsar otra vez lo cierra.
        S.houseEditId = S.houseEditId === id ? null : id;
        S.houseDraft = null;
        if (S.houseEditId) S.housePayItem = null;
        renderCasa();
        // Que se vea el principio del editor, pegado al gasto (sin saltar al final de la página).
        var hf = S.houseEditId && $('house-item-form');
        if (hf && hf.scrollIntoView) hf.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        break;
      case 'cancel-house':
        S.houseEditId = null;
        S.houseDraft = null;
        if (S.sheetEditId) { S.sheetEditId = null; openSheet(true); break; }
        renderCasa();
        break;
      case 'delete-house': deleteHouseItem(id); break;
      case 'toggle-house-covered': toggleHouseCovered(id, el); break;
      case 'toggle-house-skip': toggleHouseSkip(id, el.getAttribute('data-month'), el); break;
      case 'add-shop': addShopItem(el.getAttribute('data-kind')); break;
      case 'toggle-shop': toggleShop(id); break;
      case 'shop-qty': changeShopQty(id, parseInt(el.getAttribute('data-delta'), 10) || 0); break;
      case 'toggle-kids-info':
        $('kids-info').classList.toggle('hidden');
        break;
      case 'toggle-info-week':
        S.infoWeek = !S.infoWeek;
        renderAgenda();
        break;
      case 'sup-check': toggleSupCheck(el.getAttribute('data-id'), el.getAttribute('data-month')); break;
      case 'focus-opening': {
        var ob = document.querySelector('#opening-form input[name=obal]');
        if (ob) { ob.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(function () { ob.focus(); }, 300); }
        break;
      }
      case 'toggle-bal-open':
        var ok = el.getAttribute('data-key');
        S.balOpen[ok] = !S.balOpen[ok];
        renderBalance();
        break;
      case 'toggle-bal-tile':
        S.balTile = S.balTile === el.getAttribute('data-type') ? null : el.getAttribute('data-type');
        renderBalance();
        break;
      case 'toggle-bal-info':
        var bk = el.getAttribute('data-key');
        S.balInfo[bk] = !S.balInfo[bk];
        if (S.balInfo[bk]) S.balOpen[bk] = true;
        renderBalance();
        break;
      case 'toggle-bal-cut':
        S.balCutOpen = !S.balCutOpen;
        renderBalance();
        break;
      case 'toggle-info-casa':
        S.infoCasa = !S.infoCasa;
        renderCasa();
        break;
      case 'pwd-keep': keepPassword(); break;
      case 'invite-copy': copyText(S.inviteLink || '', 'Enlace copiado'); break;
      case 'invite-code-copy': copyText(S.household.invite_code, 'Código copiado'); break;
      case 'invite-share':
        if (navigator.share) navigator.share({ title: 'Family Management App', text: 'Te invito a nuestra app de gastos y agenda familiar. Entra con este enlace:', url: S.inviteLink }).catch(function () {});
        else copyText(S.inviteLink || '', 'Enlace copiado');
        break;
      case 'extra-for':
        S.extraFor = el.getAttribute('data-for') || '';
        renderTab();
        break;
      case 'extra-acc':
        S.extraAcc = el.getAttribute('data-acc') || '';
        renderTab();
        break;
      case 'extra-add-toggle':
        S.extraAddOpen = !S.extraAddOpen;
        renderTab();
        break;
      case 'extra-search-toggle':
        if (S.extraSearchOpen || S.extraSearch) { S.extraSearchOpen = false; S.extraSearch = ''; renderTab(); }
        else { S.extraSearchOpen = true; renderTab(); var si = $('extra-search'); if (si) si.focus(); }
        break;
      case 'extra-search-clear':
        S.extraSearch = '';
        renderTab();
        var sc = $('extra-search'); if (sc) sc.focus();
        break;
      case 'extra-view':
        try {
          var nv = el.getAttribute('data-view');
          // Pulsar "Por fecha" cuando ya está elegido cambia el sentido (ascendente / descendente).
          if (nv === 'fecha' && extraView() === 'fecha') localStorage.setItem('gf_extra_dir', extraDesc() ? 'asc' : 'desc');
          else if (nv === 'fecha') localStorage.setItem('gf_extra_dir', 'asc');
          localStorage.setItem('gf_extra_view', nv);
        } catch (e) { /* ignorar */ }
        renderTab();
        break;
      case 'import-open':
        S.extraAddOpen = false;
        S.importBank = S.importBank ? null : { step: 'pick', acc: lastImportAcc() };
        renderTab();
        break;
      case 'import-cancel':
        S.importBank = null;
        renderTab();
        break;
      case 'import-save': saveImport(); break;
      case 'show-common-personal':
        S.casaWarnFilter = { who: el.getAttribute('data-who') || null };
        S.houseEditId = null;
        S.housePayItem = null;
        setTab('casa');
        break;
      case 'clear-common-personal':
        S.casaWarnFilter = null;
        renderCasa();
        break;
      case 'toggle-xfer-who':
        var xw = el.getAttribute('data-id');
        S.xferWho = S.xferWho === xw ? null : xw;
        renderBalance();
        break;
      case 'show-tbd':
        S.viewMonth = el.getAttribute('data-month') || S.viewMonth;
        S.extraTbdOnly = true;
        S.extraAcc = ''; S.extraFor = ''; S.extraSearch = ''; S.extraHideVal = false;
        if ($('accounts')) $('accounts').classList.add('hidden');
        setTab('gastos');
        break;
      case 'extra-tbd-clear':
        S.extraTbdOnly = false;
        renderTab();
        break;
      case 'xfer-pdf': transferPdf(el.getAttribute('data-id'), el.getAttribute('data-month')); break;
      case 'xfer-pdf-all': transferPdfAll(el.getAttribute('data-month')); break;
      case 'accounts-open': openAccounts(el.getAttribute('data-month')); break;
      case 'accounts-hide': $('accounts').classList.add('hidden'); break;
      case 'accounts-close': closeAccountsMonth(el.getAttribute('data-month')); break;
      case 'accounts-reopen': reopenAccountsMonth(el.getAttribute('data-month')); break;
      case 'balance-detail':
        S.balanceDetail = !S.balanceDetail;
        renderBalance();
        break;
      case 'hist-open':
        S.histOpen = true;
        if (!S.histYear) S.histYear = viewMonth().slice(0, 4);
        renderHistModal();
        break;
      case 'hist-close':
        S.histOpen = false;
        renderHistModal();
        break;
      case 'hist-year':
        S.histYear = el.getAttribute('data-y');
        renderHistModal();
        break;
      case 'hist-xlsx':
        histDownloadXlsx();
        break;
      case 'hist-import':
        histImportNow();
        break;
      case 'hist-upload':
        histUploadPending();
        break;
      case 'hist-import-toggle':
        S.histImportOpen = !S.histImportOpen;
        renderHistModal();
        break;
      case 'hist-revert':
        histRevertLote(false);
        break;
      case 'hist-clear':
        S.histDraft = null;
        S.histDraftName = '';
        renderHistModal();
        break;
      case 'toggle-transfer':
        S.transferOpen = !S.transferOpen;
        renderTab();
        break;
      case 'sheet-open': S.sheetFilterCol = null; openSheet(); break;
      case 'charts-open': chartView().pick = null; openCharts(); break;
      case 'charts-close': $('charts').classList.add('hidden'); break;
      case 'chart-dim': { var cvd = chartView(); cvd.dim = el.getAttribute('data-dim'); cvd.pick = null; openCharts(); break; }
      case 'chart-type': { var cvt = chartView(); cvt.type = el.getAttribute('data-type'); openCharts(); break; }
      case 'chart-pick': {
        var cvp = chartView(), ci = Number(el.getAttribute('data-i'));
        cvp.pick = cvp.pick === ci ? null : ci;
        openCharts();
        break;
      }
      case 'set-theme': setTheme(el.getAttribute('data-theme')); break;
      case 'sheet-excel': exportSheetExcel(); break;
      case 'sheet-row':
        S.sheetEditId = S.sheetEditId === id ? null : id;
        if (S.sheetEditId && el.getAttribute('data-kind') === 'house') { S.houseEditId = null; S.housePayItem = null; S.houseDraft = null; renderCasa(); }
        openSheet(true);
        break;
      case 'sheet-close': S.sheetEditId = null; S.sheetFilterCol = null; $('sheet').classList.add('hidden'); break;
      case 'sheet-sort': {
        var sv = sheetView();
        var col = Number(el.getAttribute('data-col'));
        // Primera vez ↑, segunda ↓, tercera sin orden.
        if (!sv.sort || sv.sort.col !== col) sv.sort = { col: col, dir: 1 };
        else if (sv.sort.dir > 0) sv.sort.dir = -1;
        else sv.sort = null;
        openSheet(true);
        break;
      }
      case 'sheet-filter': {
        var fc = Number(el.getAttribute('data-col'));
        S.sheetFilterCol = S.sheetFilterCol === fc ? null : fc;
        openSheet(true);
        break;
      }
      case 'sheet-filter-close': S.sheetFilterCol = null; openSheet(true); break;
      case 'sheet-filter-all':
      case 'sheet-filter-none': {
        var on = el.getAttribute('data-action') === 'sheet-filter-all';
        document.querySelectorAll('#sheet-tools .sf-opt').forEach(function (lb) {
          if (lb.style.display === 'none') return;
          lb.querySelector('input').checked = on;
        });
        break;
      }
      case 'sheet-filter-apply': {
        var fv = sheetView();
        var boxes = document.querySelectorAll('#sheet-tools .sf-opt input');
        var keep = [];
        boxes.forEach(function (bx) { if (bx.checked) keep.push(bx.value); });
        fv.filters[S.sheetFilterCol] = keep.length === boxes.length ? null : keep;
        S.sheetFilterCol = null;
        openSheet(true);
        break;
      }
      case 'sheet-filter-clear':
        sheetView().filters[S.sheetFilterCol] = null;
        S.sheetFilterCol = null;
        openSheet(true);
        break;
      case 'sheet-reset': {
        var rv = sheetView();
        rv.filters = {};
        rv.sort = null;
        S.sheetFilterCol = null;
        openSheet(true);
        break;
      }
      case 'sheet-search-next': sheetHighlight('next'); break;
      case 'sheet-search-clear':
        sheetView().q = '';
        openSheet(true);
        break;
      case 'casa-view':
        try {
          var cv = el.getAttribute('data-view');
          // Pulsar "Por fecha" cuando ya está elegido cambia el sentido (ascendente / descendente).
          if (cv === 'fecha' && casaView() === 'fecha') localStorage.setItem('gf_casa_dir', casaDesc() ? 'asc' : 'desc');
          else if (cv === 'fecha') localStorage.setItem('gf_casa_dir', 'asc');
          localStorage.setItem('gf_casa_view', cv);
        } catch (e) { /* ignorar */ }
        renderCasa();
        break;
      case 'casa-search-toggle':
        if (S.casaSearchOpen || S.casaSearch) { S.casaSearchOpen = false; S.casaSearch = ''; renderCasa(); }
        else { S.casaSearchOpen = true; renderCasa(); var ci = $('casa-search'); if (ci) ci.focus(); }
        break;
      case 'casa-search-clear':
        S.casaSearch = '';
        renderCasa();
        var cc = $('casa-search'); if (cc) cc.focus();
        break;
      case 'shop-view': setShopView(el.getAttribute('data-view')); break;
      case 'shop-search-clear':
        S.shopQuery = '';
        renderListas();
        var sc = $('shop-compra-name'); if (sc) sc.focus();
        break;
      case 'shop-finish':
        S.shopFinishOpen = !S.shopFinishOpen;
        renderListas();
        break;
      case 'shop-fold':
        S.shopOpen[el.getAttribute('data-kind')] = !S.shopOpen[el.getAttribute('data-kind')];
        renderListas();
        break;
      case 'edit-shop':
        S.shopEditId = id;
        renderListas();
        break;
      case 'cancel-shop-edit':
        S.shopEditId = null;
        renderListas();
        break;
      case 'delete-shop': deleteShop(id); break;
      case 'buy-extra':
        S.shopBuyId = S.shopBuyId === id ? null : id;
        renderListas();
        break;
      case 'undo-extra': undoExtra(id); break;
      case 'connect-calendar': connectCalendar(); break;
      case 'agenda-view':
        var nextView = el.getAttribute('data-view');
        if (nextView === 'dia') {
          S.agendaDate = null; // "Diaria" abre siempre en hoy
        } else if (agendaView() === 'dia' && S.agendaDate) {
          // Al salir de un día, la semana o el mes se abren donde está ese día.
          S.weekStart = mondayOf(S.agendaDate);
          S.gcalMonth = S.agendaDate.slice(0, 7);
          S.gcalDay = S.agendaDate;
        }
        S.agendaEdit = null;
        S.gcalCopy = null;
        S.agendaView = nextView;
        try { localStorage.setItem('gf_agenda_view', S.agendaView); } catch (e) { /* ignorar */ }
        renderAgenda();
        break;
      case 'todo-fold': S.todoOpen = !S.todoOpen; renderListas(); break;
      case 'todo-hist': S.todoHistOpen = !S.todoHistOpen; renderListas(); break;
      case 'todo-toggle': toggleTodo(id); break;
      case 'todo-edit': S.todoEditId = id; renderListas(); var te = document.querySelector('#todo-edit-form input'); if (te) te.focus(); break;
      case 'todo-cancel-edit': S.todoEditId = null; renderListas(); break;
      case 'todo-delete': deleteTodo(id); break;
      case 'week-prev': S.weekStart = addDays(weekStart(), -7); S.agendaEdit = null; renderAgenda(); break;
      case 'week-next': S.weekStart = addDays(weekStart(), 7); S.agendaEdit = null; renderAgenda(); break;
      case 'week-today': S.weekStart = null; S.agendaEdit = null; renderAgenda(); break;
      case 'agenda-day':
      case 'gcal-day':
        S.agendaView = 'dia';
        goToAgendaDay(el.getAttribute('data-date'));
        window.scrollTo(0, 0);
        break;
      case 'day-prev': goToAgendaDay(addDays(agendaDate(), -1)); break;
      case 'day-next': goToAgendaDay(addDays(agendaDate(), 1)); break;
      case 'day-today': goToAgendaDay(todayIso()); break;
      case 'day-add': S.agendaEdit = { type: 'add', block: el.getAttribute('data-block') }; renderAgenda(); break;
      case 'day-cell-delete':
        if (window.confirm('¿Eliminar este horario solo de este día? El habitual de las demás semanas no cambia.')) {
          saveAgendaCell(el.getAttribute('data-row'), el.getAttribute('data-date'), '', null, 'Eliminado de este día');
        }
        break;
      case 'day-cell-restore': resetAgendaCell(el.getAttribute('data-row'), el.getAttribute('data-date')); break;
      case 'agenda-edit-event':
        S.agendaEdit = { type: 'event', id: id };
        renderAgenda();
        scrollToForm('agenda-event-form');
        break;
      case 'agenda-cell':
        S.agendaEdit = { type: 'cell', row: el.getAttribute('data-row'), date: el.getAttribute('data-date') };
        renderAgenda();
        scrollToForm('agenda-cell-form');
        break;
      case 'agenda-row-toggle': toggleAgendaRow(el.getAttribute('data-row')); break;
      case 'agenda-row':
        S.agendaEdit = { type: 'row', row: el.getAttribute('data-row') };
        renderAgenda();
        scrollToForm('agenda-row-form');
        break;
      case 'agenda-new-event':
        S.agendaEdit = { type: 'event', date: el.getAttribute('data-date') || '', block: el.getAttribute('data-block'), who: el.getAttribute('data-who') };
        renderAgenda();
        scrollToForm('agenda-event-form');
        break;
      case 'agenda-cancel': S.agendaEdit = null; renderAgenda(); break;
      case 'agenda-cell-clear':
        if (S.agendaEdit) saveAgendaCell(S.agendaEdit.row, S.agendaEdit.date, '', null);
        break;
      case 'agenda-cell-reset':
        if (S.agendaEdit) resetAgendaCell(S.agendaEdit.row, S.agendaEdit.date);
        break;
      case 'day-copy':
        var cf = el.closest('form');
        S.dayClip = {};
        ['sh', 'sm', 'eh', 'em', 'note'].forEach(function (n) { S.dayClip[n] = cf.elements[el.getAttribute('data-prefix') + n].value; });
        toast('Horario copiado: ' + (readDayPicker(cf, el.getAttribute('data-prefix')) || 'vacío'));
        break;
      case 'day-empty':
        // Deja el día en blanco en el formulario; se guarda al pulsar Guardar.
        var ef = el.closest('form'), epre = el.getAttribute('data-prefix');
        ef.elements[epre + 'sh'].value = ''; ef.elements[epre + 'eh'].value = '';
        ef.elements[epre + 'sm'].value = '0'; ef.elements[epre + 'em'].value = '0';
        ef.elements[epre + 'note'].value = '';
        toast('Día vaciado: pulsa Guardar para que se quede así');
        break;
      case 'day-paste':
      case 'agenda-paste-week':
        if (!S.dayClip) { toast('Primero pulsa "Copiar" en un día', true); break; }
        var pf = el.closest('form');
        var targets = el.getAttribute('data-action') === 'day-paste' ? [el.getAttribute('data-prefix')] : ['d1', 'd2', 'd3', 'd4', 'd5'];
        targets.forEach(function (pre) {
          ['sh', 'sm', 'eh', 'em', 'note'].forEach(function (n) { pf.elements[pre + n].value = S.dayClip[n]; });
        });
        toast(targets.length > 1 ? 'Pegado de lunes a viernes' : 'Pegado');
        break;
      case 'agenda-delete-event': deleteAgendaEvent(id); break;
      case 'agenda-copy-week': copyWeekToNext(); break;
      case 'gcal-send': sendCellToGcal(el.closest('form')); break;
      case 'child-add': addChild(); break;
      case 'pm-delete': deletePayMethod(id); break;
      case 'child-remove': removeChild(); break;
      case 'agenda-validate-week': validateWeek(weekStart()); break;
      case 'agenda-cell-validate':
        if (S.agendaEdit) {
          var vp = S.agendaEdit.row.split('|');
          var vr = agendaRow(vp[0], parseInt(vp[1], 10));
          var vc = vr ? agendaCell(vr.id, S.agendaEdit.date) : null;
          if (vc) validateCells([vc.id], 'Día validado');
          else if (vr) saveAgendaCell(S.agendaEdit.row, S.agendaEdit.date, standardText(vr, S.agendaEdit.date), null);
        }
        break;
      case 'kids-exit': openKidsExit(); break;
      case 'cycle-edit': S.cycleEdit = !S.cycleEdit; renderTab(); break;
      case 'cycle-cancel': S.cycleEdit = false; renderTab(); break;
      case 'kids-forgot':
        $('welcome').classList.add('hidden');
        logout();
        break;
      case 'refresh-agenda': S.agenda = null; S.agendaError = ''; S.gcalMonths = {}; renderAgenda(); break;
      case 'gcal-copy':
        S.gcalCopy = { key: el.getAttribute('data-key'), day: el.getAttribute('data-date') };
        renderAgenda();
        scrollToForm('gcal-copy-form');
        break;
      case 'gcal-copy-cancel': S.gcalCopy = null; renderAgenda(); break;
      case 'gcal-list-toggle': S.gcalListOpen = !S.gcalListOpen; renderAgenda(); break;
      case 'gcal-month-prev': S.gcalMonth = shiftMonth(gcalMonth(), -1); S.gcalDay = null; renderAgenda(); break;
      case 'gcal-month-next': S.gcalMonth = shiftMonth(gcalMonth(), 1); S.gcalDay = null; renderAgenda(); break;
      case 'gcal-month-today': S.gcalMonth = null; S.gcalDay = null; renderAgenda(); break;
      case 'delete-debt-payment': deleteDebtPayment(id); break;
      case 'toggle-auth': setAuthMode(S.authMode === 'login' ? 'signup' : 'login'); break;
      case 'logout': logout(); break;
      case 'refresh-app': refreshApp(); break;
      case 'reload-data': reloadData(); break;
      case 'check-gemini': checkGemini(); break;
      case 'add-mov-receipt':
      case 'add-mov-receipt-cam':
        S.receiptMovId = id;
        S.receiptPayId = null;
        $(el.getAttribute('data-action') === 'add-mov-receipt-cam' ? 'receipt-cam' : 'receipt-file').click();
        break;
      case 'add-receipt':
      case 'add-receipt-cam':
        S.receiptMovId = null;
        S.receiptPayId = id;
        $(el.getAttribute('data-action') === 'add-receipt-cam' ? 'receipt-cam' : 'receipt-file').click();
        break;
      case 'close-welcome': $('welcome').classList.add('hidden'); break;
      case 'welcome-go':
        $('welcome').classList.add('hidden');
        // Las tarjetas de Listas abren directamente su desplegable (Supermercado, Extras o Tareas).
        var wf = el.getAttribute('data-fold');
        if (wf) {
          S.shopOpen = { compra: wf === 'compra', extra: wf === 'extra' };
          S.todoOpen = wf === 'todo';
          renderListas();
        }
        setTab(el.getAttribute('data-tab'));
        break;
      default: break;
    }
  }

  function onSubmit(ev) {
    ev.preventDefault();
    var f = ev.target;
    if (f.classList && f.classList.contains('pm-row')) { savePayMethod(f); return; }
    switch (f.id) {
      case 'login-form': submitLogin(f); break;
      case 'signup-form': submitSignup(f); break;
      case 'create-form': createHousehold(f); break;
      case 'join-form': joinHousehold(f); break;
      case 'invite-form': createInvite(f); break;
      case 'pwd-form': savePassword(f); break;
      case 'expense-form': saveExpense(f); break;
      case 'settlement-form': saveSettlement(f); break;
      case 'debt-form': saveDebt(f); break;
      case 'movement-form': saveMovement(f); break;
      case 'house-pay-form': saveHousePayment(f); break;
      case 'house-item-form': saveHouseItem(f); break;
      case 'ticket-form': saveTicket(f); break;
      case 'shop-finish-form': saveShopFinish(f); break;
      case 'ticket-edit-form': saveTicketEdit(f); break;
      case 'ticket-confirm-form': saveTicketRead(f); break;
      case 'gemini-form': saveGeminiKey(f); break;
      case 'extra-buy-form': saveExtraBuy(f); break;
      case 'shop-edit-form': saveShopEdit(f); break;
      case 'todo-add-form': addTodo(f); break;
      case 'todo-edit-form': saveTodoEdit(f); break;
      case 'debt-pay-form': saveDebtPayment(f); break;
      case 'plan-form': savePlanCreate(f); break;
      case 'plan-edit-form': savePlanEdit(f); break;
      case 'ledger-pay-form': saveLedgerPayment(f); break;
      case 'plan-pay-form': savePlanPayment(f); break;
      case 'profile-form': saveProfile(f); break;
      case 'household-form': saveHousehold(f); break;
      case 'family-form': saveFamily(f); break;
      case 'agenda-lines-form': saveAgendaLines(f); break;
      case 'opening-form': saveOpening(f); break;
      case 'import-form': readImportPdf(f); break;
      case 'children-form': saveChildren(f); break;
      case 'agenda-row-form': saveAgendaRow(f); break;
      case 'agenda-cell-form': saveAgendaCell(f.getAttribute('data-row'), f.getAttribute('data-date'), readDayPicker(f, 'c'), f); break;
      case 'agenda-event-form': saveAgendaEvent(f); break;
      case 'gcal-copy-form': saveGcalCopy(f); break;
      case 'kids-form': enterKids(f); break;
      case 'cycle-form': saveCycle(f); break;
      case 'kids-exit-form': exitKids(f); break;
      default: break;
    }
  }

  function onChange(ev) {
    if (ev.target.form && ev.target.form.id === 'plan-form') { planPreview(ev.target.form); return; }
    if (ev.target.name === 'hamtmode') { syncHouseAmounts(ev.target.form); return; }
    if (ev.target.getAttribute && (ev.target.name === 'hmonth' || ev.target.hasAttribute('data-month-all'))) {
      syncMonthsPicker(ev.target, ev.target.hasAttribute('data-month-all'));
      return;
    }
    if (ev.target.getAttribute && ev.target.hasAttribute('data-shop-trash')) {
      S.shopShowTrash = ev.target.checked;
      renderListas();
      return;
    }
    if (ev.target.getAttribute && ev.target.hasAttribute('data-shop-pending')) {
      try { localStorage.setItem('gf_shop_pending', ev.target.checked ? '1' : '0'); } catch (e) { /* ignorar */ }
      renderListas();
      return;
    }
    if (ev.target.getAttribute && ev.target.hasAttribute('data-casa-hide-paid')) {
      try { localStorage.setItem('gf_casa_hide_paid', ev.target.checked ? '1' : '0'); } catch (e) { /* ignorar */ }
      renderCasa();
      return;
    }
    if (ev.target.getAttribute && ev.target.hasAttribute('data-bal-personal')) {
      try { localStorage.setItem('gf_bal_personal', ev.target.checked ? '1' : '0'); } catch (e) { /* ignorar */ }
      renderBalance();
      return;
    }
    // Gasto extra: al elegir una forma de pago, la cuenta pasa a la suya (común o tarjeta personal).
    if (ev.target.name === 'mmethod' && ev.target.form && ev.target.form.elements.mmember) {
      var mpm = payMethodByName(ev.target.value);
      if (mpm && mpm.id) ev.target.form.elements.mmember.value = mpm.owner || '';
      return;
    }
    if (ev.target.getAttribute && ev.target.getAttribute('data-extra-hidep')) {
      try { localStorage.setItem('gf_hide_partner_personal', ev.target.checked ? '1' : '0'); } catch (e2) {}
      renderCuenta();
      return;
    }
    if (ev.target.getAttribute && ev.target.getAttribute('data-extra-valf')) {
      S.extraHideVal = ev.target.checked;
      renderCuenta();
      return;
    }
    if (ev.target.getAttribute && ev.target.getAttribute('data-validate')) {
      saveValidated(ev.target.getAttribute('data-validate'), ev.target.checked);
      return;
    }
    if (ev.target.getAttribute && ev.target.getAttribute('data-impname') !== null && S.importBank && S.importBank.rows) {
      var nr = S.importBank.rows[parseInt(ev.target.getAttribute('data-impname'), 10)];
      var nv = ev.target.value.replace(/\s+/g, ' ').trim();
      if (nr && nv && nv !== nr.concept) { nr.concept = nv.slice(0, 120); nr.edited = true; }
      else if (nr && !nv) ev.target.value = nr.concept;
      return;
    }
    if (ev.target.getAttribute && ev.target.getAttribute('data-imp') !== null && S.importBank && S.importBank.rows) {
      var ir = S.importBank.rows[parseInt(ev.target.getAttribute('data-imp'), 10)];
      if (ir) ir.checked = ev.target.checked;
      var sel = S.importBank.rows.filter(function (r) { return r.checked; }).length;
      var b = document.querySelector('[data-action="import-save"]');
      if (b) { b.textContent = 'Importar ' + sel; b.disabled = !sel; }
      return;
    }
    if (ev.target.getAttribute && ev.target.getAttribute('data-paywhen')) {
      savePayWhen(ev.target.getAttribute('data-paywhen'), ev.target.value);
      return;
    }
    if (ev.target.getAttribute && ev.target.getAttribute('data-xfer')) {
      saveTransferPick(ev.target.getAttribute('data-xfer'), ev.target.getAttribute('data-month'), parseInt(ev.target.value, 10));
      return;
    }
    if (ev.target.id === 'receipt-file' || ev.target.id === 'receipt-cam') {
      var rf = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (rf && S.receiptMovId) {
        // Ticket de un gasto extra ya guardado: misma carpeta y nombre que al crearlo con foto.
        var mid = S.receiptMovId;
        var mext = ((rf.name && rf.name.split('.').pop()) || 'jpg').toLowerCase();
        var mpath = S.householdId + '/' + mid + '.' + mext;
        toast('Subiendo ticket…');
        sb.storage.from('tickets').upload(mpath, rf, { upsert: true, contentType: rf.type || 'image/jpeg' }).then(function (up) {
          if (up.error) throw up.error;
          return sb.from('account_movements').update({ receipt_path: mpath }).eq('id', mid);
        }).then(function (r) {
          if (r && r.error) throw r.error;
          S.receiptMovId = null;
          toast('Ticket guardado');
          return loadAll();
        }).then(function () { renderAll(); }).catch(function (e) { toast(errMsg(e), true); });
        return;
      }
      if (rf && S.receiptPayId) {
        toast('Subiendo ticket…');
        uploadPayReceipt(S.receiptPayId, rf).then(function () {
          S.receiptPayId = null;
          toast('Ticket guardado');
          return loadAll();
        }).then(function () { renderAll(); }).catch(function (e) { toast(errMsg(e), true); });
      }
      return;
    }
    if (ev.target.id === 'ticket-file' || ev.target.id === 'ticket-cam') {
      var file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (file) readTicketFile(file);
      return;
    }
    // Al elegir una forma de pago, "Quién pagó" pasa a su cuenta (común o personal).
    if (ev.target.name && /method$/.test(ev.target.name) && ev.target.form) {
      var pm = payMethodByName(ev.target.value);
      var payer = ev.target.form.elements[ev.target.name.replace(/method$/, 'paidby')];
      if (pm && payer && pm.id) payer.value = pm.owner || '';
      return;
    }
    // "Para quién" solo una persona: el reparto pasa a 100 % de esa persona (Personal).
    if (ev.target.name === 'mfor' && ev.target.form && ev.target.form.elements.msplit) {
      var fwc = [].slice.call(ev.target.form.querySelectorAll('[name=mfor]:checked')).map(function (c) { return c.value; });
      var only = forWhoOnlyMember(fwc);
      var ms = ev.target.form.elements.msplit;
      if (only && [].some.call(ms.options, function (o) { return o.value === '100|' + only; })) ms.value = '100|' + only;
      return;
    }
    if (ev.target.name === 'tcsuper') {
      var tx = ev.target.form && ev.target.form.querySelector('.tc-extra');
      if (tx) tx.hidden = ev.target.checked;
      return;
    }
    if (ev.target.name === 'xpaidby') {
      var wrap = document.getElementById('xsplit-wrap');
      if (wrap) wrap.style.display = ev.target.value ? '' : 'none';
      return;
    }
    if (ev.target.id === 'filter-month') {
      S.filterMonth = ev.target.value;
      renderTab();
    } else if (ev.target.id === 'filter-child') {
      S.filterChild = ev.target.value;
      renderTab();
    }
  }

  function scrollToForm(id) {
    var f = $(id);
    if (f && f.scrollIntoView) f.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  function init() {
    if (!window.supabase || !window.supabase.createClient) {
      $('loading-text').textContent = 'No se pudo cargar Supabase. Revisa la conexión y recarga la página.';
      return;
    }
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    // Solo lectura para personal.js (Gastos personales): no cambia nada de los gastos comunes.
    window.GFCommon = {
      userId: function () { return S.user ? S.user.id : null; },
      movements: function () { return S.movements || []; },
      // Lee un extracto PDF con el mismo lector que ya usa la app (ING incluido).
      readPdf: function (file) { return pdfLines(file).then(function (lines) { return parseBankLines(lines); }); }
    };
    captureInvite();
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onExtraSearch);
    // Intro en el cuadro de la compra = Añadir.
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && ev.target && ev.target.id === 'shop-compra-name') {
        ev.preventDefault();
        addShopItem('compra');
      }
    });
    document.addEventListener('dblclick', function (ev) {
      var trow = ev.target.closest ? ev.target.closest('[data-todo-row]') : null;
      if (trow) { S.todoEditId = trow.getAttribute('data-todo-row'); renderListas(); return; }
      var row = ev.target.closest ? ev.target.closest('[data-shop-row]') : null;
      if (!row) return;
      S.shopEditId = row.getAttribute('data-shop-row');
      renderListas();
    });
    registerSW();
    sb.auth.getSession().then(function (r) {
      S.session = r.data.session;
      gcalAfterLogin(S.session);
      return route();
    }).catch(function (e) {
      toast(errMsg(e), true);
      showView('auth');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
