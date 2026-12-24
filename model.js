"use strict";

const TirazhModel = (() => {
  const COUNT_MAX = 100000;
  const MONEY_MAX = 10000000;
  const fieldRules = {
    quantity: { min: 1, max: COUNT_MAX },
    price: { min: 0, max: MONEY_MAX, money: true },
    unitCost: { min: 0, max: MONEY_MAX, money: true },
    fixedCost: { min: 0, max: MONEY_MAX, money: true },
    sellingCost: { min: 0, max: MONEY_MAX, money: true },
    low: { min: 0, max: COUNT_MAX },
    base: { min: 0, max: COUNT_MAX },
    high: { min: 0, max: COUNT_MAX },
    preorderCount: { min: 0, max: COUNT_MAX },
  };

  function parseField(raw, rule) {
    const input = raw.trim();
    const pattern = rule.money
      ? /^(\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[,.](\d{1,2}))?$/
      : /^(\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/;
    const match = input.match(pattern);
    if (!match) return null;
    const integer = Number(match[1].replace(/\s/g, ""));
    const fraction = Number((match[2] || "").padEnd(2, "0"));
    if (integer < rule.min || integer > rule.max) return null;
    if (integer === rule.max && fraction > 0) return null;
    return rule.money ? integer * 100 + fraction : integer;
  }

  // Money uses integer kopecks throughout. Limits keep all products exactly representable.
  function calculateBatch({ quantity, price, unitCost, fixedCost, sellingCost }) {
    const budget = fixedCost + unitCost * quantity;
    const netPerSale = price - sellingCost;
    let threshold = null;
    if (budget === 0) threshold = 0;
    else if (netPerSale > 0) threshold = Math.floor((budget + netPerSale - 1) / netPerSale);
    return { quantity, price, unitCost, sellingCost, budget, netPerSale, threshold };
  }

  function calculateScenario(batch, demand, preorders) {
    const effectiveDemand = Math.max(demand, preorders);
    const sold = Math.min(batch.quantity, effectiveDemand);
    const stock = batch.quantity - sold;
    return {
      effectiveDemand,
      sold,
      stock,
      unfilled: effectiveDemand - sold,
      revenue: batch.price * sold,
      sellingExpenses: batch.sellingCost * sold,
      net: batch.netPerSale * sold - batch.budget,
      stockCost: batch.unitCost * stock,
    };
  }

  function calculatePreorders(batch, count) {
    const received = count * batch.netPerSale;
    return { received, gap: Math.max(0, batch.budget - received) };
  }

  return { fieldRules, parseField, calculateBatch, calculateScenario, calculatePreorders };
})();

if (typeof module !== "undefined" && module.exports) module.exports = TirazhModel;
