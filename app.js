"use strict";

const { fieldRules, parseField, calculateBatch, calculateScenario, calculatePreorders } = TirazhModel;
const form = document.getElementById("launch-form");
const el = (id) => document.getElementById(id);
const show = (id, value) => { el(id).textContent = value; };
const integer = new Intl.NumberFormat("ru-RU");
const currency = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "RUB",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const money = (kopecks) => currency.format(kopecks / 100).replace(/^-/, "−");
const signed = (kopecks) => (kopecks > 0 ? "+" : "") + money(kopecks);
const pieces = (number) => `${integer.format(number)} шт.`;
const batchFields = ["quantity", "price", "unitCost", "fixedCost", "sellingCost"];
const scenarios = { low: "Низкий", base: "Базовый", high: "Высокий" };
let announceTimer;

function drawHero() {
  const pattern = [
    "c c y o c c y",
    "o c c c y o c",
    "c y o c c y o",
    "c c c y o c c",
  ];
  const types = { y: "gold", o: "outline" };
  el("art-grid").replaceChildren(...pattern.join(" ").split(" ").map((symbol) => {
    const cell = document.createElement("span");
    cell.className = types[symbol] || "";
    return cell;
  }));
}

function markError(id, message) {
  show(`${id}-error`, message);
  if (message) el(id).setAttribute("aria-invalid", "true");
  else el(id).removeAttribute("aria-invalid");
}

function readFields() {
  const values = {};
  for (const [id, rule] of Object.entries(fieldRules)) {
    values[id] = parseField(el(id).value, rule);
    const range = `от ${integer.format(rule.min)} до ${integer.format(rule.max)}`;
    const format = rule.money ? "₽, до двух знаков после запятой." : "шт., целым числом.";
    markError(id, values[id] === null ? `Введите ${range} ${format}` : "");
  }
  if (values.quantity !== null && values.preorderCount > values.quantity) {
    markError("preorderCount", `Предзаказов может быть не больше тиража (${pieces(values.quantity)}).`);
    values.preorderCount = null;
  }
  if (values.low !== null && values.base !== null && values.base < values.low) {
    markError("base", "Базовый спрос должен быть не ниже низкого.");
  }
  if (values.base !== null && values.high !== null && values.high < values.base) {
    markError("high", "Высокий спрос должен быть не ниже базового.");
  }
  return values;
}

function renderBatch(batch) {
  show("budget", batch ? money(batch.budget) : "—");
  show("threshold", "—");
  if (!batch) {
    show("threshold-note", "Проверьте значения в параметрах выпуска.");
  } else if (batch.threshold === null || batch.threshold > batch.quantity) {
    show("threshold", "Недостижим");
    show("threshold-note", batch.threshold === null
      ? "Цена не превышает расходов на продажу одной штуки."
      : `Нужно продать ${pieces(batch.threshold)} при тираже ${pieces(batch.quantity)}.`);
  } else {
    show("threshold", pieces(batch.threshold));
    const note = batch.budget > 0
      ? `С этого объёма продаж поступления покрывают затраты партии из ${pieces(batch.quantity)}`
      : "Выпуск не требует затрат." + (batch.netPerSale < 0 ? " Каждая продажа создаёт расход." : "");
    show("threshold-note", note);
  }
}

function renderPreorders(batch, count) {
  if (!batch || count === null) {
    for (const id of ["pre-cash", "pre-gap", "pre-target"]) show(id, "—");
    show("pre-note", "Проверьте параметры выпуска и число предзаказов.");
    return;
  }
  const { received, gap } = calculatePreorders(batch, count);
  const target = batch.threshold;
  const possible = target !== null && target <= batch.quantity;
  show("pre-cash", money(received));
  show("pre-gap", money(gap));
  show("pre-target", possible ? pieces(target) : "Недостижимо");
  let note;
  if (received < 0) {
    note = "Расходы на оплаченные заказы превышают поступления. Разница увеличивает дефицит.";
  } else if (!possible) {
    note = target === null
      ? "Цена не превышает расходов на продажу одной штуки."
      : `Для покрытия бюджета нужно ${pieces(target)}, что больше тиража.`;
  } else if (gap === 0) {
    note = batch.budget === 0 ? "Выпуск не требует финансирования." : "Бюджет выпуска покрыт.";
  } else {
    note = `До покрытия бюджета нужно ещё ${pieces(target - count)}`;
  }
  show("pre-note", note);
}

