import { describe, expect, it, vi, beforeEach } from "vitest";
import { geocodeAddresses } from "@/server/postcode-lookup";

// Mock fetch for Postcodes.io and Nominatim
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

beforeEach(() => {
  mockFetch.mockReset();
});

describe("geocodeAddresses", () => {
  it("geocodes UK postcodes via Postcodes.io bulk endpoint", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: 200,
        result: [
          {
            query: "SW1A 1AA",
            result: { postcode: "SW1A 1AA", latitude: 51.5014, longitude: -0.1419 },
          },
          {
            query: "M1 1AE",
            result: { postcode: "M1 1AE", latitude: 53.4794, longitude: -2.2453 },
          },
        ],
      }),
    });

    const results = await geocodeAddresses(["SW1A 1AA", "M1 1AE"]);

    expect(results[0]).toEqual({
      input: "SW1A 1AA",
      lat: 51.5014,
      lng: -0.1419,
      source: "postcode",
    });
    expect(results[1]).toEqual({
      input: "M1 1AE",
      lat: 53.4794,
      lng: -2.2453,
      source: "postcode",
    });
    expect(mockFetch).toHaveBeenCalledOnce();
    expect(mockFetch.mock.calls[0][0]).toBe("https://api.postcodes.io/postcodes");
  });

  it("geocodes free-text addresses via Nominatim", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [
        { lat: "51.5034", lon: "-0.1276", display_name: "10 Downing Street, London" },
      ],
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [
        { lat: "51.5014", lon: "-0.1419", display_name: "Buckingham Palace, London" },
      ],
    });

    const results = await geocodeAddresses(["10 Downing Street", "Buckingham Palace"]);

    expect(results[0]?.source).toBe("nominatim");
    expect(results[0]?.lat).toBeCloseTo(51.5034, 3);
    expect(results[1]?.source).toBe("nominatim");
    expect(results[1]?.lat).toBeCloseTo(51.5014, 3);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("returns null for unresolvable postcodes", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: 200, result: [{ query: "ZZ99 9ZZ", result: null }] }),
    });

    const results = await geocodeAddresses(["ZZ99 9ZZ"]);
    expect(results[0]).toBeNull();
  });

  it("returns null for unresolvable free-text", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    });

    const results = await geocodeAddresses(["Nonexistent Place XYZ 999"]);
    expect(results[0]).toBeNull();
  });

  it("mixes postcodes and free-text in a single call", async () => {
    // Postcodes.io call for "EC2R 8AH"
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: 200,
        result: [
          { query: "EC2R 8AH", result: { postcode: "EC2R 8AH", latitude: 51.5143, longitude: -0.0883 } },
        ],
      }),
    });
    // Nominatim call for "Manchester Town Hall"
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [{ lat: "53.4794", lon: "-2.2453", display_name: "Manchester Town Hall" }],
    });

    const results = await geocodeAddresses(["EC2R 8AH", "Manchester Town Hall"]);

    expect(results[0]?.source).toBe("postcode");
    expect(results[0]?.lat).toBeCloseTo(51.5143, 3);
    expect(results[1]?.source).toBe("nominatim");
    expect(results[1]?.lat).toBeCloseTo(53.4794, 3);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("handles Postcodes.io network failure gracefully", async () => {
    mockFetch.mockRejectedValueOnce(new Error("Network error"));
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [{ lat: "53.8008", lon: "-1.5491", display_name: "Leeds" }],
    });

    const results = await geocodeAddresses(["BS8 1TH", "Leeds Royal Armouries"]);
    expect(results[0]).toBeNull();
    expect(results[1]?.source).toBe("nominatim");
  });

  it("skips empty addresses", async () => {
    const results = await geocodeAddresses(["", "  ", ""]);
    expect(results).toEqual([null, null, null]);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
