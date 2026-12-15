/**
 * RF Ministry of Construction Orders № 421/пр & № 325/пр Coefficients Calculator
 * with Annex 10 mutual-exclusion rule, zero-multiplier on materials, and LSR double-counting guard.
 */

export type WinterTempZone = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/**
 * Order № 325/пр (Приказ Минстроя РФ от 25.05.2021 № 325/пр, в ред. от 30.03.2026)
 * industrial / infrastructure benchmark winter surcharge rates (% of SMR total, Приложение № 1;
 * residential range is 0.3%–7.3%; territorial zones I–VIII and duration factor k are in Приложение № 4).
 */
export const WINTER_325PR_ZONE_RATES_PCT: Readonly<Record<WinterTempZone, number>> = {
  1: 0.6,
  2: 1.5,
  3: 2.4,
  4: 3.6,
  5: 5.2,
  6: 7.4,
  7: 9.8,
  8: 12.1,
};

export const DEFAULT_COMBINED_CAP = 1.5;

export interface Coefficients421325Input {
  /** Labor payroll base (ОЗП), RUB */
  laborRub: number;
  /** Construction machinery base (ЭМ), RUB */
  machineryRub: number;
  /** Materials & equipment base (МТР), RUB — NEVER multiplied by 421/пр site factors */
  materialsRub: number;
  /** Annex 10: Cramped site conditions (applies to ОЗП + ЭМ, mutually exclusive with operatingFacility) */
  cramped?: boolean;
  crampedMultiplier?: number;
  /** Annex 10: Operating industrial facility without shutdown (applies to ОЗП + ЭМ, mutually exclusive with cramped) */
  operatingFacility?: boolean;
  operatingFacilityMultiplier?: number;
  /** Work at height > 5m (commercial contractor labor multiplier) */
  height?: boolean;
  heightMultiplier?: number;
  /** Shift / remote site method (labor multiplier) */
  shiftRemote?: boolean;
  shiftRemoteMultiplier?: number;
  /** Far North district/northern factor (labor multiplier) */
  farNorth?: boolean;
  farNorthMultiplier?: number;
  /** Order № 325/пр winter surcharge enabled */
  winterEnabled?: boolean;
  /** RF temperature zone (1..8) */
  winterTempZone?: WinterTempZone;
  /** Regional winter duration adjustment factor k from Приложение № 4 to Order 325/pr (0.2..1.5, default 1.0) */
  winterDurationCoeff?: number;
  /** True when coefficients are already embedded inside customer's LSR (triggers double-counting guard) */
  alreadyInLsr?: boolean;
  /** Optional combined safety cap (defaults to 1.50; set 0 to disable) */
  maxCombinedCap?: number;
}

export interface Coefficients421325Result {
  baseSmrRub: number;
  effectiveLaborMultiplier: number;
  effectiveMachineryMultiplier: number;
  annex10MutualExclusionTriggered: boolean;
  capTriggered: boolean;
  doubleCountGuardTriggered: boolean;
  preventedDoubleCountRub: number;
  surcharge421Rub: number;
  winterBaseRatePct: number;
  winterDurationCoeff: number;
  winterRatePct: number;
  surcharge325Rub: number;
  totalAdjustedSmrRub: number;
  totalDeltaRub: number;
  totalDeltaPct: number;
}

function round2(v: number): number {
  return Math.round((Number.isFinite(v) ? v : 0) * 100) / 100;
}

function round4(v: number): number {
  return Math.round((Number.isFinite(v) ? v : 1) * 10_000) / 10_000;
}

function sanitizeMult(v: number | undefined, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(2.5, Math.max(1.0, v));
}