function renderScenarios(batch, values, active) {
  const invalidDemand = Object.keys(scenarios).some((id) => el(id).hasAttribute("aria-invalid"));
  const unavailable = !batch || values.preorderCount === null || invalidDemand;
  el("scenario-notice").hidden = !unavailable;
  el("scenario-choices").hidden = unavailable;
  el("scenario-detail").hidden = unavailable;
  if (unavailable) {
    show("scenario-notice", "Для сравнения проверьте параметры выпуска, спрос и число предзаказов.");
    return null;
  }

  const count = values.preorderCount;
  let detail;
  for (const [key, name] of Object.entries(scenarios)) {
    const result = calculateScenario(batch, values[key], count);
    show(`${key}-result`, signed(result.net));
    show(`${key}-stock`, `Остаток ${pieces(result.stock)}`);
    if (key === active) {
      detail = result;
      show("detail-title", `${name} сценарий`);
    }
  }

  const total = detail.effectiveDemand === values[active]
    ? `Спрос ${pieces(detail.effectiveDemand)}`
    : `Спрос с учётом предзаказов ${pieces(detail.effectiveDemand)} (введено ${pieces(values[active])})`;
  const excess = detail.unfilled ? ` · сверх тиража ${pieces(detail.unfilled)}` : "";
  show("detail-demand", total + excess);
  show("detail-reserved", pieces(count));
  show("detail-sold", pieces(detail.sold - count));
  show("detail-stock", pieces(detail.stock));
  show("detail-revenue", money(detail.revenue));
  show("detail-expense", money(detail.sellingExpenses));
  show("detail-stock-cost", money(detail.stockCost));
  show("detail-net", signed(detail.net));

  const portions = [["reserved", count], ["sold", detail.sold - count], ["unsold", detail.stock]];
  el("stock-bar").replaceChildren(...portions.map(([className, units]) => {
    const segment = document.createElement("span");
    segment.className = className;
    segment.style.width = `${100 * units / batch.quantity}%`;
    return segment;
  }));
  return detail;
}

function update(announce = true) {
  const values = readFields();
  const batch = batchFields.every((id) => values[id] !== null) ? calculateBatch(values) : null;
  const active = form.elements.scenario.value;
  el("pre-demo").disabled = values.quantity === null;
  const demoCount = Math.min(25, values.quantity ?? 25);
  show("pre-demo-label", demoCount === 25 ? "Подставить 25 предзаказов" : `Подставить ${pieces(demoCount)}`);
  renderBatch(batch);
  renderPreorders(batch, values.preorderCount);
  const detail = renderScenarios(batch, values, active);
  clearTimeout(announceTimer);
  if (announce) {
    announceTimer = setTimeout(() => {
      const firstInvalid = form.querySelector('[aria-invalid="true"]');
      const status = firstInvalid
        ? `${firstInvalid.labels[0].textContent}. ${el(firstInvalid.id + "-error").textContent}`
        : `Бюджет ${money(batch.budget)}. ${scenarios[active]} сценарий, денежный результат ${signed(detail.net)}, остаток ${pieces(detail.stock)}. Для выпуска нужно добавить ${el("pre-gap").textContent}.`;
      show("announcement", status);
    }, 350);
  }
}

form.addEventListener("input", () => update());
form.addEventListener("submit", (event) => {
  event.preventDefault();
  update();
});
el("restore-example").addEventListener("click", () => {
  form.reset();
  update();
});
el("pre-demo").addEventListener("click", () => {
  const quantity = parseField(el("quantity").value, fieldRules.quantity);
  el("preorderCount").value = String(Math.min(25, quantity ?? 25));
  update();
});
drawHero();
update(false);
