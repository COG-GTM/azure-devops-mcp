import { AccessToken } from "@azure/identity";
import { describe, expect, it } from "@jest/globals";
import { WebApi } from "azure-devops-node-api";
import { getCurrentUserDetails } from "../../../src/tools/auth";

type TokenProviderMock = () => Promise<AccessToken>;
type ConnectionProviderMock = () => Promise<WebApi>;

const mockConnectionData = {
  authenticatedUser: {
    id: "d291b0c4-a05c-4ea6-8df1-4b41d5f39eff",
    descriptor: "aad.YTkzODFkODY",
    subjectDescriptor: "aad.YTkzODFkODY",
    providerDisplayName: "Test User",
  },
  authorizedUser: {
    id: "d291b0c4-a05c-4ea6-8df1-4b41d5f39eff",
    descriptor: "aad.YTkzODFkODY",
    subjectDescriptor: "aad.YTkzODFkODY",
    providerDisplayName: "Test User",
  },
  instanceId: "instance-1",
  deploymentId: "deployment-1",
  deploymentType: "hosted",
};

describe("getCurrentUserDetails", () => {
  let tokenProvider: TokenProviderMock;
  let connectionProvider: ConnectionProviderMock;
  let mockConnection: { serverUrl: string };

  beforeEach(() => {
    tokenProvider = jest.fn().mockResolvedValue({
      token: "mock-token-value",
      expiresOnTimestamp: Date.now() + 3600000,
    });

    mockConnection = {
      serverUrl: "https://dev.azure.com/testorg",
    };

    connectionProvider = jest.fn().mockResolvedValue(mockConnection);

    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("should return authenticated user data on successful API call", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(mockConnectionData),
    });

    const result = await getCurrentUserDetails(tokenProvider, connectionProvider);

    expect(result).toEqual(mockConnectionData);
    expect(result.authenticatedUser.id).toBe("d291b0c4-a05c-4ea6-8df1-4b41d5f39eff");
    expect(global.fetch).toHaveBeenCalledWith(
      "https://dev.azure.com/testorg/_apis/connectionData",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer mock-token-value",
        }),
      })
    );
  });

  it("should throw when tokenProvider returns null token", async () => {
    tokenProvider = jest.fn().mockResolvedValue({ token: null });

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Failed to retrieve authentication token");
  });

  it("should throw when tokenProvider returns undefined", async () => {
    tokenProvider = jest.fn().mockResolvedValue(undefined);

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Failed to retrieve authentication token");
  });

  it("should throw when server URL is not configured", async () => {
    mockConnection.serverUrl = "";
    connectionProvider = jest.fn().mockResolvedValue(mockConnection);

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Azure DevOps server URL is not configured");
  });

  it("should throw with HTTP status on non-ok response", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: jest.fn().mockResolvedValue({ message: "Invalid token" }),
    });

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Error fetching user details (HTTP 401): Invalid token");
  });

  it("should handle non-JSON error response body gracefully", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
      json: jest.fn().mockRejectedValue(new Error("not JSON")),
    });

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Error fetching user details (HTTP 503): Service Unavailable");
  });

  it("should throw when response is missing authenticatedUser.id", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        authenticatedUser: { descriptor: "aad.test" },
        authorizedUser: { id: "some-id" },
      }),
    });

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Authentication response missing required 'authenticatedUser.id' field");
  });

  it("should throw when response has null authenticatedUser", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        authenticatedUser: null,
        authorizedUser: null,
      }),
    });

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Authentication response missing required 'authenticatedUser.id' field");
  });

  it("should throw when connectionProvider rejects", async () => {
    connectionProvider = jest.fn().mockRejectedValue(new Error("Connection failed"));

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Connection failed");
  });
});
