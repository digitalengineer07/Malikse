export const PATNA_KATTHA_SQFT = 1361.25;

export function biharAreaFactors(sqftPerKattha: number) {
  return {
    sqft: 1,
    decimal: 435.6,
    acre: 43560,
    sqm: 1 / 0.09290304,
    kattha: sqftPerKattha,
    dhur: sqftPerKattha / 20,
    bigha: sqftPerKattha * 20,
  };
}

export function readPositiveNumber(input: string): number | undefined {
  const text = input.trim();
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return undefined;
  const value = Number(text);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}
