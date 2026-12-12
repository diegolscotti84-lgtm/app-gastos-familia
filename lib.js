// Funciones puras de dinero, reparto y saldo. Sin dependencias.
// Todo el dinero se maneja en céntimos (enteros).
var GF = (function () {
  'use strict';

  var CATEGORIES = ['Alimentación', 'Vivienda', 'Suministros', 'Transporte', 'Salud',
    'Educación', 'Ocio', 'Ropa', 'Hogar', 'Otros'];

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

  return {
    CATEGORIES: CATEGORIES,
    parseEuros: parseEuros,
    centsToInput: centsToInput,
    formatCents: formatCents,
    splitAmount: splitAmount,
    computeBalance: computeBalance,
    matchesFilter: matchesFilter,
    monthsFrom: monthsFrom
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = GF;
}
