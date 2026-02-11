import { AccessToken } from "@azure/identity";
import { describe, expect, it, beforeEach } from "@jest/globals";
import { WebApi } from "azure-devops-node-api";
import { acquireTokenWithRetry, getCurrentUserDetails } from "../../../src/tools/auth";

type TokenProviderMock = jest.Mock<Promise<AccessToken>>;
type ConnectionProviderMock = jest.Mock<Promise<WebApi>>;

const mockToken: AccessToken = {
  token: "mock-token-value",
  expiresOnTimestamp: Date.now() + 3600000,
};

describe("acquireTokenWithRetry", () => {
  let tokenProvider: TokenProviderMock;

  beforeEach(() => {
    tokenProvider = jest.fn();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("returns token on first successful attempt", async () => {
    tokenProvider.mockResolvedValue(mockToken);

    const result = await acquireTokenWithRetry(tokenProvider);

    expect(result).toBe(mockToken);
    expect(tokenProvider).toHaveBeenCalledTimes(1);
  });

  it("retries and succeeds on second attempt", async () => {
    tokenProvider
      .mockRejectedValueOnce(new Error("The access token has expired"))
      .mockResolvedValueOnce(mockToken);

    const result = await acquireTokenWithRetry(tokenProvider, 3);

    expect(result).toBe(mockToken);
    expect(tokenProvider).toHaveBeenCalledTimes(2);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("token_acquisition_failed")
    );
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("token_retry_succeeded")
    );
  });

  it("throws after exhausting all retries", async () => {
    const error = new Error("The access token has expired");
    tokenProvider.mockRejectedValue(error);

    await expect(acquireTokenWithRetry(tokenProvider, 3)).rejects.toThrow(
      "The access token has expired"
    );
    expect(tokenProvider).toHaveBeenCalledTimes(3);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("token_acquisition_exhausted")
    );
  });

  it("logs structured JSON on each failure", async () => {
    tokenProvider
      .mockRejectedValueOnce(new Error("expired"))
      .mockResolvedValueOnce(mockToken);

    await acquireTokenWithRetry(tokenProvider, 2);

    const errorCalls = (console.error as jest.Mock).mock.calls;
    const failureLog = errorCalls.find(
      (call) => typeof call[0] === "string" && call[0].includes("token_acquisition_failed")
    );
    expect(failureLog).toBeDefined();
    const parsed = JSON.parse(failureLog![0]);
    expect(parsed.level).toBe("warn");
    expect(parsed.event).toBe("token_acquisition_failed");
    expect(parsed.attempt).toBe(1);
    expect(parsed.error).toBe("expired");
  });

  it("handles non-Error throwables", async () => {
    tokenProvider
      .mockRejectedValueOnce("string error")
      .mockResolvedValueOnce(mockToken);

    const result = await acquireTokenWithRetry(tokenProvider, 2);

    expect(result).toBe(mockToken);
    const errorCalls = (console.error as jest.Mock).mock.calls;
    const failureLog = errorCalls.find(
      (call) => typeof call[0] === "string" && call[0].includes("token_acquisition_failed")
    );
    const parsed = JSON.parse(failureLog![0]);
    expect(parsed.error).toBe("string error");
  });
});

describe("getCurrentUserDetails", () => {
  let tokenProvider: TokenProviderMock;
  let connectionProvider: ConnectionProviderMock;
  let mockConnection: { serverUrl: string };

  beforeEach(() => {
    tokenProvider = jest.fn().mockResolvedValue(mockToken);
    mockConnection = { serverUrl: "https://dev.azure.com/testorg" };
    connectionProvider = jest.fn().mockResolvedValue(mockConnection);
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("returns user details on successful fetch", async () => {
    const userData = { authenticatedUser: { id: "user-123", displayName: "Test User" } };
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(userData),
    }) as jest.Mock;

    const result = await getCurrentUserDetails(tokenProvider, connectionProvider);

    expect(result).toEqual(userData);
    expect(global.fetch).toHaveBeenCalledWith(
      "https://dev.azure.com/testorg/_apis/connectionData",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: `Bearer ${mockToken.token}`,
        }),
      })
    );
  });

  it("throws and logs on non-ok response", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: jest.fn().mockResolvedValue({ message: "Unauthorized" }),
    }) as jest.Mock;

    await expect(
      getCurrentUserDetails(tokenProvider, connectionProvider)
    ).rejects.toThrow("Error fetching user details: Unauthorized");

    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("user_details_fetch_failed")
    );
  });

  it("retries token acquisition on failure before fetching", async () => {
    tokenProvider
      .mockRejectedValueOnce(new Error("expired"))
      .mockResolvedValueOnce(mockToken);

    const userData = { authenticatedUser: { id: "user-456" } };
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(userData),
    }) as jest.Mock;

    const result = await getCurrentUserDetails(tokenProvider, connectionProvider);

    expect(result).toEqual(userData);
    expect(tokenProvider).toHaveBeenCalledTimes(2);
  });
});
