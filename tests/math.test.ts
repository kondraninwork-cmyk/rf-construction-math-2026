import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareSuppliersNdsVsUsn2026,
  EQUILIBRIUM_DISCOUNTS_2026,
  computeStopTorgi2026,
  computeCoefficients421325,
  WINTER_325PR_ZONE_RATES_PCT,
  computePeni44Fz,
  computeDecree1042ContractorFine,
  computeDecree1042NonMonetaryFine,
  computeSmrLaborCost2026,
  grossUpSalaryNdfl2026,
  VACATION_RESERVE_RATE_2026,
} from '../src/index.js';

describe('ndsVsUsn (2026 VAT 22% vs USN 0%/5%/7%)', () => {
  it('computes exact 2026 equilibrium discounts for OSNO 22% buyer', () => {
    assert.equal(EQUILIBRIUM_DISCOUNTS_2026.usn0, 18.03);
    assert.equal(EQUILIBRIUM_DISCOUNTS_2026.usn5, 13.93);
    assert.equal(EQUILIBRIUM_DISCOUNTS_2026.usn7, 12.3);
  });

  it('picks USN 5% at 8.5M over OSNO 22% at 10M and USN 0% at 8.7M for OSNO buyer', () => {
    const res = compareSuppliersNdsVsUsn2026('osno_22', [
      { id: 1, name: 'OSNO 22%', priceRub: 10_000_000, taxRegime: 'osno_22' },
      { id: 2, name: 'USN 0%', priceRub: 8_700_000, taxRegime: 'usn_0' },
      { id: 3, name: 'USN 5%', priceRub: 8_500_000, taxRegime: 'usn_5' },
    ]);
    assert.equal(res.buyerHasVatDeduction, true);
    assert.equal(res.winner.id, 3);
    assert.equal(res.winner.effectiveNetCostRub, 8_095_238.1);
    assert.equal(res.quotes[0]!.deductibleVatRub, 1_803_278.69);
    assert.equal(res.quotes[1]!.deductibleVatRub, 0);
  });

  it('gives zero VAT deduction when buyer is on USN 5%', () => {
    const res = compareSuppliersNdsVsUsn2026('usn_5', [
      { id: 1, name: 'OSNO 22%', priceRub: 10_000_000, taxRegime: 'osno_22' },
      { id: 2, name: 'USN 0%', priceRub: 9_200_000, taxRegime: 'usn_0' },
    ]);
    assert.equal(res.buyerHasVatDeduction, false);
    assert.equal(res.winner.id, 2);
    assert.equal(res.quotes[0]!.deductibleVatRub, 0);
    assert.equal(res.maxSavingsRub, 800_000);
  });

  it('throws on empty quotes array', () => {
    assert.throws(() => compareSuppliersNdsVsUsn2026('osno_22', []));
  });
});

describe('stopTorgi (2026 break-even)', () => {
  it('calculates OSNO 22% / 25% break-even accurately', () => {
    const res = computeStopTorgi2026({
      nmckRub: 68_500_000,
      costRub: 47_000_000,
      taxRegime: 'osno_22',
      targetNetMarginPct: 10,
      discountPct: 0,
    });
    assert.equal(res.breakEvenPriceRub, 57_340_000);
    assert.equal(res.zone, 'safe');
    assert.ok(res.maxSafeDiscountPct > 0 && res.maxSafeDiscountPct < res.breakEvenDiscountPct);
  });

  it('triggers USN 15% minimum 1% tax when margin drops below 6.67%', () => {
    const res = computeStopTorgi2026({
      nmckRub: 10_000_000,
      costRub: 9_600_000,
      taxRegime: 'usn_15',
      targetNetMarginPct: 8,
      discountPct: 0,
    });
    assert.equal(res.minTaxTriggered, true);
    assert.equal(res.incomeOrProfitTaxRub, 100_000); // 1% of 10M
    assert.equal(res.breakEvenPriceRub, 9_696_969.7); // 9.6M / 0.99
  });

  it('includes 5% non-deductible VAT for usn_15_vat_5', () => {
    const res = computeStopTorgi2026({
      nmckRub: 12_000_000,
      costRub: 9_900_000,
      taxRegime: 'usn_15_vat_5',
      discountPct: 0,
    });
    assert.equal(res.vatRatePct, 5);
    assert.equal(res.breakEvenPriceRub, 10_500_000); // (9.9M / 0.99) * 1.05
  });
});

