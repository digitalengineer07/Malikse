export type ExploreAreaUnit = "Kattha" | "Sq.Ft." | "Decimal" | "Bigha";

export function formatExploreArea(squareFeet: number | undefined, unit: ExploreAreaUnit): string {
  if (typeof squareFeet !== "number" || !Number.isFinite(squareFeet) || squareFeet <= 0) {
    return "Area unavailable";
  }

  switch (unit) {
    case "Kattha": {
      const kattha = squareFeet / 1361.25;
      return `${kattha.toFixed(kattha >= 1 ? 1 : 2)} Kattha`;
    }
    case "Decimal":
      return `${(squareFeet / 435.6).toFixed(1)} Decimal`;
    case "Bigha":
      return `${(squareFeet / 27225).toFixed(2)} Bigha`;
    case "Sq.Ft.":
      return `${squareFeet.toLocaleString("en-IN")} sq ft`;
  }
}
