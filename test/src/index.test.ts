import { AccessToken } from "@azure/identity";
import { describe, expect, it, beforeEach, afterEach } from "@jest/globals";

jest.mock("@azure/identity", () => {
  const mockGetToken = jest.fn();
  return {
    DefaultAzureCredential: jest.fn().mockImplementation(() => ({
      getToken: mockGetToken,
    })),
    __mockGetToken: mockGetToken,
  };
});

describe("Token Management", () => {
  let mockGetToken: jest.Mock;
  let resetTokenCache: () => void;
  let isTokenExpiringSoon: (token: AccessToken) => boolean;
  let acquireTokenWithRetry: () => Promise<AccessToken>;
  let getAzureDevOpsToken: () => Promise<AccessToken>;

  beforeEach(async () => {
    jest.resetModules();

    jest.mock("@azure/identity", () => {
      const fn = jest.fn();
      return {
        DefaultAzureCredential: jest.fn().mockImplementation(() => ({
          getToken: fn,
        })),
        __mockGetToken: fn,
      };
    });

    const identityModule = await import("@azure/identity");
    mockGetToken = (identityModule as unknown as { __mockGetToken: jest.Mock }).__mockGetToken;

    const tokenManager = await import("../../src/tokenManager");
    resetTokenCache = tokenManager.resetTokenCache;
    isTokenExpiringSoon = tokenManager.isTokenExpiringSoon;
    acquireTokenWithRetry = tokenManager.acquireTokenWithRetry;
    getAzureDevOpsToken = tokenManager.getAzureDevOpsToken;
  });

  afterEach(() => {
    if (resetTokenCache) resetTokenCache();
    jest.restoreAllMocks();
  });

  describe("isTokenExpiringSoon", () => {
    it("returns false when token has more than 5 minutes remaining", () => {
      const token: AccessToken = {
        token: "test-token",
        expiresOnTimestamp: Date.now() + 10 * 60 * 1000,
      };
      expect(isTokenExpiringSoon(token)).toBe(false);
    });

    it("returns true when token has less than 5 minutes remaining", () => {
      const token: AccessToken = {
        token: "test-token",
        expiresOnTimestamp: Date.now() + 2 * 60 * 1000,
      };
      expect(isTokenExpiringSoon(token)).toBe(true);
    });

    it("returns true when token is already expired", () => {
      const token: AccessToken = {
        token: "test-token",
        expiresOnTimestamp: Date.now() - 1000,
      };
      expect(isTokenExpiringSoon(token)).toBe(true);
    });
  });

  describe("acquireTokenWithRetry", () => {
    it("returns token on first successful attempt", async () => {
      const expectedToken: AccessToken = {
        token: "fresh-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000,
      };
      mockGetToken.mockResolvedValueOnce(expectedToken);

      const result = await acquireTokenWithRetry();

      expect(result).toEqual(expectedToken);
      expect(mockGetToken).toHaveBeenCalledTimes(1);
    });

    it("retries on transient failure and succeeds", async () => {
      const expectedToken: AccessToken = {
        token: "retry-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000,
      };
      mockGetToken
        .mockRejectedValueOnce(new Error("Transient network error"))
        .mockResolvedValueOnce(expectedToken);

      const result = await acquireTokenWithRetry();

      expect(result).toEqual(expectedToken);
      expect(mockGetToken).toHaveBeenCalledTimes(2);
    });

    it("throws after all retry attempts are exhausted", async () => {
      mockGetToken.mockRejectedValue(new Error("Persistent failure"));

      await expect(acquireTokenWithRetry()).rejects.toThrow("Persistent failure");
      expect(mockGetToken).toHaveBeenCalledTimes(3);
    });
  });

  describe("getAzureDevOpsToken", () => {
    it("caches token and returns cached version on subsequent calls", async () => {
      const expectedToken: AccessToken = {
        token: "cached-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000,
      };
      mockGetToken.mockResolvedValue(expectedToken);

      const first = await getAzureDevOpsToken();
      const second = await getAzureDevOpsToken();

      expect(first).toEqual(expectedToken);
      expect(second).toEqual(expectedToken);
      expect(mockGetToken).toHaveBeenCalledTimes(1);
    });

    it("refreshes token when it is expiring soon", async () => {
      const expiringToken: AccessToken = {
        token: "expiring-token",
        expiresOnTimestamp: Date.now() + 2 * 60 * 1000,
      };
      const freshToken: AccessToken = {
        token: "fresh-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000,
      };
      mockGetToken
        .mockResolvedValueOnce(expiringToken)
        .mockResolvedValueOnce(freshToken);

      const first = await getAzureDevOpsToken();
      expect(first).toEqual(expiringToken);

      const second = await getAzureDevOpsToken();
      expect(second).toEqual(freshToken);
      expect(mockGetToken).toHaveBeenCalledTimes(2);
    });
  });
});
