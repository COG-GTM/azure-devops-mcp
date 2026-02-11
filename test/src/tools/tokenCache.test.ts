import { AccessToken } from "@azure/identity";
import { describe, expect, it, beforeEach } from "@jest/globals";
import { isTokenExpiringSoon } from "../../../src/utils";

describe("isTokenExpiringSoon", () => {
  it("returns false when token has plenty of time remaining", () => {
    const token: AccessToken = {
      token: "test-token",
      expiresOnTimestamp: Date.now() + 60 * 60 * 1000,
    };
    expect(isTokenExpiringSoon(token)).toBe(false);
  });

  it("returns true when token is within the default buffer window", () => {
    const token: AccessToken = {
      token: "test-token",
      expiresOnTimestamp: Date.now() + 2 * 60 * 1000,
    };
    expect(isTokenExpiringSoon(token)).toBe(true);
  });

  it("returns true when token has already expired", () => {
    const token: AccessToken = {
      token: "test-token",
      expiresOnTimestamp: Date.now() - 1000,
    };
    expect(isTokenExpiringSoon(token)).toBe(true);
  });

  it("returns false when token expiry is exactly outside the buffer", () => {
    const bufferMs = 5 * 60 * 1000;
    const token: AccessToken = {
      token: "test-token",
      expiresOnTimestamp: Date.now() + bufferMs + 10000,
    };
    expect(isTokenExpiringSoon(token)).toBe(false);
  });

  it("respects custom buffer parameter", () => {
    const token: AccessToken = {
      token: "test-token",
      expiresOnTimestamp: Date.now() + 30 * 1000,
    };
    expect(isTokenExpiringSoon(token, 10 * 1000)).toBe(false);
    expect(isTokenExpiringSoon(token, 60 * 1000)).toBe(true);
  });
});
