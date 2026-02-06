import { AccessToken } from "@azure/identity";
import { describe, expect, it } from "@jest/globals";
import { getCurrentUserDetails, isTokenExpired, getValidToken } from "../../../src/tools/auth";
import { WebApi } from "azure-devops-node-api";

type TokenProviderMock = () => Promise<AccessToken>;
type ConnectionProviderMock = () => Promise<WebApi>;

describe("auth module", () => {
  let tokenProvider: TokenProviderMock;
  let connectionProvider: ConnectionProviderMock;
  let mockConnection: { serverUrl: string };

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
    
    mockConnection = {
      serverUrl: "https://dev.azure.com/testorg"
    };
    
    connectionProvider = jest.fn().mockResolvedValue(mockConnection);
  });

  describe("isTokenExpired", () => {
    it("should return false for a valid token with time remaining", () => {
      const token: AccessToken = {
        token: "valid-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000
      };
      
      expect(isTokenExpired(token)).toBe(false);
    });

    it("should return true for an expired token", () => {
      const token: AccessToken = {
        token: "expired-token",
        expiresOnTimestamp: Date.now() - 1000
      };
      
      expect(isTokenExpired(token)).toBe(true);
    });

    it("should return true for a token expiring within the buffer period (5 minutes)", () => {
      const token: AccessToken = {
        token: "expiring-soon-token",
        expiresOnTimestamp: Date.now() + 2 * 60 * 1000
      };
      
      expect(isTokenExpired(token)).toBe(true);
    });

    it("should return false for a token expiring just after the buffer period", () => {
      const token: AccessToken = {
        token: "valid-token",
        expiresOnTimestamp: Date.now() + 6 * 60 * 1000
      };
      
      expect(isTokenExpired(token)).toBe(false);
    });
  });

  describe("getValidToken", () => {
    it("should return token string for a valid token", async () => {
      const validToken: AccessToken = {
        token: "valid-token-string",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000
      };
      
      tokenProvider = jest.fn().mockResolvedValue(validToken);
      
      const result = await getValidToken(tokenProvider);
      
      expect(result).toBe("valid-token-string");
      expect(tokenProvider).toHaveBeenCalledTimes(1);
    });

    it("should request a fresh token when the current token is expired", async () => {
      const expiredToken: AccessToken = {
        token: "expired-token",
        expiresOnTimestamp: Date.now() - 1000
      };
      
      const freshToken: AccessToken = {
        token: "fresh-token-string",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000
      };
      
      tokenProvider = jest.fn()
        .mockResolvedValueOnce(expiredToken)
        .mockResolvedValueOnce(freshToken);
      
      const result = await getValidToken(tokenProvider);
      
      expect(result).toBe("fresh-token-string");
      expect(tokenProvider).toHaveBeenCalledTimes(2);
    });

    it("should throw an error when fresh token is also expired", async () => {
      const expiredToken: AccessToken = {
        token: "expired-token",
        expiresOnTimestamp: Date.now() - 1000
      };
      
      tokenProvider = jest.fn().mockResolvedValue(expiredToken);
      
      await expect(getValidToken(tokenProvider)).rejects.toThrow(
        "Unable to obtain a valid access token. The token is expired."
      );
      expect(tokenProvider).toHaveBeenCalledTimes(2);
    });
  });

  describe("getCurrentUserDetails", () => {
    it("should successfully fetch user details with a valid token", async () => {
      const validToken: AccessToken = {
        token: "valid-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000
      };
      
      tokenProvider = jest.fn().mockResolvedValue(validToken);
      
      const mockUserData = {
        authenticatedUser: {
          id: "user-123",
          displayName: "Test User"
        }
      };
      
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue(mockUserData)
      });
      
      const result = await getCurrentUserDetails(tokenProvider, connectionProvider);
      
      expect(result).toEqual(mockUserData);
      expect(global.fetch).toHaveBeenCalledWith(
        "https://dev.azure.com/testorg/_apis/connectionData",
        expect.objectContaining({
          method: "GET",
          headers: expect.objectContaining({
            Authorization: "Bearer valid-token"
          })
        })
      );
    });

    it("should retry on 401 authentication error", async () => {
      const validToken: AccessToken = {
        token: "valid-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000
      };
      
      tokenProvider = jest.fn().mockResolvedValue(validToken);
      
      const mockUserData = {
        authenticatedUser: {
          id: "user-123",
          displayName: "Test User"
        }
      };
      
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce({
          ok: false,
          status: 401,
          json: jest.fn().mockResolvedValue({ message: "Token expired" })
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: jest.fn().mockResolvedValue(mockUserData)
        });
      
      const result = await getCurrentUserDetails(tokenProvider, connectionProvider);
      
      expect(result).toEqual(mockUserData);
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it("should throw error after max retry attempts on persistent 401", async () => {
      const validToken: AccessToken = {
        token: "valid-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000
      };
      
      tokenProvider = jest.fn().mockResolvedValue(validToken);
      
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 401,
        json: jest.fn().mockResolvedValue({ message: "The access token has expired" })
      });
      
      await expect(getCurrentUserDetails(tokenProvider, connectionProvider)).rejects.toThrow(
        "Authentication failed: The access token has expired"
      );
      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it("should throw immediately on non-401 errors", async () => {
      const validToken: AccessToken = {
        token: "valid-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000
      };
      
      tokenProvider = jest.fn().mockResolvedValue(validToken);
      
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 500,
        json: jest.fn().mockResolvedValue({ message: "Internal server error" })
      });
      
      await expect(getCurrentUserDetails(tokenProvider, connectionProvider)).rejects.toThrow(
        "Error fetching user details: Internal server error"
      );
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it("should retry on token expired error message in exception", async () => {
      const validToken: AccessToken = {
        token: "valid-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000
      };
      
      tokenProvider = jest.fn().mockResolvedValue(validToken);
      
      const mockUserData = {
        authenticatedUser: {
          id: "user-123",
          displayName: "Test User"
        }
      };
      
      (global.fetch as jest.Mock)
        .mockRejectedValueOnce(new Error("TokenCredentialAuthenticationError: The access token has expired"))
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: jest.fn().mockResolvedValue(mockUserData)
        });
      
      const result = await getCurrentUserDetails(tokenProvider, connectionProvider);
      
      expect(result).toEqual(mockUserData);
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
  });
});
