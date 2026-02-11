import { AccessToken } from "@azure/identity";
import { describe, expect, it } from "@jest/globals";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { configureBuildTools } from "../../../src/tools/builds";
import { WebApi } from "azure-devops-node-api";

type TokenProviderMock = () => Promise<AccessToken>;
type ConnectionProviderMock = () => Promise<WebApi>;

interface BuildApiMock {
  getDefinitions: jest.Mock;
  getDefinitionRevisions: jest.Mock;
  getBuilds: jest.Mock;
  getBuildLogs: jest.Mock;
  getBuildLogLines: jest.Mock;
  getBuildChanges: jest.Mock;
  queueBuild: jest.Mock;
  getBuildReport: jest.Mock;
}

describe("configureBuildTools", () => {
  let server: McpServer;
  let tokenProvider: TokenProviderMock;
  let connectionProvider: ConnectionProviderMock;
  let mockConnection: { getBuildApi: jest.Mock };
  let mockBuildApi: BuildApiMock;

  beforeEach(() => {
    server = { tool: jest.fn() } as unknown as McpServer;
    tokenProvider = jest.fn();

    mockBuildApi = {
      getDefinitions: jest.fn(),
      getDefinitionRevisions: jest.fn(),
      getBuilds: jest.fn(),
      getBuildLogs: jest.fn(),
      getBuildLogLines: jest.fn(),
      getBuildChanges: jest.fn(),
      queueBuild: jest.fn(),
      getBuildReport: jest.fn(),
    };

    mockConnection = {
      getBuildApi: jest.fn().mockResolvedValue(mockBuildApi),
    };

    connectionProvider = jest.fn().mockResolvedValue(mockConnection);
  });

  describe("tool registration", () => {
    it("registers all build tools on the server", () => {
      configureBuildTools(server, tokenProvider, connectionProvider);
      expect(server.tool as jest.Mock).toHaveBeenCalledTimes(8);
    });
  });

  describe("build_get_builds tool", () => {
    it("should return builds on success", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_get_builds"
      );

      if (!call) throw new Error("build_get_builds tool not registered");
      const [, , , handler] = call;

      const mockBuilds = [
        { id: 1, buildNumber: "20260211.1", status: "completed" },
        { id: 2, buildNumber: "20260211.2", status: "inProgress" },
      ];
      (mockBuildApi.getBuilds as jest.Mock).mockResolvedValue(mockBuilds);

      const result = await handler({ project: "TestProject" });

      expect(mockBuildApi.getBuilds).toHaveBeenCalled();
      expect(result.content[0].text).toBe(JSON.stringify(mockBuilds, null, 2));
      expect(result.isError).toBeUndefined();
    });

    it("should handle API errors correctly", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_get_builds"
      );

      if (!call) throw new Error("build_get_builds tool not registered");
      const [, , , handler] = call;

      const testError = new Error("Request timeout: operation aborted");
      (mockBuildApi.getBuilds as jest.Mock).mockRejectedValue(testError);

      const result = await handler({ project: "TestProject" });

      expect(mockBuildApi.getBuilds).toHaveBeenCalled();
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Error fetching builds: Request timeout: operation aborted");
    });

    it("should handle null API results correctly", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_get_builds"
      );

      if (!call) throw new Error("build_get_builds tool not registered");
      const [, , , handler] = call;

      (mockBuildApi.getBuilds as jest.Mock).mockResolvedValue(null);

      const result = await handler({ project: "TestProject" });

      expect(mockBuildApi.getBuilds).toHaveBeenCalled();
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe("No builds found");
    });
  });

  describe("build_get_definitions tool", () => {
    it("should return definitions on success", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_get_definitions"
      );

      if (!call) throw new Error("build_get_definitions tool not registered");
      const [, , , handler] = call;

      const mockDefs = [{ id: 1, name: "CI Build" }];
      (mockBuildApi.getDefinitions as jest.Mock).mockResolvedValue(mockDefs);

      const result = await handler({ project: "TestProject" });

      expect(mockBuildApi.getDefinitions).toHaveBeenCalled();
      expect(result.content[0].text).toBe(JSON.stringify(mockDefs, null, 2));
    });

    it("should handle API errors correctly", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_get_definitions"
      );

      if (!call) throw new Error("build_get_definitions tool not registered");
      const [, , , handler] = call;

      (mockBuildApi.getDefinitions as jest.Mock).mockRejectedValue(new Error("Connection refused"));

      const result = await handler({ project: "TestProject" });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Error fetching build definitions: Connection refused");
    });

    it("should handle null API results correctly", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_get_definitions"
      );

      if (!call) throw new Error("build_get_definitions tool not registered");
      const [, , , handler] = call;

      (mockBuildApi.getDefinitions as jest.Mock).mockResolvedValue(null);

      const result = await handler({ project: "TestProject" });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe("No build definitions found");
    });
  });

  describe("build_get_status tool", () => {
    it("should return build status on success", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_get_status"
      );

      if (!call) throw new Error("build_get_status tool not registered");
      const [, , , handler] = call;

      const mockReport = { id: 1, status: "completed" };
      (mockBuildApi.getBuildReport as jest.Mock).mockResolvedValue(mockReport);

      const result = await handler({ project: "TestProject", buildId: 1 });

      expect(mockBuildApi.getBuildReport).toHaveBeenCalledWith("TestProject", 1);
      expect(result.content[0].text).toBe(JSON.stringify(mockReport, null, 2));
    });

    it("should handle API errors correctly", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_get_status"
      );

      if (!call) throw new Error("build_get_status tool not registered");
      const [, , , handler] = call;

      (mockBuildApi.getBuildReport as jest.Mock).mockRejectedValue(new Error("ETIMEDOUT"));

      const result = await handler({ project: "TestProject", buildId: 1 });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Error fetching build status: ETIMEDOUT");
    });

    it("should handle null API results correctly", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_get_status"
      );

      if (!call) throw new Error("build_get_status tool not registered");
      const [, , , handler] = call;

      (mockBuildApi.getBuildReport as jest.Mock).mockResolvedValue(null);

      const result = await handler({ project: "TestProject", buildId: 1 });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe("No build status found");
    });
  });

  describe("build_run_build tool", () => {
    it("should queue build on success", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_run_build"
      );

      if (!call) throw new Error("build_run_build tool not registered");
      const [, , , handler] = call;

      const mockBuild = { id: 123, status: "notStarted" };
      (mockBuildApi.queueBuild as jest.Mock).mockResolvedValue(mockBuild);

      const result = await handler({ project: "TestProject", definitionId: 1 });

      expect(mockBuildApi.queueBuild).toHaveBeenCalled();
      expect(result.content[0].text).toBe(JSON.stringify(mockBuild, null, 2));
    });

    it("should handle API errors correctly", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_run_build"
      );

      if (!call) throw new Error("build_run_build tool not registered");
      const [, , , handler] = call;

      (mockBuildApi.queueBuild as jest.Mock).mockRejectedValue(new Error("Unauthorized"));

      const result = await handler({ project: "TestProject", definitionId: 1 });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Error queuing build: Unauthorized");
    });
  });

  describe("build_get_log tool", () => {
    it("should handle API errors correctly", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_get_log"
      );

      if (!call) throw new Error("build_get_log tool not registered");
      const [, , , handler] = call;

      (mockBuildApi.getBuildLogs as jest.Mock).mockRejectedValue(new Error("Not found"));

      const result = await handler({ project: "TestProject", buildId: 1 });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Error fetching build logs: Not found");
    });
  });

  describe("build_get_changes tool", () => {
    it("should handle API errors correctly", async () => {
      configureBuildTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "build_get_changes"
      );

      if (!call) throw new Error("build_get_changes tool not registered");
      const [, , , handler] = call;

      (mockBuildApi.getBuildChanges as jest.Mock).mockRejectedValue(new Error("Timeout"));

      const result = await handler({ project: "TestProject", buildId: 1 });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Error fetching build changes: Timeout");
    });
  });
});
