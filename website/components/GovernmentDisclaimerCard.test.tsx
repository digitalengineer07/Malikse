import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import GovernmentDisclaimerCard from "./GovernmentDisclaimerCard";

let mockLang: "en" | "hi" = "en";

vi.mock("@/web/icons", () => ({
  MaterialIcons: ({ name }: { name: string }) =>
    React.createElement("span", { "data-icon": name }),
}));

vi.mock("../src/store/languageStore", () => ({
  useLanguageStore: (selector: (s: { language: "en" | "hi" }) => unknown) =>
    selector({ language: mockLang }),
}));

describe("GovernmentDisclaimerCard", () => {
  it("renders elevated light card with 2 portal cards by default and collapsed notice", () => {
    mockLang = "en";
    const html = renderToStaticMarkup(React.createElement(GovernmentDisclaimerCard, { compact: true }));
    expect(html).toContain("gdc-card is-compact");
    expect(html).toContain("Private Marketplace");
    expect(html).toContain("Read full notice");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('data-count="2"');
    expect(html).toContain("land.bihar.gov.in");
    expect(html).toContain("enibandhan.bihar.gov.in");
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toContain("AgHomesIndia operates MalikSe independently");
  });

  it("renders all 4 official portals when RERA and Survey sources are enabled", () => {
    mockLang = "en";
    const html = renderToStaticMarkup(
      React.createElement(GovernmentDisclaimerCard, {
        includeReraSource: true,
        includeSurveySource: true,
      }),
    );
    expect(html).toContain('data-count="4"');
    expect(html).toContain("rera.bihar.gov.in");
    expect(html).toContain("surveyofindia.gov.in");
  });

  it("renders Hindi labels cleanly when language is hi", () => {
    mockLang = "hi";
    const html = renderToStaticMarkup(React.createElement(GovernmentDisclaimerCard));
    expect(html).toContain("सरकारी संस्था नहीं");
    expect(html).toContain("पूरा विवरण पढ़ें");
    expect(html).toContain("land.bihar.gov.in");
  });

  it("keeps dark showcase variant intact", () => {
    mockLang = "en";
    const html = renderToStaticMarkup(
      React.createElement(GovernmentDisclaimerCard, {
        variant: "showcase",
        includeReraSource: true,
        includeSurveySource: true,
      }),
    );
    expect(html).not.toContain("gdc-card");
    expect(html).toContain("Official government sources");
    expect(html).toContain("rera.bihar.gov.in");
  });
});
