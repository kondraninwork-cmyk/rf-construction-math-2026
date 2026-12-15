/**
 * 2026 RF Supplier Tax Comparison: OSNO (VAT 22%) vs USN (0% / 5% / 7%).
 * Pure zero-dependency implementation aligned with RF Tax Code 2026 (art. 164 p. 8, art. 170 p. 2).
 */

export type BuyerTaxRegime = 'osno_22' | 'usn_0' | 'usn_5' | 'usn_7';
export type SupplierTaxRegime = 'osno_22' | 'usn_0' | 'usn_5' | 'usn_7';

export interface SupplierQuoteInput {
  id: string | number;
  name: string;
  /** Material / work price including supplier's VAT (if any), RUB */
  priceRub: number;
  /** Logistics / delivery cost, RUB */
  deliveryRub?: number;
  /** True when delivery is invoiced separately without VAT */
  deliveryNoVat?: boolean;
  taxRegime: SupplierTaxRegime;
}

export interface EvaluatedSupplierQuote extends SupplierQuoteInput {
  deliveryRub: number;
  deliveryNoVat: boolean;
  supplierVatRatePct: number;
  grossTotalRub: number;
  deductibleVatRub: number;
  vatLossVsOsnoRub: number;
  effectiveNetCostRub: number;
  deltaVsWinnerRub: number;
  deltaVsWinnerPct: number;
  parityGrossTotalRub: number | null;
  isWinner: boolean;
}

export interface SupplierComparisonResult {
  buyerRegime: BuyerTaxRegime;
  buyerHasVatDeduction: boolean;
  quotes: EvaluatedSupplierQuote[];
  winner: EvaluatedSupplierQuote;
  worst: EvaluatedSupplierQuote;
  maxSavingsRub: number;
  equilibriumDiscountsPct: {
    usn0: number;
    usn5: number;
    usn7: number;
  };
}

export const SUPPLIER_VAT_RATE_2026: Readonly<Record<SupplierTaxRegime, number>> = {
  osno_22: 22,
  usn_0: 0,
  usn_5: 5,
  usn_7: 7,
};

/**
 * Minimum supplier discount (%) required for a non-OSNO supplier to beat an OSNO 22% supplier
 * when the buyer is on OSNO (22% VAT with input deduction):
 *   discount = 1 - (1 + supplierVatRate) / 1.22
 */
export const EQUILIBRIUM_DISCOUNTS_2026 = {
  usn0: Math.round((1 - 1 / 1.22) * 10_000) / 100, // 18.03%
  usn5: Math.round((1 - 1.05 / 1.22) * 10_000) / 100, // 13.93%
  usn7: Math.round((1 - 1.07 / 1.22) * 10_000) / 100, // 12.30%
} as const;

function round2(v: number): number {
  return Math.round((Number.isFinite(v) ? v : 0) * 100) / 100;
}

export function compareSuppliersNdsVsUsn2026(
  buyerRegime: BuyerTaxRegime,
  rawQuotes: readonly SupplierQuoteInput[]
): SupplierComparisonResult {
  if (rawQuotes.length === 0) {
    throw new Error('At least one supplier quote is required');
  }

  const buyerHasVatDeduction = buyerRegime === 'osno_22';

  const evaluatedBase = rawQuotes.map((q) => {
    const priceRub = Math.max(0, Number.isFinite(q.priceRub) ? q.priceRub : 0);
    const deliveryRub = Math.max(0, Number.isFinite(q.deliveryRub ?? 0) ? (q.deliveryRub ?? 0) : 0);
    const deliveryNoVat = Boolean(q.deliveryNoVat);
    const grossTotalRub = round2(priceRub + deliveryRub);
    const supplierVatRatePct = SUPPLIER_VAT_RATE_2026[q.taxRegime] ?? 0;
    const vatBaseRub = deliveryNoVat ? priceRub : grossTotalRub;

    let deductibleVatRub = 0;
    let vatLossVsOsnoRub = 0;
    if (buyerHasVatDeduction) {
      deductibleVatRub =
        supplierVatRatePct > 0
          ? round2((vatBaseRub * supplierVatRatePct) / (100 + supplierVatRatePct))
          : 0;
      const fullOsnoVat = round2((vatBaseRub * 22) / 122);
      vatLossVsOsnoRub = round2(Math.max(0, fullOsnoVat - deductibleVatRub));
    }

    const effectiveNetCostRub = round2(grossTotalRub - deductibleVatRub);
    return {
      ...q,
      priceRub,
      deliveryRub,
      deliveryNoVat,
      supplierVatRatePct,
      grossTotalRub,
      deductibleVatRub,
      vatLossVsOsnoRub,
      effectiveNetCostRub,
    };
  });

  let minEff = Infinity;
  let maxEff = -Infinity;
  for (const item of evaluatedBase) {
    if (item.effectiveNetCostRub < minEff) minEff = item.effectiveNetCostRub;
    if (item.effectiveNetCostRub > maxEff) maxEff = item.effectiveNetCostRub;
  }

  let winnerAssigned = false;
  const quotes: EvaluatedSupplierQuote[] = evaluatedBase.map((item) => {
    const isWinner = !winnerAssigned && Math.abs(item.effectiveNetCostRub - minEff) < 0.01;
    if (isWinner) winnerAssigned = true;
    const deltaVsWinnerRub = round2(item.effectiveNetCostRub - minEff);
    const deltaVsWinnerPct = minEff > 0 ? round2((deltaVsWinnerRub / minEff) * 100) : 0;

    let parityGrossTotalRub: number | null = null;
    if (!isWinner) {
      if (item.deliveryNoVat && item.deliveryRub > 0 && minEff <= item.deliveryRub) {
        parityGrossTotalRub = null;
      } else if (!buyerHasVatDeduction) {
        parityGrossTotalRub = round2(minEff);
      } else {
        const vatMult = 1 + item.supplierVatRatePct / 100;
        parityGrossTotalRub =
          item.deliveryNoVat && item.deliveryRub > 0
            ? round2((minEff - item.deliveryRub) * vatMult + item.deliveryRub)
            : round2(minEff * vatMult);
      }
    }

    return {
      ...item,
      deltaVsWinnerRub,
      deltaVsWinnerPct,
      parityGrossTotalRub,
      isWinner,
    };
  });

  const winner = quotes.find((q) => q.isWinner) ?? quotes[0]!;
  const worst = quotes.reduce(
    (acc, cur) => (cur.effectiveNetCostRub > acc.effectiveNetCostRub ? cur : acc),
    quotes[0]!
  );

  return {
    buyerRegime,
    buyerHasVatDeduction,
    quotes,
    winner,
    worst,
    maxSavingsRub: round2(Math.max(0, maxEff - minEff)),
    equilibriumDiscountsPct: { ...EQUILIBRIUM_DISCOUNTS_2026 },
  };
}
