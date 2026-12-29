// The home page may only say what is true: real prices, no made-up numbers, no offers or
// features that don't exist.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Landing from "./Landing";
import LandingMore from "./LandingMore";

beforeEach(() => vi.stubGlobal("localStorage", { length: 0, key: () => null }));
afterEach(() => vi.unstubAllGlobals());

const text = () =>
  [<Landing key="a" />, <LandingMore key="b" />].map((page) => renderToStaticMarkup(<MemoryRouter initialEntries={["/x", "/"]}>{page}</MemoryRouter>)).join("\n");

it("shows the agreed prices", () => {
  const html = text();
  for (const price of ["₹0", "₹499", "₹4,999", "₹999", "₹9,999"]) expect(html).toContain(price);
});

it("makes no claim that isn't true", () => {
  expect(text()).not.toMatch(/\d{2,}\+|\d ?(?:lakh|crore)|rating|testimonial|sabse popular|trial|14 din|starter|growth|₹[37]99\b|apna domain/i);
});

it("has both buttons, and the demo link has a target", () => {
  const html = text();
  for (const part of ['href="/signup"', 'href="#demo"', 'id="demo"', "Paisa seedha aapke bank mein"]) expect(html).toContain(part);
});
