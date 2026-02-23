import { AccessToken } from "@azure/identity";
import { describe, expect, it } from "@jest/globals";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { configureWorkItemTools, getParentId, formatWorkItem } from "../../../src/tools/workitems";
import { WebApi } from "azure-devops-node-api";
import { _mockBacklogs, _mockQuery, _mockQueryResults, _mockWorkItem, _mockWorkItemComment, _mockWorkItemComments, _mockWorkItems, _mockWorkItemsForIteration, _mockWorkItemType } from "../../mocks/work-items";

type TokenProviderMock = () => Promise<AccessToken>;
type ConnectionProviderMock = () => Promise<WebApi>;

interface WorkApiMock {
  getBacklogs: jest.Mock;
  getBacklogLevelWorkItems: jest.Mock;
  getPredefinedQueryResults: jest.Mock;
  getTeamIterations: jest.Mock;
  getIterationWorkItems: jest.Mock;
}

interface WorkItemTrackingApiMock {
  getWorkItemsBatch: jest.Mock;
  getWorkItem: jest.Mock;
  getComments: jest.Mock;
  addComment: jest.Mock;
  updateWorkItem: jest.Mock;
  createWorkItem: jest.Mock;
  getWorkItemType: jest.Mock;
  getQuery: jest.Mock;
  queryById: jest.Mock;
}

