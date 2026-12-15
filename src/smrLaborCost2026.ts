/**
 * 2026 RF Construction SMR Worker Real Hourly Labor Cost Calculator.
 * Accounts for:
 *  - Cancellation of MSP 15% reduced social contribution rate -> 30% for construction OKVED 41–43 in 2026 (ФЗ № 425-ФЗ, Распоряжение № 4125-р)
 *  - 2026 Unified Contribution Base (ЕПБ = 2,979,000 RUB/year, ПП РФ № 1705; 15.1% above) + Injury Insurance (НС и ПЗ, default 0.9% for OKVED 41.20)
 *  - 2026 Progressive NDFL gross-up (all 5 tiers: 13%/15%/18%/20%/22%, art. 224 RF Tax Code)
 *  - Mandatory 28-day vacation reserve (28 / 323 ≈ 8.67% per ст. 112, 120 ТК РФ + social contributions)
 *  - Direct monthly overheads: PPE/workwear, tools/consumables, non-taxable shift/accommodation allowances (ст. 217, 422 НК РФ), other
 */

export const MROT_2026_RUB = 27_093;
export const MROT_2025_RUB = 22_440;
export const UNIFIED_CONTRIB_BASE_2026_RUB = 2_979_000;
export const UNIFIED_CONTRIB_BASE_2025_RUB = 2_759_000;
export const VACATION_RESERVE_RATE_2026 = 28 / 323;

export interface SmrLaborCost2026Input {
  netSalaryMonthlyRub: number;
  injuryRatePct?: number;
  includeVacationReserve?: boolean;
  ppeMonthlyRub?: number;
  toolsMonthlyRub?: number;
  shiftAllowanceMonthlyRub?: number;
  otherMonthlyRub?: number;
  shiftHours?: number;
  workDaysPerMonth?: number;
  utilizationFactor?: number;
  crewSize?: number;
}

export interface SmrLaborCost2026Result {
  netSalaryMonthlyRub: number;
  grossSalaryMonthlyRub: number;
  ndflMonthlyRub: number;
  effectiveNdflRatePct: number;
  contributions2026Rub: number;
  contributions2025MspRub: number;
  mspCancellationDeltaMonthlyRub: number;
  vacationReserveMonthlyRub: number;
  directOverheadsMonthlyRub: number;
  totalMonthlyCostPerWorkerRub: number;
  nominalMonthlyHours: number;
  productiveMonthlyHours: number;
  realHourlyCostRub: number;
  realShiftCostRub: number;
  naiveHourlyRateRub: number;
  realVsNaiveMultiplier: number;
  hiddenGapPerHourRub: number;
  crewMonthlyCostRub: number;
  crewMspCancellationDeltaMonthlyRub: number;
  crewMspCancellationDeltaAnnualRub: number;
  taxLoadSharePct: number;
}

function round2(v: number): number {
  return Math.round((Number.isFinite(v) ? v : 0) * 100) / 100;
}