describe('coefficients421325 (421/pr & 325/pr)', () => {
  it('enforces Annex 10 mutual exclusion (cramped + operatingFacility picks max, never multiplies)', () => {
    const res = computeCoefficients421325({
      laborRub: 4_000_000,
      machineryRub: 2_000_000,
      materialsRub: 10_000_000,
      cramped: true,
      operatingFacility: true,
      winterEnabled: false,
    });
    assert.equal(res.annex10MutualExclusionTriggered, true);
    assert.equal(res.effectiveLaborMultiplier, 1.2);
    assert.equal(res.effectiveMachineryMultiplier, 1.2);
    // Materials (10M) are NEVER multiplied: (4M + 2M) * 0.20 = 1,200,000
    assert.equal(res.surcharge421Rub, 1_200_000);
    assert.equal(res.totalAdjustedSmrRub, 17_200_000);
  });

  it('blocks double-counting when alreadyInLsr is true', () => {
    const res = computeCoefficients421325({
      laborRub: 4_000_000,
      machineryRub: 2_000_000,
      materialsRub: 10_000_000,
      operatingFacility: true,
      winterEnabled: true,
      winterTempZone: 6,
      alreadyInLsr: true,
    });
    assert.equal(res.doubleCountGuardTriggered, true);
    assert.equal(res.surcharge421Rub, 0);
    assert.equal(res.surcharge325Rub, 0);
    assert.equal(res.totalAdjustedSmrRub, 16_000_000);
    assert.ok(res.preventedDoubleCountRub > 2_000_000);
    assert.equal(WINTER_325PR_ZONE_RATES_PCT[8], 12.1);
  });

  it('applies regional winterDurationCoeff k (Annex 4 to 325/pr, clamped 0.2..1.5)', () => {
    // Norilsk: VI zone (7.4%) * k=1.5 = 11.1%
    const norilsk = computeCoefficients421325({
      laborRub: 3_000_000,
      machineryRub: 2_000_000,
      materialsRub: 5_000_000,
      winterEnabled: true,
      winterTempZone: 6,
      winterDurationCoeff: 1.5,
    });
    assert.equal(norilsk.winterBaseRatePct, 7.4);
    assert.equal(norilsk.winterDurationCoeff, 1.5);
    assert.equal(norilsk.winterRatePct, 11.1);
    assert.equal(norilsk.surcharge325Rub, 1_110_000);

    // Sevastopol / Sochi: I zone (0.6%) * k=0.2 = 0.12%
    const sevastopol = computeCoefficients421325({
      laborRub: 3_000_000,
      machineryRub: 2_000_000,
      materialsRub: 5_000_000,
      winterEnabled: true,
      winterTempZone: 1,
      winterDurationCoeff: 0.2,
    });
    assert.equal(sevastopol.winterBaseRatePct, 0.6);
    assert.equal(sevastopol.winterDurationCoeff, 0.2);
    assert.equal(sevastopol.winterRatePct, 0.12);
    assert.equal(sevastopol.surcharge325Rub, 12_000);
  });
});

describe('penalties44fz (44-FZ / Decree 1042 / Decree 783 / Art. 333)', () => {
  it('computes 44-FZ contractor penalty 1/300 CBR key rate on uncompleted balance + SMP fine + Decree 783 full write-off', () => {
    const res = computePeni44Fz({
      mode: '44fz_contractor',
      contractPriceRub: 25_000_000,
      executedAmountRub: 15_000_000,
      delayDays: 18,
      cbrKeyRatePct: 16,
      includeFixedFine: true,
      isSmpContract: true,
    });
    assert.equal(res.penaltyBaseRub, 10_000_000);
    assert.equal(res.penaltyRub, 96_000);
    assert.equal(res.fixedFineRub, 5_000);
    assert.equal(res.totalSanctionsRub, 101_000);
    assert.equal(res.decree783Status, 'full_write_off');
  });

  it('computes non-SMP Decree 1042 fine bands accurately', () => {
    assert.equal(computeDecree1042ContractorFine(2_000_000, false).fineRub, 200_000); // 10%
    assert.equal(computeDecree1042ContractorFine(20_000_000, false).fineRub, 1_000_000); // 5%
    assert.equal(computeDecree1042ContractorFine(80_000_000, false).fineRub, 800_000); // 1%
    assert.equal(computeDecree1042ContractorFine(50_000, true).fineRub, 1_000); // SMP min floor
  });

  it('flags Art. 333 Civil Code reduction risk and applies cap in commercial mode', () => {
    const res = computePeni44Fz({
      mode: 'commercial',
      contractPriceRub: 10_000_000,
      executedAmountRub: 0,
      delayDays: 30,
      cbrKeyRatePct: 16,
      commercialDailyRatePct: 0.5,
      commercialBaseMode: 'full',
      commercialCapPct: 10,
    });
    assert.equal(res.rawPenaltyRub, 1_500_000);
    assert.equal(res.penaltyRub, 1_000_000); // capped at 10%
    assert.equal(res.capApplied, true);
    assert.equal(res.art333ReductionLikely, true); // 182.5% >> 32%
  });

  it('defaults to zero fixed fine for pure delay at 14% CBR rate and supports p. 6 non-monetary fines', () => {
    const pureDelay = computePeni44Fz({
      mode: '44fz_contractor',
      contractPriceRub: 25_000_000,
      executedAmountRub: 15_000_000,
      delayDays: 18,
      cbrKeyRatePct: 14,
    });
    assert.equal(pureDelay.penaltyRub, 84_000);
    assert.equal(pureDelay.fixedFineRub, 0);
    assert.equal(pureDelay.totalSanctionsRub, 84_000);

    assert.equal(computeDecree1042NonMonetaryFine(2_000_000).fineRub, 1_000);
    assert.equal(computeDecree1042NonMonetaryFine(25_000_000).fineRub, 5_000);
    assert.equal(computeDecree1042NonMonetaryFine(80_000_000).fineRub, 10_000);
    assert.equal(computeDecree1042NonMonetaryFine(150_000_000).fineRub, 100_000);

    const nonMon = computePeni44Fz({
      mode: '44fz_contractor',
      contractPriceRub: 80_000_000,
      executedAmountRub: 60_000_000,
      delayDays: 10,
      cbrKeyRatePct: 14,
      fixedFineMode: 'non_monetary',
    });
    assert.equal(nonMon.fixedFineRub, 10_000);
  });

  it('does NOT flag Art. 333 reduction when contractual cap already keeps penalty below 2x CBR benchmark', () => {
    const res = computePeni44Fz({
      mode: 'commercial',
      contractPriceRub: 10_000_000,
      executedAmountRub: 0,
      delayDays: 60,
      cbrKeyRatePct: 16,
      commercialDailyRatePct: 0.5,
      commercialBaseMode: 'full',
      commercialCapPct: 2, // capped at 200,000 < 2x CBR benchmark (526,027.40)
    });
    assert.equal(res.capApplied, true);
    assert.equal(res.penaltyRub, 200_000);
    assert.equal(res.art333ReductionLikely, false);
  });
});

