import { AccessToken } from "@azure/identity";
import { describe, expect, it, beforeEach } from "@jest/globals";
import { WebApi } from "azure-devops-node-api";
import { getCurrentUserDetails } from "../../../src/tools/auth";

type TokenProviderMock = () => Promise<AccessToken>;
type ConnectionProviderMock = () => Promise<WebApi>;

describe("getCurrentUserDetails", () => {
  let tokenProvider: TokenProviderMock;
  let connectionProvider: ConnectionProviderMock;
  let mockConnection: { serverUrl: string };
  const consoleSpy = jest.spyOn(console, "error").mockImplementation();

  beforeEach(() => {
    consoleSpy.mockClear();
    mockConnection = { serverUrl: "https://dev.azure.com/testorg" };
    tokenProvider = jest.fn().mockResolvedValue({
      token: "test-token",
      expiresOnTimestamp: Date.now() + 3600000,
    });
    connectionProvider = jest.fn().mockResolvedValue(mockConnection);
  });

  it("should fetch user details successfully", async () => {
    const mockData = { authenticatedUser: { id: "user-1" } };
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(mockData),
    }) as jest.Mock;

    const result = await getCurrentUserDetails(tokenProvider, connectionProvider);
    expect(result).toEqual(mockData);
    expect(global.fetch).toHaveBeenCalledWith(
      "https://dev.azure.com/testorg/_apis/connectionData",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer test-token",
        }),
      })
    );
  });

  it("should throw and log on HTTP error", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      json: jest.fn().mockResolvedValue({ message: "Unauthorized" }),
    }) as jest.Mock;

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Error fetching user details: Unauthorized");
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("[auth] getCurrentUserDetails failed")
    );
  });

  it("should log auth errors with isAuthError=true for AADSTS errors", async () => {
    const authError = new Error("AADSTS700024: token expired");
    tokenProvider = jest.fn().mockRejectedValue(authError);

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("AADSTS700024: token expired");
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("isAuthError=true")
    );
  });

  it("should log non-auth errors with isAuthError=false", async () => {
    const networkError = new Error("Network timeout");
    connectionProvider = jest.fn().mockRejectedValue(networkError);

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Network timeout");
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("isAuthError=false")
    );
  });
});
