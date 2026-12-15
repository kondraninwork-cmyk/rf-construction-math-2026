# rf-construction-math-2026

**Zero-dependency TypeScript library for 2026 Russian construction economics (СМР)** — created and maintained by **[ЭНКИ: Строительство](https://enki-ai.ru)** (`enki-ai.ru`).

Библиотека чистых детерминированных расчётных функций для строительной экономики РФ 2026 года без внешних зависимостей: сравнение поставщиков ОСНО (НДС 22%) vs УСН (0%/5%/7%), точка безубыточности «Стоп-торги», коэффициенты Приказов Минстроя РФ № 421/пр и № 325/пр с защитой от двойного счёта, калькулятор пеней и штрафов по 44-ФЗ / 223-ФЗ / ПП РФ № 1042 / № 783 и расчёт реальной стоимости часа рабочего СМР в 2026 году (отмена льготы МСП 15% → 30% для ОКВЭД 41–43).

---

## Онлайн-калькуляторы / Free Online Calculators

Попробовать все формулы в браузере без установки:

- **[Калькулятор «Стоп-торги» 2026](https://enki-ai.ru/stop-torgi)** — точка безубыточности и безопасное снижение цены на переторжке
- **[Сравнение поставщиков ОСНО 22% vs УСН 0%/5%/7%](https://enki-ai.ru/tools/nds-vs-usn)** — очищенная себестоимость и пороги скидки
- **[Коэффициенты 421/пр и зимнее удорожание 325/пр](https://enki-ai.ru/tools/koefficienty-421-325)** — 8 температурных зон РФ и защита от двойного счёта
- **[Калькулятор пеней 44-ФЗ / 223-ФЗ и штрафов ПП РФ № 1042](https://enki-ai.ru/tools/peni-44fz)** — расчёт неустойки и списания по ПП РФ № 783
- **[Стоимость часа рабочего СМР 2026 (отмена льготы МСП)](https://enki-ai.ru/tools/fot-smr-2026)** — полная ставка с взносами 30%, НДФЛ, отпускными, СИЗ и вахтой
- **[Справочник 89 регионов РФ: 325/пр и ФГИС ЦС](https://enki-ai.ru/tools/zimnee-udorozhanie-regiony)** — все субъекты РФ, зимние зоны и РК/СН

---

## Установка / Installation

```bash
npm install github:kondraninwork-cmyk/rf-construction-math-2026
```

---

## Модули и примеры / Modules & Usage

### 1. Сравнение поставщиков 2026: ОСНО (НДС 22%) vs УСН (0% / 5% / 7%)

```ts
import { compareSuppliersNdsVsUsn2026 } from 'rf-construction-math-2026';

const result = compareSuppliersNdsVsUsn2026('osno_22', [
  { id: 1, name: 'Поставщик ОСНО 22%', priceRub: 10_000_000, taxRegime: 'osno_22' },
  { id: 2, name: 'Поставщик УСН 0%', priceRub: 8_500_000, taxRegime: 'usn_0' },
  { id: 3, name: 'Поставщик УСН 5%', priceRub: 8_500_000, taxRegime: 'usn_5' },
]);

console.log(result.winner.name); // "Поставщик УСН 5%"
console.log(result.equilibriumDiscountsPct); // { usn0: 18.03, usn5: 13.93, usn7: 12.3 }
```

### 2. «Стоп-торги» 2026: точка безубыточности на переторжке

```ts
import { computeStopTorgi2026 } from 'rf-construction-math-2026';

const res = computeStopTorgi2026({
  nmckRub: 68_500_000,
  costRub: 47_000_000,
  taxRegime: 'osno_22',
  targetNetMarginPct: 10,
  discountPct: 8,
});

console.log(res.breakEvenPriceRub);   // 57_340_000 (47M * 1.22)
console.log(res.maxSafeDiscountPct);  // safe discount preserving 10% net margin
```

### 3. Коэффициенты 421/пр и зимнее удорожание 325/пр (без двойного счёта)

```ts
import { computeCoefficients421325 } from 'rf-construction-math-2026';

const res = computeCoefficients421325({
  laborRub: 4_500_000,
  machineryRub: 2_500_000,
  materialsRub: 11_000_000,
  cramped: true,
  operatingFacility: true, // Annex 10 mutual exclusion -> picks max (1.20), never multiplies 1.15 * 1.20
  winterEnabled: true,
  winterTempZone: 5, // 5.2%
  alreadyInLsr: false,
});
```

### 4. Пени и штрафы по 44-ФЗ / 223-ФЗ / ПП РФ № 1042 / № 783

```ts
import { computePeni44Fz } from 'rf-construction-math-2026';

const res = computePeni44Fz({
  mode: '44fz_contractor',
  contractPriceRub: 25_000_000,
  executedAmountRub: 15_000_000,
  delayDays: 18,
  cbrKeyRatePct: 16,
  includeFixedFine: true,
  isSmpContract: true,
});

console.log(res.penaltyRub);       // 96_000 RUB (1/300 * 16% * 10M * 18d)
console.log(res.fixedFineRub);     // 5_000 RUB (p. 4 Gov. Decree 1042 cap for SMP)
console.log(res.decree783Status);  // "full_write_off" (<= 5% of contract price)
```

### 5. Реальная стоимость часа рабочего СМР в 2026 году (отмена льготы МСП 15% → 30%)

```ts
import { computeSmrLaborCost2026 } from 'rf-construction-math-2026';

const res = computeSmrLaborCost2026({
  netSalaryMonthlyRub: 120_000,
  injuryRatePct: 1.2,
  includeVacationReserve: true,
  ppeMonthlyRub: 3_500,
  toolsMonthlyRub: 4_500,
  shiftAllowanceMonthlyRub: 0,
  shiftHours: 10,
  workDaysPerMonth: 22,
  utilizationFactor: 0.9,
  crewSize: 10,
});

console.log(res.realHourlyCostRub);                 // All-in cost per productive man-hour
console.log(res.mspCancellationDeltaMonthlyRub);    // Extra monthly tax burden vs 2025 MSP 15%
```

---

## Нормативная база 2026 / Legal Basis

- **НК РФ (редакция 2026):** ОСНО НДС 22%, налог на прибыль 25%, УСН спецставки НДС 5%/7% (ст. 164 п. 8, ст. 170 п. 2), минимальный налог УСН Д−Р 1% (ст. 346.18 п. 6), прогрессивный НДФЛ (13%/15%/18%/20%/22%), отмена пониженного тарифа страховых взносов МСП 15% для строительных ОКВЭД 41–43 (общий тариф 30% в пределах ЕПБ 2 979 000 ₽).
- **Приказ Минстроя РФ № 421/пр (Приложение 10)** и **Приказ Минстроя РФ № 325/пр** (8 температурных зон РФ: 0,6%–12,1%).
- **Федеральный закон № 44-ФЗ (ст. 34)**, **ПП РФ № 1042**, **ПП РФ № 783**, **ст. 330, 333 ГК РФ**.

---

## Лицензия и контакты / License & Contact

MIT © 2026 **[ЭНКИ: Строительство](https://enki-ai.ru)** — `kondranin@enki-ai.ru`