describe('smrLaborCost2026 (OKVED 41-43 30% MSP reform & progressive NDFL)', () => {
  it('grosses up net salary accurately across all 5 2026 NDFL brackets (13%/15%/18%/20%/22%)', () => {
    const b1 = grossUpSalaryNdfl2026(87_000);
    assert.equal(b1.grossMonthlyRub, 100_000);
    assert.equal(b1.ndflMonthlyRub, 13_000);
    assert.equal(b1.effectiveNdflRatePct, 13);

    const b2 = grossUpSalaryNdfl2026(216_500); // 174,000 + 42,500 (= 50,000 * 0.85)
    assert.equal(b2.grossMonthlyRub, 250_000);
    assert.equal(b2.ndflMonthlyRub, 33_500);

    // Bracket 4 (20% for 20M–50M/yr): 2.5M/mo net -> 3,062,708.33 gross
    const b4 = grossUpSalaryNdfl2026(2_500_000);
    assert.equal(b4.grossMonthlyRub, 3_062_708.33);
    assert.ok(b4.effectiveNdflRatePct > 18);

    // Bracket 5 (22% above 50M/yr): 4.5M/mo net -> > 5.5M gross
    const b5 = grossUpSalaryNdfl2026(4_500_000);
    assert.ok(b5.grossMonthlyRub > 5_590_000);
    assert.ok(b5.effectiveNdflRatePct > 19.5);
  });

  it('computes 2026 30% contributions and positive delta vs 2025 MSP 15% tariff without 13-month double-counting', () => {
    const res = computeSmrLaborCost2026({
      netSalaryMonthlyRub: 120_000,
      injuryRatePct: 0.9,
      includeVacationReserve: true,
      ppeMonthlyRub: 3_500,
      toolsMonthlyRub: 4_500,
      shiftAllowanceMonthlyRub: 0,
      otherMonthlyRub: 2_000,
      shiftHours: 10,
      workDaysPerMonth: 22,
      utilizationFactor: 0.9,
      crewSize: 10,
    });
    assert.ok(res.contributions2026Rub > res.contributions2025MspRub);
    // Exact 12-month payroll delta: 15,640.66 RUB/mo (no 13th-month double count via vacation reserve)
    assert.equal(res.mspCancellationDeltaMonthlyRub, Math.round((res.contributions2026Rub - res.contributions2025MspRub) * 100) / 100);
    assert.ok(res.mspCancellationDeltaMonthlyRub > 15_600 && res.mspCancellationDeltaMonthlyRub < 15_700);
    assert.equal(
      res.crewMspCancellationDeltaAnnualRub,
      Math.round((res.contributions2026Rub - res.contributions2025MspRub) * 10 * 12 * 100) / 100
    );
    assert.ok(Math.abs(VACATION_RESERVE_RATE_2026 - 28 / 323) < 1e-12);
    assert.ok(res.realHourlyCostRub > res.naiveHourlyRateRub * 1.5);
    assert.equal(res.crewMonthlyCostRub, Math.round(res.totalMonthlyCostPerWorkerRub * 10 * 100) / 100);

    // High salary above 2025 & 2026 ЕПБ caps 2025 MSP 1.5xMROT slice cleanly
    const highSal = computeSmrLaborCost2026({
      netSalaryMonthlyRub: 300_000,
      injuryRatePct: 0.9,
      crewSize: 1,
    });
    assert.ok(highSal.contributions2026Rub > highSal.contributions2025MspRub);
  });

  it('handles zero salary safely without NaN', () => {
    const res = computeSmrLaborCost2026({
      netSalaryMonthlyRub: 0,
      ppeMonthlyRub: 0,
      toolsMonthlyRub: 0,
      shiftAllowanceMonthlyRub: 0,
      otherMonthlyRub: 0,
    });
    assert.equal(res.realHourlyCostRub, 0);
    assert.equal(res.taxLoadSharePct, 0);
  });
});