function clamp(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

export function grossUpSalaryNdfl2026(netMonthlyRub: number): {
  grossMonthlyRub: number;
  ndflMonthlyRub: number;
  effectiveNdflRatePct: number;
} {
  const net = Math.max(0, Number.isFinite(netMonthlyRub) ? netMonthlyRub : 0);
  if (net <= 0) {
    return { grossMonthlyRub: 0, ndflMonthlyRub: 0, effectiveNdflRatePct: 13 };
  }
  const b1GrossMax = 200_000;
  const b1NetMax = b1GrossMax * 0.87;
  const b2GrossMax = 5_000_000 / 12;
  const b2NetMax = b1NetMax + (b2GrossMax - b1GrossMax) * 0.85;
  const b3GrossMax = 20_000_000 / 12;
  const b3NetMax = b2NetMax + (b3GrossMax - b2GrossMax) * 0.82;
  const b4GrossMax = 50_000_000 / 12;
  const b4NetMax = b3NetMax + (b4GrossMax - b3GrossMax) * 0.8;

  let gross = 0;
  if (net <= b1NetMax) {
    gross = net / 0.87;
  } else if (net <= b2NetMax) {
    gross = b1GrossMax + (net - b1NetMax) / 0.85;
  } else if (net <= b3NetMax) {
    gross = b2GrossMax + (net - b2NetMax) / 0.82;
  } else if (net <= b4NetMax) {
    gross = b3GrossMax + (net - b3NetMax) / 0.8;
  } else {
    gross = b4GrossMax + (net - b4NetMax) / 0.78;
  }

  const grossRounded = round2(gross);
  const ndfl = round2(grossRounded - net);
  return {
    grossMonthlyRub: grossRounded,
    ndflMonthlyRub: ndfl,
    effectiveNdflRatePct: grossRounded > 0 ? round2((ndfl / grossRounded) * 100) : 13,
  };
}

export function computeSmrLaborCost2026(input: SmrLaborCost2026Input): SmrLaborCost2026Result {
  const netSalaryMonthlyRub = round2(clamp(input.netSalaryMonthlyRub, 0, 5_000_000, 120_000));
  const injuryRatePct = clamp(input.injuryRatePct ?? 0.9, 0, 10, 0.9);
  const includeVacationReserve = input.includeVacationReserve !== false;
  const ppeMonthlyRub = round2(clamp(input.ppeMonthlyRub ?? 3_500, 0, 500_000, 3_500));
  const toolsMonthlyRub = round2(clamp(input.toolsMonthlyRub ?? 4_500, 0, 500_000, 4_500));
  const shiftAllowanceMonthlyRub = round2(clamp(input.shiftAllowanceMonthlyRub ?? 0, 0, 1_000_000, 0));
  const otherMonthlyRub = round2(clamp(input.otherMonthlyRub ?? 2_000, 0, 500_000, 2_000));
  const shiftHours = clamp(input.shiftHours ?? 10, 1, 24, 10);
  const workDaysPerMonth = clamp(input.workDaysPerMonth ?? 26, 1, 31, 26);
  const utilizationFactor = clamp(input.utilizationFactor ?? 0.9, 0.3, 1.0, 0.9);
  const crewSize = Math.round(clamp(input.crewSize ?? 10, 1, 10_000, 10));

  const { grossMonthlyRub, ndflMonthlyRub, effectiveNdflRatePct } =
    grossUpSalaryNdfl2026(netSalaryMonthlyRub);

  const injuryRate = injuryRatePct / 100;
  const injuryRub = grossMonthlyRub * injuryRate;
  const epbMonthly2026 = UNIFIED_CONTRIB_BASE_2026_RUB / 12;
  const base2026 =
    grossMonthlyRub <= epbMonthly2026
      ? grossMonthlyRub * 0.3
      : epbMonthly2026 * 0.3 + (grossMonthlyRub - epbMonthly2026) * 0.151;
  const contributions2026Rub = round2(base2026 + injuryRub);

  const mspThreshold2025 = MROT_2025_RUB * 1.5;
  const epbMonthly2025 = UNIFIED_CONTRIB_BASE_2025_RUB / 12;
  let base2025 = 0;
  if (grossMonthlyRub <= mspThreshold2025) {
    base2025 = grossMonthlyRub * 0.3;
  } else if (grossMonthlyRub <= epbMonthly2025) {
    base2025 = mspThreshold2025 * 0.3 + (grossMonthlyRub - mspThreshold2025) * 0.15;
  } else {
    const epbShare2025 = epbMonthly2025 / grossMonthlyRub;
    base2025 =
      mspThreshold2025 * epbShare2025 * 0.3 +
      mspThreshold2025 * (1 - epbShare2025) * 0.151 +
      (grossMonthlyRub - mspThreshold2025) * 0.15;
  }
  const contributions2025MspRub = round2(base2025 + injuryRub);

  const vacationRate = VACATION_RESERVE_RATE_2026;
  const effContrib2026 =
    grossMonthlyRub > 0 ? contributions2026Rub / grossMonthlyRub : 0.3 + injuryRate;

  const vacBase = includeVacationReserve ? grossMonthlyRub * vacationRate : 0;
  const vacationReserveMonthlyRub = includeVacationReserve ? round2(vacBase * (1 + effContrib2026)) : 0;

  // 12 calendar months of payroll (no 13th-month double-counting via vacation reserve)
  const mspCancellationDeltaMonthlyRub = round2(
    Math.max(0, contributions2026Rub - contributions2025MspRub)
  );

  const directOverheadsMonthlyRub = round2(
    ppeMonthlyRub + toolsMonthlyRub + shiftAllowanceMonthlyRub + otherMonthlyRub
  );
  const totalMonthlyCostPerWorkerRub = round2(
    grossMonthlyRub + contributions2026Rub + vacationReserveMonthlyRub + directOverheadsMonthlyRub
  );

  const nominalMonthlyHours = round2(shiftHours * workDaysPerMonth);
  const productiveMonthlyHours = round2(nominalMonthlyHours * utilizationFactor);
  const realHourlyCostRub =
    productiveMonthlyHours > 0 ? round2(totalMonthlyCostPerWorkerRub / productiveMonthlyHours) : 0;
  const realShiftCostRub = round2(realHourlyCostRub * shiftHours);
  const naiveHourlyRateRub =
    nominalMonthlyHours > 0 ? round2(netSalaryMonthlyRub / nominalMonthlyHours) : 0;
  const realVsNaiveMultiplier =
    naiveHourlyRateRub > 0 ? round2(realHourlyCostRub / naiveHourlyRateRub) : 1;
  const hiddenGapPerHourRub = round2(Math.max(0, realHourlyCostRub - naiveHourlyRateRub));

  const crewMonthlyCostRub = round2(totalMonthlyCostPerWorkerRub * crewSize);
  const crewMspCancellationDeltaMonthlyRub = round2(mspCancellationDeltaMonthlyRub * crewSize);
  const crewMspCancellationDeltaAnnualRub = round2(
    Math.max(0, contributions2026Rub - contributions2025MspRub) * crewSize * 12
  );
  const vacContribOnly = includeVacationReserve ? vacBase * effContrib2026 : 0;
  const taxLoadSharePct =
    totalMonthlyCostPerWorkerRub > 0
      ? round2(((ndflMonthlyRub + contributions2026Rub + vacContribOnly) / totalMonthlyCostPerWorkerRub) * 100)
      : 0;

  return {
    netSalaryMonthlyRub,
    grossSalaryMonthlyRub: grossMonthlyRub,
    ndflMonthlyRub,
    effectiveNdflRatePct,
    contributions2026Rub,
    contributions2025MspRub,
    mspCancellationDeltaMonthlyRub,
    vacationReserveMonthlyRub,
    directOverheadsMonthlyRub,
    totalMonthlyCostPerWorkerRub,
    nominalMonthlyHours,
    productiveMonthlyHours,
    realHourlyCostRub,
    realShiftCostRub,
    naiveHourlyRateRub,
    realVsNaiveMultiplier,
    hiddenGapPerHourRub,
    crewMonthlyCostRub,
    crewMspCancellationDeltaMonthlyRub,
    crewMspCancellationDeltaAnnualRub,
    taxLoadSharePct,
  };
}
