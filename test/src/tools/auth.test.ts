import { AccessToken, TokenCredential, GetTokenOptions } from "@azure/identity";
import { describe, expect, it, beforeEach, afterEach } from "@jest/globals";
import { TokenManager } from "../../../src/auth";

describe("TokenManager", () => {
  let mockGetToken: jest.Mock;
  let mockCredential: TokenCredential;
  let tokenManager: TokenManager;
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    mockGetToken = jest.fn();
    mockCredential = {
      getToken: mockGetToken as (scopes: string | string[], options?: GetTokenOptions) => Promise<AccessToken>,
    };
    tokenManager = new TokenManager(mockCredential, "test-scope/.default");
  });

  afterEach(() => {
    jest.useRealTimers();
    consoleErrorSpy.mockRestore();
  });

  describe("getToken", () => {
    it("should acquire and return a valid token", async () => {
      const futureTimestamp = Date.now() + 60 * 60 * 1000;
      const mockToken: AccessToken = {
        token: "test-token-value",
        expiresOnTimestamp: futureTimestamp,
      };
      mockGetToken.mockResolvedValue(mockToken);

      const token = await tokenManager.getToken();

      expect(token.token).toBe("test-token-value");
      expect(token.expiresOnTimestamp).toBe(futureTimestamp);
      expect(mockGetToken).toHaveBeenCalledTimes(1);
    });

    it("should return cached token when not expired", async () => {
      const futureTimestamp = Date.now() + 60 * 60 * 1000;
      const mockToken: AccessToken = {
        token: "cached-token",
        expiresOnTimestamp: futureTimestamp,
      };
      mockGetToken.mockResolvedValue(mockToken);

      const token1 = await tokenManager.getToken();
      const token2 = await tokenManager.getToken();

      expect(token1.token).toBe("cached-token");
      expect(token2.token).toBe("cached-token");
      expect(mockGetToken).toHaveBeenCalledTimes(1);
    });

    it("should refresh token when approaching expiration (within 5 min buffer)", async () => {
      const nearExpiryTimestamp = Date.now() + 4 * 60 * 1000;
      const firstToken: AccessToken = {
        token: "expiring-token",
        expiresOnTimestamp: nearExpiryTimestamp,
      };
      const freshTimestamp = Date.now() + 60 * 60 * 1000;
      const freshToken: AccessToken = {
        token: "fresh-token",
        expiresOnTimestamp: freshTimestamp,
      };
      mockGetToken
        .mockResolvedValueOnce(firstToken)
        .mockResolvedValueOnce(freshToken);

      const token1 = await tokenManager.getToken();
      expect(token1.token).toBe("expiring-token");

      const token2 = await tokenManager.getToken();
      expect(token2.token).toBe("fresh-token");
      expect(mockGetToken).toHaveBeenCalledTimes(2);
    });

    it("should retry on failure with exponential backoff", async () => {
      const futureTimestamp = Date.now() + 60 * 60 * 1000;
      const mockToken: AccessToken = {
        token: "retry-success-token",
        expiresOnTimestamp: futureTimestamp,
      };
      mockGetToken
        .mockRejectedValueOnce(
          new Error("AADSTS700024: Client assertion is not within its valid time range")
        )
        .mockResolvedValueOnce(mockToken);

      const tokenPromise = tokenManager.getToken();
      await jest.advanceTimersByTimeAsync(1000);
      const token = await tokenPromise;

      expect(token.token).toBe("retry-success-token");
      expect(mockGetToken).toHaveBeenCalledTimes(2);
    });

    it("should throw after all retry attempts are exhausted", async () => {
      jest.useRealTimers();
      mockGetToken.mockRejectedValue(new Error("AADSTS700024: Token expired"));

      await expect(tokenManager.getToken()).rejects.toThrow(
        "Failed to acquire Azure DevOps token after 3 attempts"
      );
      expect(mockGetToken).toHaveBeenCalledTimes(3);
    });

    it("should log structured error on token acquisition failure", async () => {
      const futureTimestamp = Date.now() + 60 * 60 * 1000;
      mockGetToken
        .mockRejectedValueOnce(new Error("Network error"))
        .mockResolvedValueOnce({
          token: "recovered-token",
          expiresOnTimestamp: futureTimestamp,
        });

      const tokenPromise = tokenManager.getToken();
      await jest.advanceTimersByTimeAsync(1000);
      await tokenPromise;

      const errorLog = consoleErrorSpy.mock.calls.find((call: unknown[]) => {
        try {
          const parsed = JSON.parse(call[0] as string);
          return parsed.level === "ERROR" && parsed.component === "auth";
        } catch {
          return false;
        }
      });
      expect(errorLog).toBeDefined();
      const parsed = JSON.parse(errorLog![0] as string);
      expect(parsed.message).toBe("Token acquisition failed");
      expect(parsed.error).toBe("Network error");
      expect(parsed.attempt).toBe(1);
    });

    it("should log structured info on successful token acquisition", async () => {
      const futureTimestamp = Date.now() + 60 * 60 * 1000;
      mockGetToken.mockResolvedValue({
        token: "good-token",
        expiresOnTimestamp: futureTimestamp,
      });

      await tokenManager.getToken();

      const infoLog = consoleErrorSpy.mock.calls.find((call: unknown[]) => {
        try {
          const parsed = JSON.parse(call[0] as string);
          return parsed.level === "INFO" && parsed.component === "auth";
        } catch {
          return false;
        }
      });
      expect(infoLog).toBeDefined();
      const parsed = JSON.parse(infoLog![0] as string);
      expect(parsed.message).toBe("Access token acquired successfully");
    });

    it("should warn when acquired token is already near expiration", async () => {
      const nearExpiryTimestamp = Date.now() + 2 * 60 * 1000;
      mockGetToken.mockResolvedValue({
        token: "near-expiry-token",
        expiresOnTimestamp: nearExpiryTimestamp,
      });

      await tokenManager.getToken();

      const warnLog = consoleErrorSpy.mock.calls.find((call: unknown[]) => {
        try {
          const parsed = JSON.parse(call[0] as string);
          return parsed.level === "WARN" && parsed.component === "auth";
        } catch {
          return false;
        }
      });
      expect(warnLog).toBeDefined();
      const parsed = JSON.parse(warnLog![0] as string);
      expect(parsed.message).toBe("Acquired token is already near expiration");
    });
  });

  describe("resetCache", () => {
    it("should force re-acquisition after cache reset", async () => {
      const futureTimestamp = Date.now() + 60 * 60 * 1000;
      const token1: AccessToken = {
        token: "first-token",
        expiresOnTimestamp: futureTimestamp,
      };
      const token2: AccessToken = {
        token: "second-token",
        expiresOnTimestamp: futureTimestamp,
      };
      mockGetToken
        .mockResolvedValueOnce(token1)
        .mockResolvedValueOnce(token2);

      const result1 = await tokenManager.getToken();
      expect(result1.token).toBe("first-token");

      tokenManager.resetCache();

      const result2 = await tokenManager.getToken();
      expect(result2.token).toBe("second-token");
      expect(mockGetToken).toHaveBeenCalledTimes(2);
    });
  });
});
