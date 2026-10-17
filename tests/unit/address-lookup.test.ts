import { describe, expect, it, vi, beforeEach } from "vitest";
import { searchAddresses, lookupPostcode } from "@/server/address-lookup";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

beforeEach(() => {
  mockFetch.mockReset();
});

const nominatimResult = {
  lat: "51.5034",
  lon: "-0.1276",
  display_name: "10 Downing Street, London, SW1A 2AA",
  address: {
    house_number: "10",
    road: "Downing Street",
    suburb: "Westminster",
    city: "London",
    county: "Greater London",
    postcode: "SW1A2AA",
  },
};

describe("searchAddresses — free-text (Nominatim)", () => {
  it("maps a Nominatim result to address parts", async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [nominatimResult] });

    const results = await searchAddresses("10 Downing Street");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      line1: "10 Downing Street",
      line2: "Westminster",
      city: "London",
      county: "Greater London",
      postcode: "SW1A 2AA",
      source: "nominatim",
    });
    expect(results[0]!.label).toContain("10 Downing Street");
    expect(mockFetch.mock.calls[0]![0]).toContain("nominatim.openstreetmap.org/search");
    expect(String(mockFetch.mock.calls[0]![1]?.headers?.["User-Agent"] ?? "")).toContain("QuotetoTax");
  });

  it("skips results with no usable address parts", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [{ lat: "1", lon: "1", display_name: "somewhere", address: {} }],
    });

    const results = await searchAddresses("vague place name 123");
    expect(results).toEqual([]);
  });

  it("deduplicates candidates with the same label", async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [nominatimResult, nominatimResult] });

    const results = await searchAddresses("10 Downing Street dedupe");
    expect(results).toHaveLength(1);
  });

  it("returns [] on network failure without throwing", async () => {
    mockFetch.mockRejectedValueOnce(new Error("offline"));

    await expect(searchAddresses("10 Downing Street offline")).resolves.toEqual([]);
  });

  it("returns [] for short or oversized queries without fetching", async () => {
    await expect(searchAddresses("a")).resolves.toEqual([]);
    await expect(searchAddresses("x".repeat(121))).resolves.toEqual([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns [] for unresolvable free-text", async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [] });

    await expect(searchAddresses("Nowhere XYZQ village 9999")).resolves.toEqual([]);
  });
});

describe("searchAddresses — full postcode (Postcodes.io)", () => {
  it("returns a single candidate with city/county from Postcodes.io", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: 200,
        result: {
          postcode: "BS1 4DJ",
          admin_district: "Bristol, City of",
          admin_county: null,
        },
      }),
    });

    const results = await searchAddresses("BS1 4DJ");

    expect(mockFetch.mock.calls[0]![0]).toBe("https://api.postcodes.io/postcodes/BS1%204DJ");
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      line1: "",
      city: "Bristol, City of",
      county: null,
      postcode: "BS1 4DJ",
      source: "postcodes-io",
    });
  });

  it("falls back to Nominatim when Postcodes.io fails", async () => {
    mockFetch.mockRejectedValueOnce(new Error("network"));
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [nominatimResult] });

    const results = await searchAddresses("SW1A 2AA");

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(results[0]?.source).toBe("nominatim");
  });
});

describe("lookupPostcode", () => {
  it("rejects partial postcodes without fetching", async () => {
    await expect(lookupPostcode("SW1A")).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns null for unknown postcodes", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });

    await expect(lookupPostcode("ZZ99 9ZZ")).resolves.toBeNull();
  });

  it("normalises the postcode and returns admin areas", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: 200,
        result: { postcode: "M1 1AE", admin_district: "Manchester", admin_county: ["Greater Manchester"] },
      }),
    });

    const result = await lookupPostcode("m11ae");
    expect(result).toEqual({ postcode: "M1 1AE", city: "Manchester", county: "Greater Manchester" });
  });
});
