import { ChoiceDropdown } from "./ExploreBudgetDropdown";
import { useState } from "react";
import { FONT_DISPLAY } from "../constants/typography";
import { biharAreaFactors, PATNA_KATTHA_SQFT, readPositiveNumber } from "../src/utils/biharArea";
import "./BiharAreaConverter.css";

const units = [
  ["sqft", "Sq ft", "वर्ग फ़ीट"],
  ["decimal", "Decimal / Dismil", "डिसमिल"],
  ["acre", "Acre", "एकड़"],
  ["sqm", "Sq m", "वर्ग मीटर"],
  ["kattha", "Kattha", "कट्ठा"],
  ["dhur", "Dhur", "धुर"],
  ["bigha", "Bigha", "बीघा"],
] as const;

const format = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 6 });
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });

export default function BiharAreaConverter({ hindi }: { hindi: boolean }) {
  const [unit, setUnit] = useState<(typeof units)[number][0]>("kattha");
  const [areaText, setAreaText] = useState("2");
  const [basis, setBasis] = useState("patna");
  const [customKattha, setCustomKattha] = useState("");
  const [askingText, setAskingText] = useState("");
  const copy = (en: string, hi: string) => hindi ? hi : en;
  const kattha = basis === "patna" ? PATNA_KATTHA_SQFT : readPositiveNumber(customKattha);
  const factors = biharAreaFactors(kattha ?? NaN);
  const area = readPositiveNumber(areaText);
  const squareFeet = area === undefined ? NaN : area * factors[unit];
  const asking = readPositiveNumber(askingText);
  const estimate = asking === undefined ? NaN : squareFeet * asking;
  const hasEstimate = Number.isFinite(estimate) && estimate > 0;
  const display = (value: number) => Number.isFinite(value) && value > 0
    ? (value < 0.000001 ? "< 0.000001" : format.format(value))
    : "—";

  return (
    <section className="bihar-area">
      <div className="bihar-area-head">
        <h2 style={{ fontFamily: FONT_DISPLAY }}>{copy("Bihar area converter", "बिहार क्षेत्रफल गणक")}</h2>
        <a href="https://bhumijankari.bihar.gov.in/BiharPortal/Home.aspx" target="_blank" rel="noopener noreferrer">
          {copy("Official MVR and stamp duty ↗", "आधिकारिक MVR और स्टांप शुल्क ↗")}
        </a>
      </div>
      <div className="bihar-area-grid">
        <div className="bihar-area-fields">
          <div className="bihar-area-inputs">
            <label>
              {copy("Land area", "भूमि का क्षेत्रफल")}
              <input type="text" inputMode="decimal" maxLength={20} value={areaText}
                aria-invalid={Boolean(areaText.trim() && area === undefined)}
                onChange={(event) => setAreaText(event.target.value)} />
            </label>
            <div className="bihar-area-choice">
              <span>{copy("Unit", "इकाई")}</span>
              <ChoiceDropdown
                heading={copy("Unit", "इकाई")}
                value={unit}
                options={units.map(([id, en, hi]) => ({ value: id, label: copy(en, hi) }))}
                onChange={setUnit}
              />
            </div>
          </div>
          <div className="bihar-area-choice">
            <span>{copy("Kattha reference", "कट्ठा का संदर्भ")}</span>
            <ChoiceDropdown
              heading={copy("Kattha reference", "कट्ठा का संदर्भ")}
              value={basis}
              options={[
                { value: "patna", label: copy("Patna · 1,361.25 sq ft", "पटना · 1,361.25 वर्ग फ़ीट") },
                { value: "local", label: copy("Use local measurement", "स्थानीय माप का उपयोग करें") },
              ]}
              onChange={setBasis}
            />
          </div>
          {basis === "local" && (
            <label>
              {copy("Square feet per local Kattha", "एक स्थानीय कट्ठा में वर्ग फ़ीट")}
              <input type="text" inputMode="decimal" maxLength={20} value={customKattha}
                aria-invalid={Boolean(customKattha.trim() && kattha === undefined)}
                onChange={(event) => setCustomKattha(event.target.value)} />
            </label>
          )}
          <p>{copy("Kattha sizes vary across Bihar. Use the local measurement from your land records.", "बिहार में कट्ठे का माप जगह के अनुसार बदलता है। अपने भूमि अभिलेख का स्थानीय माप इस्तेमाल करें।")}</p>
          <label>
            {copy("Asking price per sq ft (optional)", "प्रति वर्ग फ़ीट माँगी गई कीमत (वैकल्पिक)")}
            <input type="text" inputMode="decimal" maxLength={20} value={askingText}
              aria-invalid={Boolean(askingText.trim() && asking === undefined)}
              aria-describedby={asking !== undefined ? "bihar-asking-preview" : undefined}
              placeholder="₹"
              onChange={(event) => setAskingText(event.target.value)} />
          </label>
          {asking !== undefined && (
            <div id="bihar-asking-preview" className="bihar-area-asking-preview">
              {hasEstimate && <span>{format.format(squareFeet)} {copy("sq ft", "वर्ग फ़ीट")} × {currency.format(asking)} = {currency.format(estimate)}</span>}
              <strong>{currency.format(asking)} {copy("per sq ft", "प्रति वर्ग फ़ीट")}</strong>
            </div>
          )}
        </div>
        <dl className="bihar-area-results" aria-live="polite">
          {units.map(([id, en, hi]) => {
            const result = display(squareFeet / factors[id]);
            const unitLabel = copy(id === "decimal" ? "decimal" : en, hi);
            return (
              <div key={id} className={id === unit && id !== "sqft" ? "is-active-unit" : undefined}>
                <dt>{copy(en, hi)}</dt>
                <dd>
                  {result}
                  {result !== "—" && <> <span className="bihar-area-result-unit">{unitLabel}</span></>}
                </dd>
              </div>
            );
          })}
          {hasEstimate && (
            <div className="bihar-area-estimate">
              <dt>{copy("Estimated price", "अनुमानित कीमत")}</dt>
              <dd>{currency.format(estimate)}</dd>
            </div>
          )}
        </dl>
      </div>
    </section>
  );
}
