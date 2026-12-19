"use strict";

var assert = require("assert");
var fs = require("fs");
var api = require("./calc.js");

assert.ok(fs.readFileSync(__dirname + "/calc.js", "utf8").indexOf("window.BondExtra = api") !== -1);

// R1 000,00 at 12% for 3 months. The rounded formula payment is 1 cent short.
// 340,03 is the smallest payment that clears it, worked month by month.
assert.strictEqual(api.amortize(100000, 1200, 34002, 3).ok, false);
var hand = api.amortize(100000, 1200, 34003, 3);
assert.deepStrictEqual(hand, {
  ok: true,
  months: 3,
  interestCents: 2007,
  paidCents: 100000 + 2007
});

var withHundred = api.amortize(100000, 1200, 44003, 3);
assert.strictEqual(withHundred.ok, true);
assert.strictEqual(withHundred.months, 3);
assert.strictEqual(withHundred.interestCents, 1706);

var withTwoHundred = api.amortize(100000, 1200, 54003, 3);
assert.strictEqual(withTwoHundred.months, 2);
assert.strictEqual(withTwoHundred.interestCents, 1470);

var quoted = api.quote({
  principalCents: 100000,
  hundredths: 1200,
  months: 3,
  extraCents: 20000
});
assert.strictEqual(quoted.ok, true);
assert.strictEqual(quoted.instalmentCents, 34003);
assert.strictEqual(quoted.baseMonths, 3);
assert.strictEqual(quoted.extraMonths, 2);
assert.strictEqual(quoted.baseInterestCents, 2007);
assert.strictEqual(quoted.extraInterestCents, 1470);
assert.strictEqual(quoted.savedCents, 537);
assert.strictEqual(quoted.soonerMonths, 1);
assert.strictEqual(api.amortize(100000, 1200, quoted.instalmentCents - 1, 3).ok, false);

var same = api.quote({
  principalCents: 100000,
  hundredths: 1200,
  months: 3,
  extraCents: 0
});
assert.strictEqual(same.savedCents, 0);
assert.strictEqual(same.soonerMonths, 0);
assert.strictEqual(same.baseMonths, same.extraMonths);

// No interest. R100,00 over 4 months is R25,00. Another R25,00 finishes in two months.
var zero = api.quote({
  principalCents: 10000,
  hundredths: 0,
  months: 4,
  extraCents: 2500
});
assert.strictEqual(zero.instalmentCents, 2500);
assert.strictEqual(zero.baseInterestCents, 0);
assert.strictEqual(zero.extraInterestCents, 0);
assert.strictEqual(zero.baseMonths, 4);
assert.strictEqual(zero.extraMonths, 2);
assert.strictEqual(zero.savedCents, 0);
assert.strictEqual(zero.soonerMonths, 2);

// One cent cannot fill 240 months. The instalment clears it immediately.
var tiny = api.quote({
  principalCents: 1,
  hundredths: 1000,
  months: 240,
  extraCents: 0
});
assert.strictEqual(tiny.baseMonths, 1);
assert.strictEqual(tiny.baseInterestCents, 0);

// Half-cent rounds up. 50 cents at 12% is 0,5 cent of interest, which is 1 cent.
assert.strictEqual(api.interestCents(50, 1200), 1);
assert.strictEqual(api.interestCents(49, 1200), 0);

assert.strictEqual(api.formatRands(2007), "R20,07");
assert.strictEqual(api.formatRands(150000000), "R1 500 000,00");
assert.strictEqual(api.formatRands(-537), "-R5,37");
assert.strictEqual(api.formatSpan(1), "1 month");
assert.strictEqual(api.formatSpan(12), "1 year");
assert.strictEqual(api.formatSpan(202), "16 years and 10 months");

var refused = api.quote({
  principalCents: 0,
  hundredths: 1075,
  months: 240,
  extraCents: 0
});
assert.strictEqual(refused.ok, false);

var cover = api.amortize(100000, 1200, 1000, 3);
assert.strictEqual(cover.ok, false);
assert.strictEqual(cover.reason, "does not cover the interest");

// The page default: R1 500 000 at 10,75% for 20 years, plus R1 000.
var home = api.quote({
  principalCents: 150000000,
  hundredths: 1075,
  months: 240,
  extraCents: 100000
});
assert.strictEqual(home.ok, true);
assert.ok(home.baseMonths <= 240);
assert.ok(home.extraMonths < home.baseMonths);
assert.ok(home.savedCents > 100000 * 12);
assert.ok(home.savedCents < 150000000);
assert.strictEqual(home.instalmentCents > 1400000, true);
assert.strictEqual(home.instalmentCents < 1700000, true);
assert.strictEqual(api.amortize(150000000, 1075, home.instalmentCents - 1, 240).ok, false);
assert.strictEqual(api.amortize(150000000, 1075, home.instalmentCents, 240).ok, true);

console.log(JSON.stringify({
  instalment: api.formatRands(home.instalmentCents),
  withExtra: api.formatRands(home.withExtraCents),
  baseInterest: api.formatRands(home.baseInterestCents),
  extraInterest: api.formatRands(home.extraInterestCents),
  saved: api.formatRands(home.savedCents),
  baseMonths: home.baseMonths,
  extraMonths: home.extraMonths,
  sooner: home.soonerMonths,
  instalmentCents: home.instalmentCents,
  savedCents: home.savedCents
}));
