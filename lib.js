// Funciones puras de dinero, reparto y saldo. Sin dependencias.
// Todo el dinero se maneja en céntimos (enteros).
var GF = (function () {
  'use strict';

  var CATEGORIES = ['Alimentación', 'Vivienda', 'Suministros', 'Transporte', 'Salud',
    'Educación', 'Ocio', 'Deportes', 'Ropa', 'Hogar', 'Otros', 'A determinar'];

  // "12,5" -> 1250 ; "12.50" -> 1250 ; devuelve null si no es válido.
  function parseEuros(text) {
    if (text === null || text === undefined) return null;
    var s = String(text).replace(/\s+/g, '').replace('€', '').replace(',', '.');
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
    var parts = s.split('.');
    var euros = parseInt(parts[0], 10);
    var cents = parts.length > 1 ? parseInt((parts[1] + '0').slice(0, 2), 10) : 0;
    return euros * 100 + cents;
  }

  // 1250 -> "12,50"
  function centsToInput(c) {
    var e = Math.floor(c / 100);
    var k = c % 100;
    return e + ',' + (k < 10 ? '0' : '') + k;
  }

  // 1234567 -> "12.345,67 €"
  function formatCents(c) {
    var sign = c < 0 ? '-' : '';
    var a = Math.abs(c);
    var e = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    var k = a % 100;
    return sign + e + ',' + (k < 10 ? '0' : '') + k + ' €';
  }

  // Parte que lleva el miembro con pct% (bearer) y el resto (rest). Suma siempre amount.
  function splitAmount(amount, pct) {
    var bearer = Math.round(amount * pct / 100);
    return { bearer: bearer, rest: amount - bearer };
  }

  // Saldo por miembro: positivo = le deben, negativo = debe.
  // balance = pagado - parte que le toca + liquidaciones enviadas - liquidaciones recibidas
  function computeBalance(expenses, settlements, idA, idB) {
    var paid = {}, owed = {}, bal = {};
    paid[idA] = 0; paid[idB] = 0; owed[idA] = 0; owed[idB] = 0;

    expenses.forEach(function (e) {
      if (paid[e.paid_by] === undefined || owed[e.split_member] === undefined) return;
      var s = splitAmount(e.amount_cents, e.split_pct);
      var other = e.split_member === idA ? idB : idA;
      paid[e.paid_by] += e.amount_cents;
      owed[e.split_member] += s.bearer;
      owed[other] += s.rest;
    });

    bal[idA] = paid[idA] - owed[idA];
    bal[idB] = paid[idB] - owed[idB];

    settlements.forEach(function (st) {
      if (bal[st.from_member] === undefined || bal[st.to_member] === undefined) return;
      bal[st.from_member] += st.amount_cents;
      bal[st.to_member] -= st.amount_cents;
    });

    var result = { balances: bal, debtorId: null, creditorId: null, amount: 0 };
    if (bal[idA] < 0) {
      result.debtorId = idA; result.creditorId = idB; result.amount = -bal[idA];
    } else if (bal[idB] < 0) {
      result.debtorId = idB; result.creditorId = idA; result.amount = -bal[idB];
    }
    return result;
  }

  // Gastos pagados con las tarjetas personales (account_movements.member_id = quien pagó con su tarjeta).
  // mode: 'reparto' = cada gasto según su reparto (los "a determinar" no entran en la cuenta),
  //       'mitad'   = todo a medias, 'totales' = solo lo pagado por cada uno, sin calcular deuda.
  // Devuelve lo pagado, lo que le toca a cada uno y quién debe cuánto a quién.
  function personalSplit(movements, idA, idB, mode) {
    var paid = {}, share = {}, tbd = {};
    [idA, idB].forEach(function (id) { paid[id] = 0; share[id] = 0; tbd[id] = 0; });
    var count = 0;
    movements.forEach(function (e) {
      if (paid[e.member_id] === undefined) return;
      count++;
      var amt = e.amount_cents;
      if (mode !== 'mitad' && e.split_tbd) { tbd[e.member_id] += amt; return; }
      paid[e.member_id] += amt;
      var mem = e.split_member;
      if (mode === 'mitad' || e.split_pct === 50 || share[mem] === undefined) {
        var half = Math.round(amt / 2);
        share[e.member_id] += half;
        share[e.member_id === idA ? idB : idA] += amt - half;
      } else {
        var s = splitAmount(amt, e.split_pct);
        share[mem] += s.bearer;
        share[mem === idA ? idB : idA] += s.rest;
      }
    });
    var result = { paid: paid, share: share, tbd: tbd, count: count, debtorId: null, creditorId: null, amount: 0 };
    if (mode === 'totales') return result;
    var balA = paid[idA] - share[idA];
    if (balA > 0) { result.debtorId = idB; result.creditorId = idA; result.amount = balA; }
    else if (balA < 0) { result.debtorId = idA; result.creditorId = idB; result.amount = -balA; }
    return result;
  }

  // Cuentas entre los dos del mes (versión 173).
  // lines: { kind: 'between', debtor, creditor, amount } = debtor debe amount a creditor;
  //        { kind: 'return', who, amount }             = who devuelve amount a la cuenta común.
  // Devuelve lo que debe cada uno al otro, lo que devuelve cada uno a la cuenta, el neto entre los dos
  // y el ajuste para "Lo que transfiero" del mes siguiente (positivo = transfiere más; negativo = menos).
  function monthAccounts(lines, idA, idB) {
    var owes = {}, back = {};
    owes[idA] = 0; owes[idB] = 0; back[idA] = 0; back[idB] = 0;
    lines.forEach(function (l) {
      if (!l.amount) return;
      if (l.kind === 'between' && owes[l.debtor] !== undefined && owes[l.creditor] !== undefined && l.debtor !== l.creditor) {
        owes[l.debtor] += l.amount;
      } else if (l.kind === 'return' && back[l.who] !== undefined) {
        back[l.who] += l.amount;
      }
    });
    var diff = owes[idA] - owes[idB]; // > 0: A debe a B
    var r = { owes: owes, back: back, debtorId: null, creditorId: null, amount: Math.abs(diff), adjust: {} };
    if (diff > 0) { r.debtorId = idA; r.creditorId = idB; }
    else if (diff < 0) { r.debtorId = idB; r.creditorId = idA; }
    r.adjust[idA] = back[idA] + diff;
    r.adjust[idB] = back[idB] - diff;
    return r;
  }

  // month: 'AAAA-MM' o '' (todos). child: '' (todos), 'general' o id de hijo.
  function matchesFilter(e, month, child) {
    if (month && e.expense_date.slice(0, 7) !== month) return false;
    if (child === 'general') return !e.child_id;
    if (child && e.child_id !== child) return false;
    return true;
  }

  // Meses únicos (desc) de los gastos, incluido el mes actual.
  function monthsFrom(expenses, currentYm) {
    var seen = {};
    var out = [currentYm];
    seen[currentYm] = true;
    expenses.forEach(function (e) {
      var m = e.expense_date.slice(0, 7);
      if (!seen[m]) { seen[m] = true; out.push(m); }
    });
    out.sort();
    out.reverse();
    return out;
  }

  // Cuota mensual en céntimos (redondeada) de una deuda.
  function debtMonthly(debt) {
    return Math.round(debt.total_cents / debt.installments);
  }

  // Estado de una deuda: pagado, pendiente y reparto por miembro.
  // Si assigned_to es null, el reparto es 50/50 entre idA e idB; si no, 100% para ese miembro.
  function debtStatus(debt, payments, idA, idB) {
    var paid = 0;
    payments.forEach(function (p) {
      if (p.debt_id === debt.id) paid += p.amount_cents;
    });
    var remaining = Math.max(0, debt.total_cents - paid);
    var shareA, shareB;
    if (debt.assigned_to) {
      shareA = debt.assigned_to === idA ? debt.total_cents : 0;
      shareB = debt.assigned_to === idB ? debt.total_cents : 0;
    } else {
      shareA = Math.round(debt.total_cents / 2);
      shareB = debt.total_cents - shareA;
    }
    return {
      paid: paid,
      remaining: remaining,
      done: remaining === 0,
      shareA: shareA,
      shareB: shareB,
      monthly: debtMonthly(debt)
    };
  }

  return {
    debtMonthly: debtMonthly,
    debtStatus: debtStatus,
    CATEGORIES: CATEGORIES,
    parseEuros: parseEuros,
    centsToInput: centsToInput,
    formatCents: formatCents,
    splitAmount: splitAmount,
    computeBalance: computeBalance,
    personalSplit: personalSplit,
    monthAccounts: monthAccounts,
    matchesFilter: matchesFilter,
    monthsFrom: monthsFrom
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = GF;
}
