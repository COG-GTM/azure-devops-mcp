#!/usr/bin/env node

// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as azdev from "azure-devops-node-api";
import { AccessToken, DefaultAzureCredential } from "@azure/identity";
import { configurePrompts } from "./prompts.js";
import { configureAllTools } from "./tools.js";
import { userAgent } from "./utils.js";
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
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const MAX_TOKEN_RETRIES = 2;

let cachedCredential: DefaultAzureCredential | null = null;
let cachedToken: AccessToken | null = null;

function getCredential(): DefaultAzureCredential {
  if (!cachedCredential) {
    process.env.AZURE_TOKEN_CREDENTIALS = "dev";
    cachedCredential = new DefaultAzureCredential(); // CodeQL [SM05138] resolved by explicitly setting AZURE_TOKEN_CREDENTIALS
    console.error(JSON.stringify({ level: "INFO", component: "auth", message: "DefaultAzureCredential initialized" }));
  }
  return cachedCredential;
}

function isTokenExpiringSoon(token: AccessToken): boolean {
  const expiresOnMs = token.expiresOnTimestamp;
  const now = Date.now();
  return (expiresOnMs - now) < TOKEN_REFRESH_BUFFER_MS;
}

async function getAzureDevOpsToken(): Promise<AccessToken> {
  if (cachedToken && !isTokenExpiringSoon(cachedToken)) {
    return cachedToken;
  }

  const credential = getCredential();
  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= MAX_TOKEN_RETRIES; attempt++) {
    try {
      console.error(JSON.stringify({ level: "INFO", component: "auth", message: "Requesting access token", attempt, scope: AZURE_DEVOPS_SCOPE }));
      const token = await credential.getToken(AZURE_DEVOPS_SCOPE);
      cachedToken = token;
      console.error(JSON.stringify({ level: "INFO", component: "auth", message: "Access token acquired", expiresOn: new Date(token.expiresOnTimestamp).toISOString() }));
      return token;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      console.error(JSON.stringify({ level: "ERROR", component: "auth", message: "Token acquisition failed", attempt, error: lastError.message }));

      if (attempt < MAX_TOKEN_RETRIES) {
        cachedCredential = null;
        cachedToken = null;
        console.error(JSON.stringify({ level: "WARN", component: "auth", message: "Resetting credential for retry", nextAttempt: attempt + 1 }));
        const credential2 = getCredential();
        void credential2;
      }
    }
  }

  throw lastError ?? new Error("Failed to acquire Azure DevOps token after retries");
}

async function getAzureDevOpsClient(): Promise<azdev.WebApi> {
  const token = await getAzureDevOpsToken();
  const authHandler = azdev.getBearerHandler(token.token);
  const connection = new azdev.WebApi(orgUrl, authHandler, undefined, {
    productName: "AzureDevOps.MCP",
    productVersion: packageVersion,
    userAgent: userAgent
  });
  return connection;
}

export { cachedToken, cachedCredential, isTokenExpiringSoon, getAzureDevOpsToken, getAzureDevOpsClient, getCredential, TOKEN_REFRESH_BUFFER_MS, MAX_TOKEN_RETRIES, AZURE_DEVOPS_SCOPE };

export function resetTokenCacheForTesting(): void {
  cachedCredential = null;
  cachedToken = null;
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
