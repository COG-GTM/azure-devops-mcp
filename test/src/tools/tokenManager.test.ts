import { AccessToken } from "@azure/identity";
import { describe, expect, it, beforeEach } from "@jest/globals";

jest.mock("@azure/identity", () => {
  const mockGetToken = jest.fn();
  return {
    DefaultAzureCredential: jest.fn().mockImplementation(() => ({
      getToken: mockGetToken,
    })),
    __mockGetToken: mockGetToken,
  };
});

jest.mock("@modelcontextprotocol/sdk/server/mcp.js", () => ({
  McpServer: jest.fn().mockImplementation(() => ({ connect: jest.fn() })),
}));
jest.mock("@modelcontextprotocol/sdk/server/stdio.js", () => ({
  StdioServerTransport: jest.fn(),
}));
jest.mock("azure-devops-node-api", () => ({
  getBearerHandler: jest.fn(),
  WebApi: jest.fn(),
}));
jest.mock("../../../src/prompts", () => ({
  configurePrompts: jest.fn(),
}));
jest.mock("../../../src/tools", () => ({
  configureAllTools: jest.fn(),
}));

const originalArgv = process.argv;

beforeAll(() => {
  process.argv = ["node", "test", "test-org"];
});

afterAll(() => {
  process.argv = originalArgv;
});

describe("Token Management", () => {
  let indexModule: typeof import("../../../src/index");
  let mockGetToken: jest.Mock;

  beforeEach(async () => {
    jest.resetModules();

    jest.mock("@azure/identity", () => {
      const mgToken = jest.fn();
      return {
        DefaultAzureCredential: jest.fn().mockImplementation(() => ({
          getToken: mgToken,
        })),
        __mockGetToken: mgToken,
      };
    });
    jest.mock("@modelcontextprotocol/sdk/server/mcp.js", () => ({
      McpServer: jest.fn().mockImplementation(() => ({ connect: jest.fn() })),
    }));
    jest.mock("@modelcontextprotocol/sdk/server/stdio.js", () => ({
      StdioServerTransport: jest.fn(),
    }));
    jest.mock("azure-devops-node-api", () => ({
      getBearerHandler: jest.fn(),
      WebApi: jest.fn(),
    }));
    jest.mock("../../../src/prompts", () => ({
      configurePrompts: jest.fn(),
    }));
    jest.mock("../../../src/tools", () => ({
      configureAllTools: jest.fn(),
    }));

    indexModule = await import("../../../src/index");
    const identityMock = jest.requireMock("@azure/identity") as { __mockGetToken: jest.Mock };
    mockGetToken = identityMock.__mockGetToken;

    indexModule.resetTokenCacheForTesting();
  });

  describe("isTokenExpiringSoon", () => {
    it("returns false for a token with plenty of time remaining", () => {
      const token: AccessToken = {
        token: "test-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000,
      };
      expect(indexModule.isTokenExpiringSoon(token)).toBe(false);
    });

    it("returns true for a token expiring within the buffer", () => {
      const token: AccessToken = {
        token: "test-token",
        expiresOnTimestamp: Date.now() + 2 * 60 * 1000,
      };
      expect(indexModule.isTokenExpiringSoon(token)).toBe(true);
    });

    it("returns true for an already expired token", () => {
      const token: AccessToken = {
        token: "test-token",
        expiresOnTimestamp: Date.now() - 1000,
      };
      expect(indexModule.isTokenExpiringSoon(token)).toBe(true);
    });
  });

  describe("getAzureDevOpsToken", () => {
    it("fetches a new token when cache is empty", async () => {
      const expectedToken: AccessToken = {
        token: "fresh-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000,
      };
      mockGetToken.mockResolvedValue(expectedToken);

      const result = await indexModule.getAzureDevOpsToken();
      expect(result.token).toBe("fresh-token");
      expect(mockGetToken).toHaveBeenCalledTimes(1);
    });

    it("returns cached token when it has not expired", async () => {
      const expectedToken: AccessToken = {
        token: "cached-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000,
      };
      mockGetToken.mockResolvedValue(expectedToken);

      const first = await indexModule.getAzureDevOpsToken();
      const second = await indexModule.getAzureDevOpsToken();

      expect(first.token).toBe("cached-token");
      expect(second.token).toBe("cached-token");
      expect(mockGetToken).toHaveBeenCalledTimes(1);
    });

    it("retries on failure and succeeds on second attempt", async () => {
      const expectedToken: AccessToken = {
        token: "retry-token",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000,
      };
      mockGetToken
        .mockRejectedValueOnce(new Error("AADSTS700024: Token expired"))
        .mockResolvedValueOnce(expectedToken);

      const result = await indexModule.getAzureDevOpsToken();
      expect(result.token).toBe("retry-token");
      expect(mockGetToken).toHaveBeenCalledTimes(2);
    });

    it("throws after all retries are exhausted", async () => {
      mockGetToken.mockRejectedValue(new Error("AADSTS700024: Token expired"));

      await expect(indexModule.getAzureDevOpsToken()).rejects.toThrow(
        "AADSTS700024: Token expired"
      );
      expect(mockGetToken).toHaveBeenCalledTimes(2);
    });
  });

  describe("getCredential", () => {
    it("returns a singleton credential instance", () => {
      const cred1 = indexModule.getCredential();
      const cred2 = indexModule.getCredential();
      expect(cred1).toBe(cred2);
    });

    it("creates a new credential after reset", () => {
      const cred1 = indexModule.getCredential();
      indexModule.resetTokenCacheForTesting();
      const cred2 = indexModule.getCredential();
      expect(cred1).not.toBe(cred2);
    });
  });

  describe("resetTokenCacheForTesting", () => {
    it("clears cached credential and token", async () => {
      const token1: AccessToken = {
        token: "token-1",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000,
      };
      const token2: AccessToken = {
        token: "token-2",
        expiresOnTimestamp: Date.now() + 60 * 60 * 1000,
      };
      mockGetToken.mockResolvedValueOnce(token1).mockResolvedValueOnce(token2);

      const first = await indexModule.getAzureDevOpsToken();
      expect(first.token).toBe("token-1");

      indexModule.resetTokenCacheForTesting();

      const second = await indexModule.getAzureDevOpsToken();
      expect(second.token).toBe("token-2");
    });
  });
});
