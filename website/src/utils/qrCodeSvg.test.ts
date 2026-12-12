import { describe, expect, it } from "vitest";
import { getPlayStoreUrl } from "../config/appPromo";
import { buildQrSvgPath, encodeQrMatrix } from "./qrCodeSvg";

describe("qrCodeSvg", () => {
  it("encodes the Google Play URL with valid ISO dimension and 3 corner finder patterns", () => {
    const url = getPlayStoreUrl("qr");
    const matrix = encodeQrMatrix(url);
    const dim = matrix.length;

    expect(dim).toBeGreaterThanOrEqual(21);
    expect((dim - 17) % 4).toBe(0);
    expect(matrix.every((row) => row.length === dim)).toBe(true);

    const checkFinder = (top: number, left: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          expect(matrix[top + r][left + c]).toBe(border || center);
        }
      }
    };

    checkFinder(0, 0);
    checkFinder(0, dim - 7);
    checkFinder(dim - 7, 0);
  });

  it("builds a deterministic SVG path with a 4-module quiet zone", () => {
    const url = getPlayStoreUrl("qr");
    const matrixA = encodeQrMatrix(url);
    const matrixB = encodeQrMatrix(url);

    expect(matrixA).toEqual(matrixB);

    const svg = buildQrSvgPath(matrixA);
    expect(svg.size).toBe(matrixA.length + 8);
    expect(svg.path.startsWith("M4,4")).toBe(true);
    expect(svg.path.length).toBeGreaterThan(200);
  });
});
