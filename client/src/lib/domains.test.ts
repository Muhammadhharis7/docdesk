import { describe, expect, it } from "vitest";
import { parseDomains } from "./domains";

describe("parseDomains", () => {
  it("splits on commas, spaces and newlines", () => {
    expect(parseDomains("a.com, b.com\nc.com  d.com")).toEqual(["a.com", "b.com", "c.com", "d.com"]);
  });

  it("extracts hosts from pasted URLs and strips paths", () => {
    expect(parseDomains("https://Shop.Example.com/pricing?x=1 example.org/about")).toEqual([
      "shop.example.com",
      "example.org",
    ]);
  });

  it("keeps ports and removes duplicates and blanks", () => {
    expect(parseDomains("localhost:3000,, localhost:3000 ,")).toEqual(["localhost:3000"]);
  });

  it("returns an empty list for empty input", () => {
    expect(parseDomains("   ")).toEqual([]);
  });
});
