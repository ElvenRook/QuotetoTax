import { describe, expect, it } from "vitest";
import { validatePasswordComplexity } from "@/lib/password-policy";

const MSG = "Password must contain at least 3 of: uppercase letters, lowercase letters, numbers, and special characters.";

describe("validatePasswordComplexity", () => {
  it("fails with only 1 character class", () => {
    expect(validatePasswordComplexity("lowercaseonly")).toBe(MSG);
    expect(validatePasswordComplexity("UPPERCASEONLY")).toBe(MSG);
    expect(validatePasswordComplexity("123456789012")).toBe(MSG);
    expect(validatePasswordComplexity("!!!!!!!!!!!!!!")).toBe(MSG);
  });

  it("fails with only 2 character classes", () => {
    expect(validatePasswordComplexity("MixedCaseOnly")).toBe(MSG); // upper + lower
    expect(validatePasswordComplexity("lowercase1234")).toBe(MSG); // lower + digit
    expect(validatePasswordComplexity("UPPERCASE1234")).toBe(MSG); // upper + digit
    expect(validatePasswordComplexity("special!!!...")).toBe(MSG); // lower + special
    expect(validatePasswordComplexity("MIXEDCASE1234")).toBe(MSG); // upper + digit
  });

  it("passes with exactly 3 character classes", () => {
    expect(validatePasswordComplexity("Abcdefghi12")).toBeNull(); // upper + lower + digit
    expect(validatePasswordComplexity("abcdefgh12!")).toBeNull(); // lower + digit + special
    expect(validatePasswordComplexity("ABCDEFG123!")).toBeNull(); // upper + digit + special
    expect(validatePasswordComplexity("Abcdefgh!!!")).toBeNull(); // upper + lower + special
  });

  it("passes with all 4 character classes", () => {
    expect(validatePasswordComplexity("SecureP@ssw0rd123")).toBeNull();
    expect(validatePasswordComplexity("Str0ng!Pass#word")).toBeNull();
  });

  it("is length-agnostic — the 12-char minimum is the caller's job", () => {
    expect(validatePasswordComplexity("aB3!x")).toBeNull(); // 4 classes, only 5 chars
    expect(validatePasswordComplexity("abcdefghijkl")).toBe(MSG); // 12 chars, 1 class
  });

  it("handles the empty string", () => {
    expect(validatePasswordComplexity("")).toBe(MSG);
  });
});
