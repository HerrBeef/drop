import { describe, it, expect } from "vitest";
import { renderNavbar, renderFooter } from "./layout.js";

describe("renderNavbar", () => {
  it("renders the navbar with logo and links", () => {
    const html = renderNavbar("/");
    expect(html).toContain("navbar");
    expect(html).toContain("Headwater");
    expect(html).toContain("About");
    expect(html).toContain("Gallery");
    expect(html).toContain("Download");
  });

  it("marks the current page as active", () => {
    const html = renderNavbar("/about/");
    expect(html).toContain('aria-current="page"');
  });

  it("includes the toggle button for mobile", () => {
    const html = renderNavbar("/");
    expect(html).toContain("navbar-toggle");
    expect(html).toContain('aria-expanded="false"');
  });

  it("includes SVG logo", () => {
    const html = renderNavbar("/");
    expect(html).toContain("<svg");
    expect(html).toContain("navbar-logo");
  });
});

describe("renderFooter", () => {
  it("renders the footer with copyright", () => {
    const html = renderFooter();
    expect(html).toContain("footer");
    expect(html).toContain("Headwater");
    expect(html).toContain("AGPLv3");
  });

  it("includes the current year", () => {
    const html = renderFooter();
    const year = new Date().getFullYear();
    expect(html).toContain(String(year));
  });

  it("includes links to project sections", () => {
    const html = renderFooter();
    expect(html).toContain("About");
    expect(html).toContain("Documentation");
    expect(html).toContain("Support");
    expect(html).toContain("GitHub Issues");
  });

  it("includes a GitHub social link", () => {
    const html = renderFooter();
    expect(html).toContain("github.com/HerrBeef/headwater");
    expect(html).toContain('aria-label="GitHub"');
  });
});
