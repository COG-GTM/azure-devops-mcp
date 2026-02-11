import { AccessToken } from "@azure/identity";
import { describe, expect, it } from "@jest/globals";
import { WebApi } from "azure-devops-node-api";
import { getCurrentUserDetails } from "../../../src/tools/auth";

type TokenProviderMock = () => Promise<AccessToken>;
type ConnectionProviderMock = () => Promise<WebApi>;

const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

describe("getCurrentUserDetails", () => {
  let tokenProvider: TokenProviderMock;
  let connectionProvider: ConnectionProviderMock;
  let mockConnection: { serverUrl: string };

  beforeEach(() => {
    jest.clearAllMocks();

    mockConnection = {
      serverUrl: "https://dev.azure.com/testorg",
    };

    connectionProvider = jest.fn().mockResolvedValue(mockConnection) as unknown as ConnectionProviderMock;
  });

  it("should throw when tokenProvider returns null", async () => {
    tokenProvider = jest.fn().mockResolvedValue(null) as unknown as TokenProviderMock;

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Authentication token is null or expired");
  });

  it("should throw when token value is empty", async () => {
    tokenProvider = jest.fn().mockResolvedValue({
      token: "",
      expiresOnTimestamp: Date.now(),
    }) as unknown as TokenProviderMock;

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Authentication token is null or expired");
  });

  it("should successfully fetch user details with valid token", async () => {
    const mockUserData = {
      authenticatedUser: { id: "user-123", providerDisplayName: "Test User" },
    };

    tokenProvider = jest.fn().mockResolvedValue({
      token: "valid-token-123",
      expiresOnTimestamp: Date.now() + 3600000,
    }) as unknown as TokenProviderMock;

    mockFetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(mockUserData),
    });

    const result = await getCurrentUserDetails(tokenProvider, connectionProvider);

    expect(result).toEqual(mockUserData);
    expect(mockFetch).toHaveBeenCalledWith(
      "https://dev.azure.com/testorg/_apis/connectionData",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer valid-token-123",
        }),
      })
    );
  });

  it("should throw and log when API returns error response", async () => {
    tokenProvider = jest.fn().mockResolvedValue({
      token: "valid-token-123",
      expiresOnTimestamp: Date.now() + 3600000,
    }) as unknown as TokenProviderMock;

    mockFetch.mockResolvedValue({
      ok: false,
      status: 401,
      json: jest.fn().mockResolvedValue({ message: "Unauthorized" }),
    });

    const consoleSpy = jest.spyOn(console, "error").mockImplementation();

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Error fetching user details: Unauthorized");

    expect(consoleSpy).toHaveBeenCalled();
    const logCall = consoleSpy.mock.calls.find((call) => {
      const parsed = JSON.parse(call[0] as string);
      return parsed.operation === "getCurrentUserDetails" && parsed.statusCode === 401;
    });
    expect(logCall).toBeDefined();

    consoleSpy.mockRestore();
  });

  it("should log structured error when token is null", async () => {
    tokenProvider = jest.fn().mockResolvedValue(null) as unknown as TokenProviderMock;

    const consoleSpy = jest.spyOn(console, "error").mockImplementation();

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow();

    expect(consoleSpy).toHaveBeenCalled();
    const logCall = consoleSpy.mock.calls[0][0] as string;
    const parsed = JSON.parse(logCall);
    expect(parsed.level).toBe("error");
    expect(parsed.service).toBe("auth-service");
    expect(parsed.operation).toBe("getCurrentUserDetails");

    consoleSpy.mockRestore();
  });
});
