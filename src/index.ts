#!/usr/bin/env node

// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as azdev from "azure-devops-node-api";
import { AccessToken, DefaultAzureCredential } from "@azure/identity";
import { configurePrompts } from "./prompts.js";
import { configureAllTools } from "./tools.js";
import { userAgent, isTokenExpiringSoon, TOKEN_REFRESH_BUFFER_MS } from "./utils.js";
import { packageVersion } from "./version.js";
const args = process.argv.slice(2);
if (args.length === 0) {  console.error(
    "Usage: mcp-server-azuredevops <organization_name>"
  );
  process.exit(1);
}

export const orgName = args[0];
const orgUrl = "https://dev.azure.com/" + orgName;

const AZURE_DEVOPS_SCOPE = "499b84ac-1321-427f-aa17-267ca6975798/.default";
const MAX_RETRY_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1000;

process.env.AZURE_TOKEN_CREDENTIALS = "dev";
const credential = new DefaultAzureCredential(); // CodeQL [SM05138] resolved by explicitly setting AZURE_TOKEN_CREDENTIALS

let cachedToken: AccessToken | null = null;

async function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function getAzureDevOpsToken(): Promise<AccessToken> {
  if (cachedToken && !isTokenExpiringSoon(cachedToken)) {
    return cachedToken;
  }

  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    try {
      console.error(`[auth] Requesting access token from Azure AD (attempt ${attempt}/${MAX_RETRY_ATTEMPTS})`);
      const token = await credential.getToken(AZURE_DEVOPS_SCOPE);
      cachedToken = token;
      console.error(`[auth] Access token acquired successfully | expiresOn=${new Date(token.expiresOnTimestamp).toISOString()}`);
      return token;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      console.error(`[auth] Token acquisition failed (attempt ${attempt}/${MAX_RETRY_ATTEMPTS}) | error=${lastError.message}`);
      if (attempt < MAX_RETRY_ATTEMPTS) {
        await delay(RETRY_DELAY_MS * attempt);
      }
    }
  }

  cachedToken = null;
  throw lastError ?? new Error("Token acquisition failed after all retry attempts");
}

async function getAzureDevOpsClient() : Promise<azdev.WebApi> {
  const token = await getAzureDevOpsToken();
  const authHandler = azdev.getBearerHandler(token.token);
  const connection = new azdev.WebApi(orgUrl, authHandler, undefined, {
    productName: "AzureDevOps.MCP",
    productVersion: packageVersion,
    userAgent: userAgent
  });
  return connection;
}


async function main() {
  const server = new McpServer({
    name: "Azure DevOps MCP Server",
    version: packageVersion,
  });

  configurePrompts(server);
  
  configureAllTools(
    server,
    getAzureDevOpsToken,
    getAzureDevOpsClient
  );

  const transport = new StdioServerTransport();
  console.log("Azure DevOps MCP Server version : " + packageVersion);
  await server.connect(transport);
}

main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});
