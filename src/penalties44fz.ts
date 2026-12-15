/**
 * 2026 RF Construction Contract Penalties & Fines Calculator:
 * - 44-FZ art. 34 p. 7 (contractor delay: 1/300 CBR key rate on uncompleted balance; price incl. VAT)
 * - 44-FZ art. 34 p. 5 (customer payment delay: 1/300 CBR key rate on unpaid balance)
 * - Gov. Decree № 1042 (p. 3–4 cost-based contractor fines, p. 6 non-monetary fines 1k/5k/10k/100k RUB)
 * - Gov. Decree № 783 (automatic 100% write-off <= 5% and 50% write-off 5%–20% on total contract sanctions upon full execution; not applicable to GOZ 275-FZ, 223-FZ, or FKR Gov. Decree № 615)
 * - 223-FZ / Commercial ГК РФ art. 333 assessment (п. 73–77 ПП ВС РФ № 7; 2× CBR key rate benchmark per п. 2 ПП ВАС РФ № 81)
 */

export type PeniCalculationMode = '44fz_contractor' | '44fz_customer' | 'commercial';
export type Decree1042FineMode = 'none' | 'cost' | 'non_monetary';

export type Decree783WriteOffStatus =
  | 'not_applicable'
  | 'full_write_off'
  | 'half_write_off'
  | 'no_write_off';

export interface Peni44FzInput {
  mode: PeniCalculationMode;
  contractPriceRub: number;
  executedAmountRub?: number;
  delayDays: number;
  /** Central Bank of Russia key rate (%) — e.g. 14.0 (as of Dec 2026) */
  cbrKeyRatePct: number;
  isSmpContract?: boolean;
  /**
   * Backward-compatible boolean flag: true selects cost-based contractor fine (п. 3–4 ПП РФ № 1042)
   * when `fixedFineMode` is omitted. Defaults to false because pure delay accrues ONLY пени (ч. 6–8 ст. 34 44-ФЗ).
   */
  includeFixedFine?: boolean;
  /** Explicit Gov. Decree № 1042 fine selector: 'none' | 'cost' (п. 3–4) | 'non_monetary' (п. 6) */
  fixedFineMode?: Decree1042FineMode;
  commercialDailyRatePct?: number;
  commercialBaseMode?: 'remaining' | 'full';
  commercialCapPct?: number;
}

export interface Peni44FzResult {
  mode: PeniCalculationMode;
  contractPriceRub: number;
  executedAmountRub: number;
  penaltyBaseRub: number;
  delayDays: number;
  cbrKeyRatePct: number;
  effectiveDailyRatePct: number;
  annualizedRatePct: number;
  dailyPenaltyRub: number;
  rawPenaltyRub: number;
  penaltyRub: number;
  capApplied: boolean;
  fixedFineRub: number;
  fixedFineRuleLabel: string;
  totalSanctionsRub: number;
  shareOfContractPct: number;
  decree783Status: Decree783WriteOffStatus;
  doubleCbrAnnualRatePct: number;
  art333ReductionLikely: boolean;
  art333BenchmarkPenaltyRub: number;
}

function round2(v: number): number {
  return Math.round((Number.isFinite(v) ? v : 0) * 100) / 100;
}

