const test = require("node:test");
const assert = require("node:assert/strict");
const { fieldRules, parseField, calculateBatch, calculateScenario, calculatePreorders } = require("../model.js");

const example = { quantity: 50, price: 140000, unitCost: 60000, fixedCost: 800000, sellingCost: 10000 };
const batch = calculateBatch(example);

test("Контрольный бюджет, результат трёх сценариев и остатки", () => {
  assert.equal(batch.budget, 3800000);
  assert.deepEqual([20, 35, 50].map((demand) => {
    const { revenue, sellingExpenses, net, stock, stockCost } = calculateScenario(batch, demand, 0);
    return [revenue, sellingExpenses, net, stock, stockCost];
  }), [
    [2800000, 200000, -1200000, 30, 1800000],
    [4900000, 350000, 750000, 15, 900000],
    [7000000, 500000, 2700000, 0, 0],
  ]);
});

test("Нулевой спрос, спрос выше партии и граница окупаемости", () => {
  assert.equal(calculateScenario(batch, 0, 0).net, -3800000);
  assert.equal(calculateScenario(batch, 60, 0).sold, 50);
  assert.equal(calculateScenario(batch, 60, 0).unfilled, 10);
  assert.equal(batch.threshold, 30);
  assert.equal(calculateScenario(batch, 29, 0).net, -30000);
  assert.equal(calculateScenario(batch, 30, 0).net, 100000);
});

test("Предзаказы входят в продажи и задают нижнюю границу спроса", () => {
  assert.deepEqual(calculatePreorders(batch, 25), { received: 3250000, gap: 550000 });
  assert.equal(calculatePreorders(batch, 30).gap, 0);
  assert.equal(calculateScenario(batch, 20, 25).sold, 25);
  assert.equal(calculateScenario(batch, 35, 25).sold, 35);
  assert.equal(calculateScenario(batch, 50, 50).stock, 0);
});

test("Нулевой бюджет, непокрываемый бюджет и отрицательное поступление", () => {
  assert.equal(calculateBatch({ ...example, unitCost: 0, fixedCost: 0 }).threshold, 0);
  assert.equal(calculateBatch({ ...example, price: 10000 }).threshold, null);
  const negative = calculateBatch({ ...example, price: 9000 });
  assert.deepEqual(calculatePreorders(negative, 25), { received: -25000, gap: 3825000 });
  assert.equal(calculateBatch({ ...example, price: 50000 }).threshold, 95);
});

test("Точный расчёт в копейках и верхние границы ввода", () => {
  const values = { quantity: 3, price: 30, unitCost: 10, fixedCost: 30, sellingCost: 10 };
  assert.equal(calculateBatch(values).threshold, 3);
  assert.equal(calculateScenario(calculateBatch(values), 3, 0).net, 0);
  const max = calculateBatch({ quantity: 100000, price: 1000000000, unitCost: 1000000000, fixedCost: 1000000000, sellingCost: 0 });
  assert.equal(max.budget, 100001000000000);
  assert.equal(max.threshold, 100001);
});

test("Денежный и целочисленный ввод без округления или исправления за пользователя", () => {
  assert.equal(parseField("1 400,50", fieldRules.price), 140050);
  assert.equal(parseField(" 1\u202f400.01 ", fieldRules.price), 140001);
  assert.equal(parseField("10 000 000,00", fieldRules.price), 1000000000);
  assert.equal(parseField("10 000 000,01", fieldRules.price), null);
  assert.equal(parseField("0", fieldRules.quantity), null);
  assert.equal(parseField("0", fieldRules.low), 0);
  for (const invalid of ["", "−1", "-1", "1e2", "1,002", "1 4", "1+2", "1,"]) {
    assert.equal(parseField(invalid, fieldRules.price), null);
  }
  assert.equal(parseField("1,2", fieldRules.quantity), null);
});