describe("configureWorkItemTools", () => {
  let server: McpServer;
  let tokenProvider: TokenProviderMock;
  let connectionProvider: ConnectionProviderMock;
  let mockConnection: {
    getWorkApi: jest.Mock;
    getWorkItemTrackingApi: jest.Mock;
  };
  let mockWorkApi: WorkApiMock;
  let mockWorkItemTrackingApi: WorkItemTrackingApiMock;

  beforeEach(() => {
    server = { tool: jest.fn() } as unknown as McpServer;
    tokenProvider = jest.fn();

    mockWorkApi = {
      getBacklogs: jest.fn(),
      getBacklogLevelWorkItems: jest.fn(),
      getPredefinedQueryResults: jest.fn(),
      getTeamIterations: jest.fn(),
      getIterationWorkItems: jest.fn(),
    };

    mockWorkItemTrackingApi = {
      getWorkItemsBatch: jest.fn(),
      getWorkItem: jest.fn(),
      getComments: jest.fn(),
      addComment: jest.fn(),
      updateWorkItem: jest.fn(),
      createWorkItem: jest.fn(),
      getWorkItemType: jest.fn(),
      getQuery: jest.fn(),
      queryById: jest.fn(),
    };

    mockConnection = {
      getWorkApi: jest.fn().mockResolvedValue(mockWorkApi),
      getWorkItemTrackingApi: jest.fn().mockResolvedValue(mockWorkItemTrackingApi),
    };

    connectionProvider = jest.fn().mockResolvedValue(mockConnection);
  });

  describe("tool registration", () => {
    it("registers core tools on the server", () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);
      expect(server.tool as jest.Mock).toHaveBeenCalled();
    });
  });

  describe("list_backlogs tool", () => {
    it("should call getBacklogs API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_list_backlogs"
      );
      if (!call) throw new Error("wit_list_backlogs tool not registered");
      const [, , , handler] = call;

      (mockWorkApi.getBacklogs as jest.Mock).mockResolvedValue([
        _mockBacklogs,
      ]);

      const params = {
        project: "Contoso",
        team: "Fabrikam",
      };

      const result = await handler(params);

      expect(mockWorkApi.getBacklogs).toHaveBeenCalledWith({
        project: params.project,
        team: params.team,
      });

      expect(result.content[0].text).toBe(
        JSON.stringify(
          [
            _mockBacklogs,
          ],
          null,
          2
        )
      );
    });
  });

  describe("list_backlog_work_items tool", () => {
    it("should call getBacklogLevelWorkItems API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_list_backlog_work_items"
      );
      if (!call)
        throw new Error("wit_list_backlog_work_items tool not registered");
      const [, , , handler] = call;

      (mockWorkApi.getBacklogLevelWorkItems as jest.Mock).mockResolvedValue([
        {
          workItems: [
            {
              rel: null,
              source: null,
              target: {
                id: 50,
              },
            },
            {
              rel: null,
              source: null,
              target: {
                id: 49,
              },
            },
          ],
        },
      ]);

      const params = {
        project: "Contoso",
        team: "Fabrikam",
        backlogId: "Microsoft.FeatureCategory",
      };

      const result = await handler(params);

      expect(mockWorkApi.getBacklogLevelWorkItems).toHaveBeenCalledWith(
        { project: params.project, team: params.team },
        params.backlogId
      );

      expect(result.content[0].text).toBe(
        JSON.stringify([
          {
            workItems: [
              {
                rel: null,
                source: null,
                target: {
                  id: 50,
                },
              },
              {
                rel: null,
                source: null,
                target: {
                  id: 49,
                },
              },
            ],
          }],
          null,
          2
        )
      );
    });
  });

  describe("my_work_items tool", () => {
    it("should call getPredefinedQueryResults API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_my_work_items"
      );
      if (!call)
        throw new Error("wit_my_work_items tool not registered");
      const [, , , handler] = call;

      (mockWorkApi.getPredefinedQueryResults as jest.Mock).mockResolvedValue([
        {
          id: "assignedtome",
          name: "Assigned to me",
          url: "https://dev.azure.com/org/project/_apis/work/predefinedQueries/assignedtome",
          webUrl:"https://dev.azure.com/org/project/project/_workitems/assignedtome",
          hasMore: false,
          results: [
            {
              id: 115784,
              url: "https://dev.azure.com/org/_apis/wit/workItems/115784",
            },
            {
              id: 115794,
              url: "https://dev.azure.com/org/_apis/wit/workItems/115794",
            },
            {
              id: 115792,
              url: "https://dev.azure.com/org/_apis/wit/workItems/115792",
            },            
          ],
        },
      ]);

      const params = {
        project: "Contoso",
        type: "assignedtome",
        top: 10,
        includeCompleted: false,
      };

      const result = await handler(params);

      expect(mockWorkApi.getPredefinedQueryResults).toHaveBeenCalledWith(
        params.project,
        params.type,
        params.top,
        params.includeCompleted
      );
      
      expect(result.content[0].text).toBe(
        JSON.stringify([
           {
          id: "assignedtome",
          name: "Assigned to me",
          url: "https://dev.azure.com/org/project/_apis/work/predefinedQueries/assignedtome",
          webUrl:"https://dev.azure.com/org/project/project/_workitems/assignedtome",
          hasMore: false,
          results: [
            {
              id: 115784,
              url: "https://dev.azure.com/org/_apis/wit/workItems/115784",
            },
            {
              id: 115794,
              url: "https://dev.azure.com/org/_apis/wit/workItems/115794",
            },
            {
              id: 115792,
              url: "https://dev.azure.com/org/_apis/wit/workItems/115792",
            },            
          ],
        },],
          null,
          2
        )
      );
    });
  });

  describe("getWorkItemsBatch tool", () => {
    it("should call workItemApi.getWorkItemsBatch API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_get_work_items_batch_by_ids"
      );

      if (!call) throw new Error("wit_get_work_items_batch_by_ids tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.getWorkItemsBatch as jest.Mock).mockResolvedValue([
        _mockWorkItems,
      ]);

      const params = {
        ids: [297, 299, 300],
        project: "Contoso",
      };

      const result = await handler(params);

      expect(mockWorkItemTrackingApi.getWorkItemsBatch).toHaveBeenCalledWith(
        { 
          ids: params.ids, 
          fields: ["System.Id", "System.WorkItemType", "System.Title", "System.State", "System.Parent", "System.Tags"] 
        },
        params.project
      );

      const parsed = JSON.parse(result.content[0].text);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].parentId).toBeNull();
    });
  });

  describe("get_work_item tool", () => {
    it("should call workItemApi.getWorkItem API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_get_work_item"
      );

      if (!call) throw new Error("wit_get_work_item tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.getWorkItem as jest.Mock).mockResolvedValue([
        _mockWorkItem
      ]);

      const params = {
        id: 12,
        fields: undefined,
        asOf: undefined,
        expand: "none",
        project: "Contoso", 
      };

      const result = await handler(params);

      expect(mockWorkItemTrackingApi.getWorkItem).toHaveBeenCalledWith(
        params.id,
        params.fields,
        params.asOf,
        params.expand,
        params.project,     
      );

      expect(result.content[0].text).toBe(
        JSON.stringify(
          [
            _mockWorkItem,
          ],
          null,
          2
        )
      );
    });
  });

  describe("list_work_item_comments tool", () => {
    it("should call workItemApi.getComments API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_list_work_item_comments"
      );

      if (!call)throw new Error("wit_list_work_item_comments tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.getComments as jest.Mock).mockResolvedValue([
        _mockWorkItemComments
      ]);

      const params = {
        project: "Contoso",
        workItemId: 299,
        top: 10,
      };

      const result = await handler(params);

      expect(mockWorkItemTrackingApi.getComments).toHaveBeenCalledWith(
        params.project,
        params.workItemId,
        params.top,      
      );
      
      expect(result.content[0].text).toBe(
        JSON.stringify(
          [
            _mockWorkItemComments,
          ],
          null,
          2
        )
      );
    });
  });

  describe("add_work_item_comment tool", () => {
    it("should call workItemApi.addComment API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_add_work_item_comment"
      );

      if (!call)throw new Error("wit_add_work_item_comment tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.addComment as jest.Mock).mockResolvedValue([
        _mockWorkItemComment,
      ]);

      const params = {
        comment: "hello world!",
        project: "Contoso",
        workItemId: 299,       
      };

      const result = await handler(params);

      expect(mockWorkItemTrackingApi.addComment).toHaveBeenCalledWith(
        {text: params.comment},
        params.project,
        params.workItemId,
      );
      
      expect(result.content[0].text).toBe(
        JSON.stringify(
          [
            _mockWorkItemComment
          ],
          null,
          2
        )
      );
    });
  });

  describe("add_child_work_item tool", () => {
    it("should call workItemApi.add_child_work_item API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_add_child_work_item"
      );

      if (!call)throw new Error("wit_add_child_work_item tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.createWorkItem as jest.Mock).mockResolvedValue([
        _mockWorkItem,
      ]);

      const params = {
        parentId: 299,
        project: "Contoso",
        workItemType: "Task",   
        title: "Sample task",
        description: "This is a sample task",
        areaPath: "Contoso\\Development",
        iterationPath: "Contoso\\Sprint 1",    
      };

        const document = [
          { 
            op: "add", 
            path: "/fields/System.Title", 
            value: params.title 
          },
          { 
            op: "add", 
            path: "/fields/System.Description", 
            value: params.description 
          },       
          {
            op: "add",
            path: "/relations/-",
            value: {
              rel: "System.LinkTypes.Hierarchy-Reverse",
              url: `undefined/${params.project}/_apis/wit/workItems/${params.parentId}`,
            },
          },
          {
            op: "add",
            path: "/fields/System.AreaPath",
            value: params.areaPath,
          },
          {
            op: "add",
            path: "/fields/System.IterationPath",
            value: params.iterationPath,
          }
        ];

      const result = await handler(params);

      expect(mockWorkItemTrackingApi.createWorkItem).toHaveBeenCalledWith(
        null,
        document,
        params.project,
        params.workItemType,
      );
      
      expect(result.content[0].text).toBe(
        JSON.stringify(
          [
            _mockWorkItem
          ],
          null,
          2
        )
      );
    });
  });

  describe("link_work_item_to_pull_request tool", () => {
    it("should call workItemApi.updateWorkItem API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_link_work_item_to_pull_request"
      );

      if (!call)throw new Error("wit_link_work_item_to_pull_request tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.updateWorkItem as jest.Mock).mockResolvedValue([
          _mockWorkItem,
      ]);

      const params = {
        project: "Contoso",
        repositoryId: 12345,
        pullRequestId: 67890,
        workItemId: 131489,
      };

      const artifactPathValue = `${params.project}/${params.repositoryId}/${params.pullRequestId}`;
      const vstfsUrl = `vstfs:///Git/PullRequestId/${encodeURIComponent(artifactPathValue)}`;

      const document = [
        {
          op: "add",
          path: "/relations/-",
          value: {
            rel: "ArtifactLink",
            url: vstfsUrl,
            attributes: {
              name: "Pull Request",
            },
          },
        },
      ];

      const result = await handler(params);

      expect(mockWorkItemTrackingApi.updateWorkItem).toHaveBeenCalledWith(
        {},
        document,
        params.workItemId,
        params.project,       
      );
      
      expect(result.content[0].text).toBe(
        JSON.stringify(
          {
            workItemId: 131489,
            pullRequestId: 67890,
            success: true,
          },
          null,
          2
        )
      );
    });

    it("should handle errors from updateWorkItem and return a descriptive error", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);
      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_link_work_item_to_pull_request"
      );
      
      if (!call) throw new Error("wit_link_work_item_to_pull_request tool not registered");
      
      const [, , , handler] = call;
      (mockWorkItemTrackingApi.updateWorkItem as jest.Mock).mockRejectedValue(new Error("API failure"));
      
      const params = {
        project: "Contoso",
        repositoryId: 12345,
        pullRequestId: 67890,
        workItemId: 131489,
      };
      const result = await handler(params);

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("API failure");
    });

    it("should encode special characters in project and repositoryId for vstfsUrl", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);
      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_link_work_item_to_pull_request"
      );
      if (!call) throw new Error("wit_link_work_item_to_pull_request tool not registered");
      
      const [, , , handler] = call;
      (mockWorkItemTrackingApi.updateWorkItem as jest.Mock).mockResolvedValue([
        _mockWorkItem,
      ]);
      
      const params = {
        project: "Contoso Project",
        repositoryId: "repo/with/slash",
        pullRequestId: 67890,
        workItemId: 131489,
      };
      const artifactPathValue = `${params.project}/${params.repositoryId}/${params.pullRequestId}`;
      const vstfsUrl = `vstfs:///Git/PullRequestId/${encodeURIComponent(artifactPathValue)}`;
      const document = [
        {
          op: "add",
          path: "/relations/-",
          value: {
            rel: "ArtifactLink",
            url: vstfsUrl,
            attributes: {
              name: "Pull Request",
            },
          },
        },
      ];
      await handler(params);
      expect(mockWorkItemTrackingApi.updateWorkItem).toHaveBeenCalledWith(
        {},
        document,
        params.workItemId,
        params.project,
      );
    });
  });

  describe("get_work_items_for_iteration tool", () => {
    it("should call workApi.getIterationWorkItems API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_get_work_items_for_iteration"
      );

      if (!call)throw new Error("wit_get_work_items_for_iterationt tool not registered");
      const [, , , handler] = call;

      (mockWorkApi.getIterationWorkItems as jest.Mock).mockResolvedValue([        
          _mockWorkItemsForIteration,
      ]);

      const params = {
        project: "Contoso",
        team: "Fabrikam",
        iterationId: "6bfde89e-b22e-422e-814a-e8db432f5a58",
      };     

      const result = await handler(params);

      expect(mockWorkApi.getIterationWorkItems).toHaveBeenCalledWith(
        { 
          project: params.project, 
          team: params.team 
        },
        params.iterationId,       
      );
      
      expect(result.content[0].text).toBe(
        JSON.stringify(
          [
            _mockWorkItemsForIteration,
          ],
          null,
          2
        )
      );
    });
  });

  describe("update_work_item tool", () => {
    it("should call workItemApi.updateWorkItem API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_update_work_item"
      );

      if (!call)throw new Error("wit_update_work_item tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.updateWorkItem as jest.Mock).mockResolvedValue([        
          _mockWorkItem,
      ]);

      const params = {
        id : 131489,
        updates: [
          { 
            op: "add",
            path: "/fields/System.Title",
            value: "Updated Sample Task"
          }
        ]
      };     

      const result = await handler(params);

      expect(mockWorkItemTrackingApi.updateWorkItem).toHaveBeenCalledWith(
        null,
        params.updates,
        params.id,      
      );
      
      expect(result.content[0].text).toBe(
        JSON.stringify(
          [
            _mockWorkItem
          ],
          null,
          2
        )
      );
    });
  });

  describe("get_work_item_type tool", () => {
    it("should call workItemApi.getWorkItemType API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_get_work_item_type"
      );

      if (!call)throw new Error("wit_get_work_item_type tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.getWorkItemType as jest.Mock).mockResolvedValue([        
          _mockWorkItemType,
      ]);

      const params = {
       project: "Contoso",
        workItemType: "Bug",
      };     

      const result = await handler(params);

      expect(mockWorkItemTrackingApi.getWorkItemType).toHaveBeenCalledWith(
        params.project,
        params.workItemType,      
      );
      
      expect(result.content[0].text).toBe(
        JSON.stringify(
          [
            _mockWorkItemType
          ],
          null,
          2
        )
      );
    });
  });

  describe("create_work_item tool", () => {
    it("should call workItemApi.createWorkItem API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_create_work_item"
      );

      if (!call)throw new Error("wit_create_work_item tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.createWorkItem as jest.Mock).mockResolvedValue([        
          _mockWorkItem,
      ]);

      const params = {
        project: "Contoso",
        workItemType: "Task",
        fields: [ 
          "System.Title", "Hello World!",
          "System.Description", "This is a sample task",
          "System.AreaPath", "Contoso\\Development",
        ]
      };     

      const document = Object.entries(params.fields).map(([key, value]) => ({
        op: "add",
        path: `/fields/${key}`,
        value,
      }));

      const result = await handler(params);

      expect(mockWorkItemTrackingApi.createWorkItem).toHaveBeenCalledWith(
        null,
        document,
        params.project,
        params.workItemType,     
      );
      
      expect(result.content[0].text).toBe(
        JSON.stringify(
          [
            _mockWorkItem
          ],
          null,
          2
        )
      );
    });
  });

  describe("get_query tool", () => {
    it("should call workItemApi.getQuery API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_get_query"
      );

      if (!call)throw new Error("wit_get_query tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.getQuery as jest.Mock).mockResolvedValue([        
        _mockQuery,
      ]);

      const params = {
        project: "Contoso",
        query: "342f0f44-4069-46b1-a940-3d0468979ceb",
        expand: "none",
        depth: 1,
        includeDeleted: false,
        useIsoDateFormat: false,
      };     

      const result = await handler(params);

      expect(mockWorkItemTrackingApi.getQuery).toHaveBeenCalledWith(
        params.project,
        params.query,
        params.expand,
        params.depth,
        params.includeDeleted,
        params.useIsoDateFormat,      
      );
      
      expect(result.content[0].text).toBe(
        JSON.stringify(
          [
            _mockQuery,
          ],
          null,
          2
        )
      );
    });
  });

  describe("get_query_results_by_id tool", () => {
    it("should call workItemApi.getQueryById API with the correct parameters and return the expected result", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_get_query_results_by_id"
      );

      if (!call)throw new Error("wit_get_query_results_by_id tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.queryById as jest.Mock).mockResolvedValue([        
        _mockQueryResults,
      ]);

      const params = {        
        id: "342f0f44-4069-46b1-a940-3d0468979ceb",
        project: "Contoso",
        team: "Fabrikam",
        timePrecision: false,
        top: 50,
      };     

      const result = await handler(params);

      expect(mockWorkItemTrackingApi.queryById).toHaveBeenCalledWith(
        params.id,
        { project: params.project, team: params.team },
        params.timePrecision,
        params.top     
      );
      
      expect(result.content[0].text).toBe(
        JSON.stringify(
          [
            _mockQueryResults,
          ],
          null,
          2
        )
      );
    });
  });

  describe("getParentId", () => {
    it("should return parent ID when parent relation exists", () => {
      const relations = [
        {
          rel: "System.LinkTypes.Hierarchy-Reverse",
          url: "https://dev.azure.com/org/_apis/wit/workItems/42",
        },
      ];
      expect(getParentId(relations)).toBe(42);
    });

    it("should return undefined when relations is undefined", () => {
      expect(getParentId(undefined)).toBeUndefined();
    });

    it("should return undefined when relations is empty", () => {
      expect(getParentId([])).toBeUndefined();
    });

    it("should return undefined when no parent relation exists", () => {
      const relations = [
        {
          rel: "System.LinkTypes.Related",
          url: "https://dev.azure.com/org/_apis/wit/workItems/99",
        },
      ];
      expect(getParentId(relations)).toBeUndefined();
    });

    it("should return undefined when parent URL has no valid ID", () => {
      const relations = [
        {
          rel: "System.LinkTypes.Hierarchy-Reverse",
          url: "https://dev.azure.com/org/_apis/wit/workItems/notanumber",
        },
      ];
      expect(getParentId(relations)).toBeUndefined();
    });
  });

  describe("formatWorkItem", () => {
    it("should prefer System.Parent field over relations for parentId", () => {
      const workItem = {
        id: 1236,
        fields: { "System.Title": "Test Task", "System.Parent": 200 },
        relations: [
          {
            rel: "System.LinkTypes.Hierarchy-Reverse",
            url: "https://dev.azure.com/org/_apis/wit/workItems/100",
          },
        ],
        url: "https://dev.azure.com/org/_apis/wit/workItems/1236",
      };
      const result = formatWorkItem(workItem);
      expect(result.parentId).toBe(200);
      expect(result.id).toBe(1236);
    });

    it("should fall back to relations when System.Parent is absent", () => {
      const workItem = {
        id: 1236,
        fields: { "System.Title": "Test Task" },
        relations: [
          {
            rel: "System.LinkTypes.Hierarchy-Reverse",
            url: "https://dev.azure.com/org/_apis/wit/workItems/100",
          },
        ],
        url: "https://dev.azure.com/org/_apis/wit/workItems/1236",
      };
      const result = formatWorkItem(workItem);
      expect(result.parentId).toBe(100);
    });

    it("should format work item without relations or System.Parent (null parentId)", () => {
      const workItem = {
        id: 1236,
        fields: { "System.Title": "Orphan Task" },
        url: "https://dev.azure.com/org/_apis/wit/workItems/1236",
      };
      const result = formatWorkItem(workItem);
      expect(result.parentId).toBeNull();
      expect(result.id).toBe(1236);
    });

    it("should format work item with empty relations (null parentId)", () => {
      const workItem = {
        id: 1236,
        fields: { "System.Title": "No Parent Task" },
        relations: [],
        url: "https://dev.azure.com/org/_apis/wit/workItems/1236",
      };
      const result = formatWorkItem(workItem);
      expect(result.parentId).toBeNull();
    });

    it("should read parentId from System.Parent field (typical batch response)", () => {
      const workItem = {
        id: 1236,
        fields: { "System.Title": "Has Parent", "System.Parent": 42 },
        url: "https://dev.azure.com/org/_apis/wit/workItems/1236",
      };
      const result = formatWorkItem(workItem);
      expect(result.parentId).toBe(42);
    });
  });

  describe("getWorkItemsBatch error handling", () => {
    it("should handle API errors gracefully and return error response", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_get_work_items_batch_by_ids"
      );
      if (!call) throw new Error("wit_get_work_items_batch_by_ids tool not registered");
      const [, , , handler] = call;

      (mockWorkItemTrackingApi.getWorkItemsBatch as jest.Mock).mockRejectedValue(
        new Error("API connection failed")
      );

      const params = { ids: [1234, 1235], project: "Contoso" };
      const result = await handler(params);

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("API connection failed");
    });

    it("should safely format batch results with mixed parent/no-parent work items", async () => {
      configureWorkItemTools(server, tokenProvider, connectionProvider);

      const call = (server.tool as jest.Mock).mock.calls.find(
        ([toolName]) => toolName === "wit_get_work_items_batch_by_ids"
      );
      if (!call) throw new Error("wit_get_work_items_batch_by_ids tool not registered");
      const [, , , handler] = call;

      const mixedWorkItems = [
        {
          id: 1234,
          fields: { "System.Title": "Has Parent", "System.Parent": 100 },
          url: "https://dev.azure.com/org/_apis/wit/workItems/1234",
        },
        {
          id: 1236,
          fields: { "System.Title": "No Parent" },
          url: "https://dev.azure.com/org/_apis/wit/workItems/1236",
        },
      ];

      (mockWorkItemTrackingApi.getWorkItemsBatch as jest.Mock).mockResolvedValue(mixedWorkItems);

      const params = { ids: [1234, 1236], project: "Contoso" };
      const result = await handler(params);

      expect(result.isError).toBeUndefined();
      const parsed = JSON.parse(result.content[0].text);
      expect(parsed[0].parentId).toBe(100);
      expect(parsed[1].parentId).toBeNull();
    });
  });

});
