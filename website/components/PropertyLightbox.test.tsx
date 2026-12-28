import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PropertyLightbox from "./PropertyLightbox";

vi.mock("./PropertyImage", () => ({
  default: ({ source }: { source: { uri: string } }) =>
    React.createElement("img", { src: source.uri, alt: "preview" }),
}));

describe("PropertyLightbox", () => {
  it("renders nothing when closed", () => {
    const html = renderToStaticMarkup(
      React.createElement(PropertyLightbox, {
        open: false,
        title: "Ansh Green City",
        photos: ["https://example.com/1.jpg", "https://example.com/2.jpg"],
        selectedIndex: 0,
        getFallbackUrl: () => "https://example.com/fallback.jpg",
        onSelectIndex: () => {},
        onClose: () => {},
      })
    );
    expect(html).toBe("");
  });

  it("renders counter, zoom controls, navigation, and thumbnails when open", () => {
    const html = renderToStaticMarkup(
      React.createElement(PropertyLightbox, {
        open: true,
        title: "Ansh Green City",
        photos: [
          "https://example.com/1.jpg",
          "https://example.com/2.jpg",
          "https://example.com/3.jpg",
        ],
        selectedIndex: 1,
        getFallbackUrl: () => "https://example.com/fallback.jpg",
        onSelectIndex: () => {},
        onClose: () => {},
      })
    );

    expect(html).toContain("2 / 3");
    expect(html).toContain("Ansh Green City");
    expect(html).toContain("100%");
    expect(html).toContain('aria-label="Zoom in"');
    expect(html).toContain('aria-label="Zoom out"');
    expect(html).toContain('aria-label="Open original photo in new tab"');
    expect(html).toContain('aria-label="Previous photo"');
    expect(html).toContain('aria-label="Next photo"');
    expect(html).toContain('aria-label="Close fullscreen gallery"');
    expect(html).toContain('aria-label="View photo 2 of 3"');
    expect(html).toContain('aria-selected="true"');
  });
});
