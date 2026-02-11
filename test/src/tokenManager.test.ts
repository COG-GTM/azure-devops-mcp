import { describe, expect, it, beforeEach } from "@jest/globals";
import { TokenManager } from "../../src/tokenManager";

const mockGetToken = jest.fn();

jest.mock("@azure/identity", () => ({
  DefaultAzureCredential: jest.fn().mockImplementation(() => ({
    getToken: mockGetToken,
  })),
}));

describe("TokenManager", () => {
  let tokenManager: TokenManager;

  beforeEach(() => {
    jest.clearAllMocks();
    tokenManager = new TokenManager({
      baseRetryDelayMs: 1,
    });
  });

  describe("getToken", () => {
    it("should acquire a token on first call", async () => {
      const mockToken = {
        token: "test-token",
        expiresOnTimestamp: Date.now() + 3600 * 1000,
      };
      mockGetToken.mockResolvedValue(mockToken);

      const result = await tokenManager.getToken();

      expect(result).toEqual(mockToken);
      expect(mockGetToken).toHaveBeenCalledWith(
        "499b84ac-1321-427f-aa17-267ca6975798/.default"
      );
    });

    it("should return cached token when not expired", async () => {
      const mockToken = {
        token: "test-token",
        expiresOnTimestamp: Date.now() + 3600 * 1000,
      };
      mockGetToken.mockResolvedValue(mockToken);

      const result1 = await tokenManager.getToken();
      const result2 = await tokenManager.getToken();

      expect(result1).toEqual(mockToken);
      expect(result2).toEqual(mockToken);
      expect(mockGetToken).toHaveBeenCalledTimes(1);
    });

    it("should refresh token when within refresh buffer", async () => {
      const expiringToken = {
        token: "expiring-token",
        expiresOnTimestamp: Date.now() + 60 * 1000,
      };
      const freshToken = {
        token: "fresh-token",
        expiresOnTimestamp: Date.now() + 3600 * 1000,
      };

      mockGetToken.mockResolvedValueOnce(expiringToken);
      mockGetToken.mockResolvedValueOnce(freshToken);

      const manager = new TokenManager({
        refreshBufferMs: 5 * 60 * 1000,
        baseRetryDelayMs: 1,
      });

      await manager.getToken();
      const result = await manager.getToken();

      expect(result).toEqual(freshToken);
      expect(mockGetToken).toHaveBeenCalledTimes(2);
    });

    it("should retry on failure with exponential backoff", async () => {
      const mockToken = {
        token: "test-token",
        expiresOnTimestamp: Date.now() + 3600 * 1000,
      };
      mockGetToken.mockRejectedValueOnce(new Error("AADSTS700024: Token expired"));
      mockGetToken.mockResolvedValueOnce(mockToken);

      const result = await tokenManager.getToken();

      expect(result).toEqual(mockToken);
      expect(mockGetToken).toHaveBeenCalledTimes(2);
    });

    it("should throw after all retry attempts are exhausted", async () => {
      mockGetToken.mockRejectedValue(new Error("AADSTS700024: Token expired"));

      await expect(tokenManager.getToken()).rejects.toThrow(
        "AADSTS700024: Token expired"
      );

      expect(mockGetToken).toHaveBeenCalledTimes(3);
    });

    it("should respect custom maxRetryAttempts", async () => {
      mockGetToken.mockRejectedValue(new Error("Auth failed"));

      const manager = new TokenManager({
        maxRetryAttempts: 5,
        baseRetryDelayMs: 1,
      });

      await expect(manager.getToken()).rejects.toThrow("Auth failed");
      expect(mockGetToken).toHaveBeenCalledTimes(5);
    });
  });

  describe("clearCache", () => {
    it("should force a new token acquisition after clearing cache", async () => {
      const token1 = {
        token: "token-1",
        expiresOnTimestamp: Date.now() + 3600 * 1000,
      };
      const token2 = {
        token: "token-2",
        expiresOnTimestamp: Date.now() + 3600 * 1000,
      };

      mockGetToken.mockResolvedValueOnce(token1);
      mockGetToken.mockResolvedValueOnce(token2);

      const result1 = await tokenManager.getToken();
      expect(result1).toEqual(token1);

      tokenManager.clearCache();

      const result2 = await tokenManager.getToken();
      expect(result2).toEqual(token2);
      expect(mockGetToken).toHaveBeenCalledTimes(2);
    });
  });
});
