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

const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const MAX_RETRY_ATTEMPTS = 3;
const INITIAL_RETRY_DELAY_MS = 1000;
const ADO_SCOPE = "499b84ac-1321-427f-aa17-267ca6975798/.default";

let cachedCredential: DefaultAzureCredential | null = null;
let cachedToken: AccessToken | null = null;

function getCredential(): DefaultAzureCredential {
  if (!cachedCredential) {
    process.env.AZURE_TOKEN_CREDENTIALS = "dev";
    cachedCredential = new DefaultAzureCredential(); // CodeQL [SM05138] resolved by explicitly setting AZURE_TOKEN_CREDENTIALS
  }
  return cachedCredential;
}

function isTokenExpiringSoon(token: AccessToken): boolean {
  const expiresOnMs = token.expiresOnTimestamp;
  const now = Date.now();
  return (expiresOnMs - now) <= TOKEN_REFRESH_BUFFER_MS;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquireTokenWithRetry(): Promise<AccessToken> {
  const credential = getCredential();
  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    try {
      const token = await credential.getToken(ADO_SCOPE);
      console.error(`[auth] Access token acquired | expiresOn=${new Date(token.expiresOnTimestamp).toISOString()}, attempt=${attempt}`);
      return token;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      console.error(`[auth] Token acquisition failed (attempt ${attempt}/${MAX_RETRY_ATTEMPTS}) | error=${lastError.message}`);
      if (attempt < MAX_RETRY_ATTEMPTS) {
        const delay = INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt - 1);
        console.error(`[auth] Retrying in ${delay}ms`);
        await sleep(delay);
      }
    }
  }

  throw lastError ?? new Error("Token acquisition failed after retries");
}

async function getAzureDevOpsToken(): Promise<AccessToken> {
  if (cachedToken && !isTokenExpiringSoon(cachedToken)) {
    return cachedToken;
  }

  if (cachedToken) {
    console.error(`[auth] Token expiring soon, refreshing | expiresOn=${new Date(cachedToken.expiresOnTimestamp).toISOString()}`);
  }

  cachedToken = await acquireTokenWithRetry();
  return cachedToken;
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

export { acquireTokenWithRetry, isTokenExpiringSoon, getCredential, cachedToken, cachedCredential, TOKEN_REFRESH_BUFFER_MS, MAX_RETRY_ATTEMPTS, INITIAL_RETRY_DELAY_MS, ADO_SCOPE };
export function _resetTokenCacheForTesting(): void {
  cachedToken = null;
  cachedCredential = null;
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
