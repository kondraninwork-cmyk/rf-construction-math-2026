/**
 * Stop-Torgi ("Стоп-торги") 2026 RF Construction Tender Break-Even & Re-Bidding Calculator.
 * Supports all 7 2026 RF tax regimes:
 *  - OSNO (VAT 22% + Profit Tax 25%)
 *  - USN Income 6% (0% / 5% / 7% special VAT)
 *  - USN Income-Expenses 15% with 1% minimum tax (art. 346.18 p. 6 RF Tax Code) (0% / 5% / 7% special VAT)
 */

export type StopTorgiTaxRegime =
  | 'osno_22'
  | 'usn_6'
  | 'usn_15'
  | 'usn_6_vat_5'
  | 'usn_15_vat_5'
  | 'usn_6_vat_7'
  | 'usn_15_vat_7';

export interface StopTorgiInput {
  /** Initial maximum contract price (НМЦК) including VAT (if applicable), RUB */
  nmckRub: number;
  /** Direct + overhead cost: excl. VAT for OSNO, full cost incl. supplier VAT for USN */
  costRub: number;
  taxRegime: StopTorgiTaxRegime;
  /** Target net margin (% of revenue excl. VAT), e.g. 10 */
  targetNetMarginPct?: number;
  /** Current discount step from NMCK (%), e.g. 8 */
  discountPct?: number;
}

export interface StopTorgiResult {
  taxRegime: StopTorgiTaxRegime;
  vatRatePct: number;
  nmckRub: number;
  costRub: number;
  discountPct: number;
  bidPriceRub: number;
  revenueExclVatRub: number;
  outgoingVatRub: number;
  incomeOrProfitTaxRub: number;
  minTaxTriggered: boolean;
  netProfitRub: number;
  netMarginPct: number;
  /** Minimum contract price (incl. VAT) with zero net profit */
  breakEvenPriceRub: number;
  /** Maximum discount from NMCK (%) before entering a loss */
  breakEvenDiscountPct: number;
  /** Minimum contract price (incl. VAT) preserving targetNetMarginPct */
  safeTargetPriceRub: number;
  /** Maximum safe discount from NMCK (%) preserving targetNetMarginPct */
  maxSafeDiscountPct: number;
  zone: 'safe' | 'warning' | 'danger';
}

function round2(v: number): number {
  return Math.round((Number.isFinite(v) ? v : 0) * 100) / 100;
}

function getRegimeMeta(regime: StopTorgiTaxRegime): {
  kind: 'osno' | 'usn6' | 'usn15';
  vatRatePct: number;
} {
  switch (regime) {
    case 'osno_22':
      return { kind: 'osno', vatRatePct: 22 };
    case 'usn_6':
      return { kind: 'usn6', vatRatePct: 0 };
    case 'usn_15':
      return { kind: 'usn15', vatRatePct: 0 };
    case 'usn_6_vat_5':
      return { kind: 'usn6', vatRatePct: 5 };
    case 'usn_15_vat_5':
      return { kind: 'usn15', vatRatePct: 5 };
    case 'usn_6_vat_7':
      return { kind: 'usn6', vatRatePct: 7 };
    case 'usn_15_vat_7':
      return { kind: 'usn15', vatRatePct: 7 };
  }
}

