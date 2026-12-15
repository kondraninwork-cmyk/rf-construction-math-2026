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
- **[Справочник 89 регионов РФ: 325/пр, коэффициенты k и РК/СН](https://enki-ai.ru/tools/zimnee-udorozhanie-regiony)** — все субъекты РФ, зимние зоны I–VIII, k (Прил. № 4) и РК/СН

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
  cbrKeyRatePct: 14,
  fixedFineMode: 'none', // pure delay -> ONLY пени (ч. 6–8 ст. 34 44-ФЗ); 'cost' for п. 3–4, 'non_monetary' for п. 6
  isSmpContract: true,
});

console.log(res.penaltyRub);       // 84_000 RUB (1/300 * 14% * 10M * 18d)
console.log(res.fixedFineRub);     // 0 RUB (or 5_000 RUB with fixedFineMode: 'cost' / 'non_monetary')
console.log(res.decree783Status);  // "full_write_off" (<= 5% of contract price)
```

### 5. Реальная стоимость часа рабочего СМР в 2026 году (отмена льготы МСП 15% → 30%)

```ts
import { computeSmrLaborCost2026 } from 'rf-construction-math-2026';

const res = computeSmrLaborCost2026({
  netSalaryMonthlyRub: 120_000,
  injuryRatePct: 0.9, // VIII кл. (ОКВЭД 41.20); 1.2% для XI кл. (ОКВЭД 43.11)
  includeVacationReserve: true, // 28 / 323 ≈ 8.67% (ст. 112, 120 ТК РФ)
  ppeMonthlyRub: 3_500,
  toolsMonthlyRub: 4_500,
  shiftAllowanceMonthlyRub: 0,
  shiftHours: 10,
  workDaysPerMonth: 26,
  utilizationFactor: 0.9,
  crewSize: 10,
});

console.log(res.realHourlyCostRub);                 // All-in cost per productive man-hour
console.log(res.mspCancellationDeltaMonthlyRub);    // +15_640.66 RUB/mo vs 2025 MSP 15%
console.log(res.crewMspCancellationDeltaAnnualRub); // 12 calendar months (no 13th-month double count)
```

---

## Нормативная база 2026 / Legal Basis

- **НК РФ (редакция 2026):** ОСНО НДС 22%, налог на прибыль 25%, УСН спецставки НДС 5%/7% (ст. 164 п. 8, ст. 170 п. 2), минимальный налог УСН Д−Р 1% (ст. 346.18 п. 6), прогрессивный НДФЛ (13%/15%/18%/20%/22%), отмена пониженного тарифа страховых взносов МСП 15% для строительных ОКВЭД 41–43 (ФЗ от 28.11.2025 № 425-ФЗ, Распоряжение Правительства РФ № 4125-р; общий тариф 30% в пределах ЕПБ 2 979 000 ₽ по ПП РФ № 1705, МРОТ 27 093 ₽ по ФЗ № 429-ФЗ).
- **Приказ Минстроя РФ № 421/пр (Приложение № 10)** и **Приказ Минстроя РФ от 25.05.2021 № 325/пр (в ред. от 30.03.2026):** Приложение № 4 — температурные зоны I–VIII и коэффициенты продолжительности `k`; Приложение № 1 (по видам объектов, ориентир для пром/инфраструктуры 0,6%–12,1%, жильё 0,3%–7,3%) и Приложение № 2 (по видам работ) — процентные нормативы НДЗ.
- **Федеральный закон № 44-ФЗ (ст. 34)**, **ПП РФ № 1042 (п. 3–4, п. 6)**, **ПП РФ № 783**, **ст. 330, 333 ГК РФ**, **п. 73–77 ПП ВС РФ от 24.03.2016 № 7** (ориентир 2× ключевой ставки ЦБ РФ по логике п. 2 ПП ВАС РФ № 81).

---

## Лицензия и контакты / License & Contact

MIT © 2026 **[ЭНКИ: Строительство](https://enki-ai.ru)** — `kondranin@enki-ai.ru`