function clamp(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

export function computeDecree1042ContractorFine(
  contractPriceRub: number,
  isSmpContract: boolean
): { fineRub: number; ruleLabel: string } {
  const price = Math.max(0, Number.isFinite(contractPriceRub) ? contractPriceRub : 0);
  if (price <= 0) {
    return { fineRub: 0, ruleLabel: 'Zero contract price' };
  }
  if (isSmpContract) {
    return {
      fineRub: round2(Math.min(5_000, Math.max(1_000, price * 0.01))),
      ruleLabel: 'п. 4 ПП РФ № 1042 (СМП/СОНО): 1%, от 1 000 до 5 000 ₽',
    };
  }
  let pct = 0.1;
  if (price <= 3_000_000) pct = 10;
  else if (price <= 50_000_000) pct = 5;
  else if (price <= 100_000_000) pct = 1;
  else if (price <= 500_000_000) pct = 0.5;
  else if (price <= 1_000_000_000) pct = 0.4;
  else if (price <= 2_000_000_000) pct = 0.3;
  else if (price <= 5_000_000_000) pct = 0.25;
  else if (price <= 10_000_000_000) pct = 0.2;

  return {
    fineRub: round2(price * (pct / 100)),
    ruleLabel: `п. 3 ПП РФ № 1042 (${pct}%)`,
  };
}

export function computeDecree1042NonMonetaryFine(
  contractPriceRub: number
): { fineRub: number; ruleLabel: string } {
  const price = Math.max(0, Number.isFinite(contractPriceRub) ? contractPriceRub : 0);
  if (price <= 0) {
    return { fineRub: 0, ruleLabel: 'Zero contract price' };
  }
  if (price <= 3_000_000) {
    return { fineRub: 1_000, ruleLabel: 'п. 6 ПП РФ № 1042 (нестоимостное нарушение, до 3 млн ₽ — 1 000 ₽)' };
  }
  if (price <= 50_000_000) {
    return { fineRub: 5_000, ruleLabel: 'п. 6 ПП РФ № 1042 (нестоимостное нарушение, 3–50 млн ₽ — 5 000 ₽)' };
  }
  if (price <= 100_000_000) {
    return { fineRub: 10_000, ruleLabel: 'п. 6 ПП РФ № 1042 (нестоимостное нарушение, 50–100 млн ₽ — 10 000 ₽)' };
  }
  return { fineRub: 100_000, ruleLabel: 'п. 6 ПП РФ № 1042 (нестоимостное нарушение, свыше 100 млн ₽ — 100 000 ₽)' };
}

export function computePeni44Fz(input: Peni44FzInput): Peni44FzResult {
  const mode: PeniCalculationMode =
    input.mode === '44fz_customer' || input.mode === 'commercial'
      ? input.mode
      : '44fz_contractor';

  const contractPriceRub = round2(clamp(input.contractPriceRub, 0, 100_000_000_000, 0));
  const executedAmountRub = round2(clamp(input.executedAmountRub ?? 0, 0, contractPriceRub, 0));
  const delayDays = Math.round(clamp(input.delayDays, 0, 3_650, 0));
  const cbrKeyRatePct = round2(clamp(input.cbrKeyRatePct, 0, 100, 14));
  const isSmpContract = Boolean(input.isSmpContract);
  const resolvedFineMode: Decree1042FineMode =
    input.fixedFineMode === 'cost' || input.fixedFineMode === 'non_monetary' || input.fixedFineMode === 'none'
      ? input.fixedFineMode
      : input.includeFixedFine
        ? 'cost'
        : 'none';
  const commercialDailyRatePct = clamp(input.commercialDailyRatePct ?? 0.1, 0, 10, 0.1);
  const commercialBaseMode = input.commercialBaseMode === 'full' ? 'full' : 'remaining';
  const commercialCapPct = clamp(input.commercialCapPct ?? 10, 0, 100, 10);

  let penaltyBaseRub = 0;
  let effectiveDailyRatePct = 0;
  let rawPenaltyRub = 0;
  let penaltyRub = 0;
  let capApplied = false;
  let fixedFineRub = 0;
  let fixedFineRuleLabel = 'Не применяется';

  if (mode === '44fz_contractor') {
    penaltyBaseRub = round2(Math.max(0, contractPriceRub - executedAmountRub));
    effectiveDailyRatePct = cbrKeyRatePct / 300;
    rawPenaltyRub = round2(penaltyBaseRub * (cbrKeyRatePct / 100) * (1 / 300) * delayDays);
    penaltyRub = rawPenaltyRub;
    if (resolvedFineMode === 'cost' && contractPriceRub > 0) {
      const fine = computeDecree1042ContractorFine(contractPriceRub, isSmpContract);
      fixedFineRub = fine.fineRub;
      fixedFineRuleLabel = fine.ruleLabel;
    } else if (resolvedFineMode === 'non_monetary' && contractPriceRub > 0) {
      const fine = computeDecree1042NonMonetaryFine(contractPriceRub);
      fixedFineRub = fine.fineRub;
      fixedFineRuleLabel = fine.ruleLabel;
    } else {
      fixedFineRuleLabel = 'Не начисляется (за чистую просрочку по ч. 6–8 ст. 34 44-ФЗ взимается только пеня)';
    }
  } else if (mode === '44fz_customer') {
    penaltyBaseRub = round2(Math.max(0, contractPriceRub - executedAmountRub));
    effectiveDailyRatePct = cbrKeyRatePct / 300;
    rawPenaltyRub = round2(penaltyBaseRub * (cbrKeyRatePct / 100) * (1 / 300) * delayDays);
    penaltyRub = rawPenaltyRub;
    fixedFineRuleLabel = 'п. 9 ПП РФ № 1042 (1 000 – 100 000 ₽)';
  } else {
    penaltyBaseRub =
      commercialBaseMode === 'full'
        ? contractPriceRub
        : round2(Math.max(0, contractPriceRub - executedAmountRub));
    effectiveDailyRatePct = commercialDailyRatePct;
    rawPenaltyRub = round2(penaltyBaseRub * (commercialDailyRatePct / 100) * delayDays);
    if (commercialCapPct > 0 && contractPriceRub > 0) {
      const capRub = round2(contractPriceRub * (commercialCapPct / 100));
      if (rawPenaltyRub > capRub) {
        penaltyRub = capRub;
        capApplied = true;
      } else {
        penaltyRub = rawPenaltyRub;
      }
    } else {
      penaltyRub = rawPenaltyRub;
    }
    fixedFineRuleLabel = 'По условиям коммерческого договора (ст. 330 ГК РФ)';
  }

  const dailyPenaltyRub =
    delayDays > 0 ? round2(rawPenaltyRub / delayDays) : round2(penaltyBaseRub * (effectiveDailyRatePct / 100));
  const annualizedRatePct = round2(effectiveDailyRatePct * 365);
  const totalSanctionsRub = round2(penaltyRub + fixedFineRub);
  const shareOfContractPct =
    contractPriceRub > 0 ? round2((totalSanctionsRub / contractPriceRub) * 100) : 0;

  let decree783Status: Decree783WriteOffStatus = 'not_applicable';
  if (mode === '44fz_contractor' && totalSanctionsRub > 0 && contractPriceRub > 0) {
    if (shareOfContractPct <= 5) decree783Status = 'full_write_off';
    else if (shareOfContractPct <= 20) decree783Status = 'half_write_off';
    else decree783Status = 'no_write_off';
  }

  const doubleCbrAnnualRatePct = round2(cbrKeyRatePct * 2);
  const art333BenchmarkPenaltyRub = round2(
    penaltyBaseRub * ((doubleCbrAnnualRatePct / 100) / 365) * delayDays
  );
  const art333ReductionLikely =
    mode === 'commercial' &&
    delayDays > 0 &&
    penaltyBaseRub > 0 &&
    annualizedRatePct > doubleCbrAnnualRatePct &&
    penaltyRub > art333BenchmarkPenaltyRub;

  return {
    mode,
    contractPriceRub,
    executedAmountRub,
    penaltyBaseRub,
    delayDays,
    cbrKeyRatePct,
    effectiveDailyRatePct: Math.round(effectiveDailyRatePct * 10_000) / 10_000,
    annualizedRatePct,
    dailyPenaltyRub,
    rawPenaltyRub,
    penaltyRub,
    capApplied,
    fixedFineRub,
    fixedFineRuleLabel,
    totalSanctionsRub,
    shareOfContractPct,
    decree783Status,
    doubleCbrAnnualRatePct,
    art333ReductionLikely,
    art333BenchmarkPenaltyRub,
  };
}