export function computeStopTorgi2026(input: StopTorgiInput): StopTorgiResult {
  const nmckRub = round2(Math.max(0, Number.isFinite(input.nmckRub) ? input.nmckRub : 0));
  const costRub = round2(Math.max(0, Number.isFinite(input.costRub) ? input.costRub : 0));
  const targetNetMarginPct = Math.min(
    80,
    Math.max(0, Number.isFinite(input.targetNetMarginPct ?? 10) ? (input.targetNetMarginPct ?? 10) : 10)
  );
  const discountPct = Math.min(
    99,
    Math.max(0, Number.isFinite(input.discountPct ?? 0) ? (input.discountPct ?? 0) : 0)
  );

  const meta = getRegimeMeta(input.taxRegime);
  const vatMult = 1 + meta.vatRatePct / 100;
  const bidPriceRub = round2(nmckRub * (1 - discountPct / 100));
  const revenueExclVatRub = round2(bidPriceRub / vatMult);
  const outgoingVatRub = round2(bidPriceRub - revenueExclVatRub);

  let incomeOrProfitTaxRub = 0;
  let minTaxTriggered = false;
  let breakEvenRevExclVat = 0;
  let safeRevExclVat = 0;
  const m = targetNetMarginPct / 100;

  if (meta.kind === 'osno') {
    const preTax = revenueExclVatRub - costRub;
    incomeOrProfitTaxRub = preTax > 0 ? round2(preTax * 0.25) : 0;
    breakEvenRevExclVat = costRub;
    // (R - C) * 0.75 = m * R  =>  R * (0.75 - m) = 0.75 * C
    const denom = 0.75 - m;
    safeRevExclVat = denom > 0.001 ? (0.75 * costRub) / denom : Infinity;
  } else if (meta.kind === 'usn6') {
    incomeOrProfitTaxRub = round2(revenueExclVatRub * 0.06);
    breakEvenRevExclVat = costRub / 0.94;
    // R * 0.94 - C = m * R  =>  R * (0.94 - m) = C
    const denom = 0.94 - m;
    safeRevExclVat = denom > 0.001 ? costRub / denom : Infinity;
  } else {
    // USN 15% with 1% minimum tax (art. 346.18 p. 6 RF Tax Code)
    const standardTax = Math.max(0, revenueExclVatRub - costRub) * 0.15;
    const minTax = revenueExclVatRub * 0.01;
    if (minTax >= standardTax && revenueExclVatRub > 0) {
      incomeOrProfitTaxRub = round2(minTax);
      minTaxTriggered = true;
    } else {
      incomeOrProfitTaxRub = round2(standardTax);
    }
    breakEvenRevExclVat = costRub / 0.99;
    // Check both regimes for safeRevExclVat and pick the exact consistent solution:
    // If standard 15% applies: 0.85 * (R - C) = m * R => R = 0.85 * C / (0.85 - m)
    // If min 1% applies: 0.99 * R - C = m * R => R = C / (0.99 - m)
    const rStd = 0.85 - m > 0.001 ? (0.85 * costRub) / (0.85 - m) : Infinity;
    const rMin = 0.99 - m > 0.001 ? costRub / (0.99 - m) : Infinity;
    safeRevExclVat = Math.max(rStd, rMin);
  }

  const netProfitRub = round2(revenueExclVatRub - costRub - incomeOrProfitTaxRub);
  const netMarginPct = revenueExclVatRub > 0 ? round2((netProfitRub / revenueExclVatRub) * 100) : 0;

  const breakEvenPriceRub = round2(breakEvenRevExclVat * vatMult);
  const breakEvenDiscountPct =
    nmckRub > 0 ? round2(((nmckRub - breakEvenPriceRub) / nmckRub) * 100) : 0;

  const safeTargetPriceRub = Number.isFinite(safeRevExclVat)
    ? round2(safeRevExclVat * vatMult)
    : Infinity;
  const maxSafeDiscountPct =
    nmckRub > 0 && Number.isFinite(safeTargetPriceRub)
      ? round2(((nmckRub - safeTargetPriceRub) / nmckRub) * 100)
      : -100;

  let zone: 'safe' | 'warning' | 'danger' = 'safe';
  if (netProfitRub <= 0) {
    zone = 'danger';
  } else if (netMarginPct < targetNetMarginPct) {
    zone = 'warning';
  }

  return {
    taxRegime: input.taxRegime,
    vatRatePct: meta.vatRatePct,
    nmckRub,
    costRub,
    discountPct,
    bidPriceRub,
    revenueExclVatRub,
    outgoingVatRub,
    incomeOrProfitTaxRub,
    minTaxTriggered,
    netProfitRub,
    netMarginPct,
    breakEvenPriceRub,
    breakEvenDiscountPct,
    safeTargetPriceRub,
    maxSafeDiscountPct,
    zone,
  };
}
