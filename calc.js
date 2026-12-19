"use strict";

// Interest once a month on the cents still owed, half up.
// The instalment is the smallest number of cents that clears the balance
// inside the term. A bank that accrues daily will not match this.

function interestCents(balanceCents, hundredths) {
  if (hundredths === 0 || balanceCents === 0) return 0;
  var numer = BigInt(balanceCents) * BigInt(hundredths) + 60000n;
  return Number(numer / 120000n);
}

function amortize(principalCents, hundredths, paymentCents, maxMonths) {
  if (principalCents <= 0 || paymentCents <= 0 || maxMonths <= 0) {
    return { ok: false, reason: "nothing to pay" };
  }
  var bal = principalCents;
  var interest = 0;
  var paid = 0;
  var months = 0;
  while (bal > 0) {
    if (months >= maxMonths) return { ok: false, reason: "does not finish" };
    var due = interestCents(bal, hundredths);
    if (paymentCents <= due) return { ok: false, reason: "does not cover the interest" };
    var owing = bal + due;
    var pay = paymentCents < owing ? paymentCents : owing;
    bal = owing - pay;
    interest += due;
    paid += pay;
    months += 1;
  }
  return { ok: true, months: months, interestCents: interest, paidCents: paid };
}

function smallestPayment(principalCents, hundredths, months) {
  var hi = principalCents + interestCents(principalCents, hundredths);
  if (!amortize(principalCents, hundredths, hi, months).ok) return null;
  var lo = 1;
  var best = hi;
  while (lo <= hi) {
    var mid = Math.floor((lo + hi) / 2);
    if (amortize(principalCents, hundredths, mid, months).ok) {
      best = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return best;
}

function quote(spec) {
  var principal = spec.principalCents;
  var hundredths = spec.hundredths;
  var months = spec.months;
  var extra = spec.extraCents;
  if (!Number.isInteger(principal) || principal < 1 || principal > 5000000000) {
    return { ok: false, reason: "The balance has to be from 1 cent to R50 million." };
  }
  if (!Number.isInteger(hundredths) || hundredths < 0 || hundredths > 4000) {
    return { ok: false, reason: "The rate has to be from 0% to 40%, with at most two decimals." };
  }
  if (!Number.isInteger(months) || months < 1 || months > 480) {
    return { ok: false, reason: "The term has to be from 1 month to 40 years." };
  }
  if (!Number.isInteger(extra) || extra < 0 || extra > 5000000000) {
    return { ok: false, reason: "The extra has to be zero or more, and at most R50 million." };
  }
  var instalment = smallestPayment(principal, hundredths, months);
  if (instalment === null) {
    return { ok: false, reason: "No instalment clears that balance inside the term." };
  }
  var base = amortize(principal, hundredths, instalment, months);
  var faster = amortize(principal, hundredths, instalment + extra, months);
  if (!base.ok || !faster.ok) {
    return { ok: false, reason: "No instalment clears that balance inside the term." };
  }
  return {
    ok: true,
    instalmentCents: instalment,
    extraCents: extra,
    withExtraCents: instalment + extra,
    baseMonths: base.months,
    extraMonths: faster.months,
    baseInterestCents: base.interestCents,
    extraInterestCents: faster.interestCents,
    savedCents: base.interestCents - faster.interestCents,
    soonerMonths: base.months - faster.months,
    termMonths: months
  };
}

function formatRands(cents) {
  var neg = cents < 0;
  var abs = Math.abs(cents);
  var rands = Math.floor(abs / 100);
  var frac = abs % 100;
  var body = String(rands).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (neg ? "-" : "") + "R" + body + "," + String(frac).padStart(2, "0");
}

function formatSpan(months) {
  var years = Math.floor(months / 12);
  var rest = months % 12;
  var parts = [];
  if (years) parts.push(years + (years === 1 ? " year" : " years"));
  if (rest) parts.push(rest + (rest === 1 ? " month" : " months"));
  if (!parts.length) parts.push("0 months");
  return parts.join(" and ");
}

var api = {
  interestCents: interestCents,
  amortize: amortize,
  smallestPayment: smallestPayment,
  quote: quote,
  formatRands: formatRands,
  formatSpan: formatSpan
};

if (typeof module !== "undefined" && module.exports) module.exports = api;
if (typeof window !== "undefined") window.BondExtra = api;