export function computeCoefficients421325(
  input: Coefficients421325Input
): Coefficients421325Result {
  const laborRub = round2(Math.max(0, Number.isFinite(input.laborRub) ? input.laborRub : 0));
  const machineryRub = round2(
    Math.max(0, Number.isFinite(input.machineryRub) ? input.machineryRub : 0)
  );
  const materialsRub = round2(
    Math.max(0, Number.isFinite(input.materialsRub) ? input.materialsRub : 0)
  );
  const baseSmrRub = round2(laborRub + machineryRub + materialsRub);

  const hasCramped = Boolean(input.cramped);
  const hasOperating = Boolean(input.operatingFacility);
  const annex10MutualExclusionTriggered = hasCramped && hasOperating;

  let rawLaborMult = 1;
  let rawMachMult = 1;

  // Annex 10 rule: cramped and operating_facility are mutually exclusive -> pick max
  if (hasCramped || hasOperating) {
    const cMult = hasCramped ? sanitizeMult(input.crampedMultiplier, 1.15) : 1;
    const oMult = hasOperating ? sanitizeMult(input.operatingFacilityMultiplier, 1.2) : 1;
    const annex10Selected = Math.max(cMult, oMult);
    rawLaborMult *= annex10Selected;
    rawMachMult *= annex10Selected;
  }

  // Commercial labor-only site factors
  if (input.height) {
    rawLaborMult *= sanitizeMult(input.heightMultiplier, 1.12);
  }
  if (input.shiftRemote) {
    rawLaborMult *= sanitizeMult(input.shiftRemoteMultiplier, 1.18);
  }
  if (input.farNorth) {
    rawLaborMult *= sanitizeMult(input.farNorthMultiplier, 1.25);
  }

  const capLimit =
    input.maxCombinedCap === 0
      ? Infinity
      : typeof input.maxCombinedCap === 'number' && Number.isFinite(input.maxCombinedCap) && input.maxCombinedCap >= 1
        ? input.maxCombinedCap
        : DEFAULT_COMBINED_CAP;

  const capTriggered = rawLaborMult > capLimit + 1e-6 || rawMachMult > capLimit + 1e-6;
  const effLabor = round4(Math.min(capLimit, rawLaborMult));
  const effMach = round4(Math.min(capLimit, rawMachMult));

  const zone: WinterTempZone =
    input.winterTempZone && input.winterTempZone >= 1 && input.winterTempZone <= 8
      ? input.winterTempZone
      : 4;
  const winterEnabled = Boolean(input.winterEnabled);
  const rawK = input.winterDurationCoeff;
  const winterDurationCoeff =
    typeof rawK === 'number' && Number.isFinite(rawK)
      ? Math.round(Math.min(1.5, Math.max(0.2, rawK)) * 100) / 100
      : 1.0;
  const winterBaseRatePct = winterEnabled ? WINTER_325PR_ZONE_RATES_PCT[zone] : 0;
  const winterRatePct = winterEnabled ? round2(winterBaseRatePct * winterDurationCoeff) : 0;

  const rawSurcharge421 = round2(
    (round2(laborRub * effLabor) - laborRub) + (round2(machineryRub * effMach) - machineryRub)
  );
  const rawAfter421 = round2(baseSmrRub + rawSurcharge421);
  const rawSurcharge325 = winterEnabled ? round2(rawAfter421 * (winterRatePct / 100)) : 0;
  const preventedDoubleCountRub = round2(rawSurcharge421 + rawSurcharge325);

  const doubleCountGuardTriggered = Boolean(input.alreadyInLsr);
  const finalLabor = doubleCountGuardTriggered ? 1 : effLabor;
  const finalMach = doubleCountGuardTriggered ? 1 : effMach;
  const finalSurcharge421 = doubleCountGuardTriggered ? 0 : rawSurcharge421;
  const finalSurcharge325 = doubleCountGuardTriggered ? 0 : rawSurcharge325;
  const totalAdjustedSmrRub = round2(baseSmrRub + finalSurcharge421 + finalSurcharge325);
  const totalDeltaRub = round2(totalAdjustedSmrRub - baseSmrRub);
  const totalDeltaPct = baseSmrRub > 0 ? round2((totalDeltaRub / baseSmrRub) * 100) : 0;

  return {
    baseSmrRub,
    effectiveLaborMultiplier: finalLabor,
    effectiveMachineryMultiplier: finalMach,
    annex10MutualExclusionTriggered,
    capTriggered,
    doubleCountGuardTriggered,
    preventedDoubleCountRub,
    surcharge421Rub: finalSurcharge421,
    winterBaseRatePct: doubleCountGuardTriggered ? 0 : winterBaseRatePct,
    winterDurationCoeff,
    winterRatePct: doubleCountGuardTriggered ? 0 : winterRatePct,
    surcharge325Rub: finalSurcharge325,
    totalAdjustedSmrRub,
    totalDeltaRub,
    totalDeltaPct,
  };
}
