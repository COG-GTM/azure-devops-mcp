// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { AccessToken, DefaultAzureCredential } from "@azure/identity";

const AZURE_DEVOPS_SCOPE = "499b84ac-1321-427f-aa17-267ca6975798/.default";
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const MAX_RETRY_ATTEMPTS = 3;
const INITIAL_RETRY_DELAY_MS = 1000;

let cachedCredential: DefaultAzureCredential | null = null;
let cachedToken: AccessToken | null = null;

function getCredential(): DefaultAzureCredential {
  if (!cachedCredential) {
    process.env.AZURE_TOKEN_CREDENTIALS = "dev";
    cachedCredential = new DefaultAzureCredential(); // CodeQL [SM05138] resolved by explicitly setting AZURE_TOKEN_CREDENTIALS
    console.error(`[${new Date().toISOString()}] INFO [auth] DefaultAzureCredential initialized`);
  }
  return cachedCredential;
}

function isTokenExpiringSoon(token: AccessToken): boolean {
  const now = Date.now();
  const expiresOnMs = token.expiresOnTimestamp;
  return (expiresOnMs - now) < TOKEN_REFRESH_BUFFER_MS;
}

async function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function acquireTokenWithRetry(): Promise<AccessToken> {
  const credential = getCredential();
  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    try {
      const token = await credential.getToken(AZURE_DEVOPS_SCOPE);
      console.error(
        `[${new Date().toISOString()}] INFO [auth] Access token acquired successfully | ` +
        `expiresOn=${new Date(token.expiresOnTimestamp).toISOString()}, attempt=${attempt}`
      );
      return token;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      console.error(
        `[${new Date().toISOString()}] WARN [auth] Token acquisition attempt ${attempt}/${MAX_RETRY_ATTEMPTS} failed | ` +
        `error=${lastError.message}`
      );
      if (attempt < MAX_RETRY_ATTEMPTS) {
        const delayMs = INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt - 1);
        console.error(
          `[${new Date().toISOString()}] INFO [auth] Retrying in ${delayMs}ms`
        );
        await delay(delayMs);
      }
    }
  }

  console.error(
    `[${new Date().toISOString()}] ERROR [auth] Token acquisition failed after ${MAX_RETRY_ATTEMPTS} attempts | ` +
    `error=${lastError?.message}`
  );
  throw lastError;
}

async function getAzureDevOpsToken(): Promise<AccessToken> {
  if (cachedToken && !isTokenExpiringSoon(cachedToken)) {
    return cachedToken;
  }

  if (cachedToken) {
    console.error(
      `[${new Date().toISOString()}] INFO [auth] Token expiring soon, refreshing | ` +
      `expiresOn=${new Date(cachedToken.expiresOnTimestamp).toISOString()}`
    );
  }

  cachedToken = await acquireTokenWithRetry();
  return cachedToken;
}

function resetTokenCache(): void {
  cachedToken = null;
  cachedCredential = null;
}

export {
  getAzureDevOpsToken,
  acquireTokenWithRetry,
  isTokenExpiringSoon,
  getCredential,
  resetTokenCache,
  AZURE_DEVOPS_SCOPE,
  TOKEN_REFRESH_BUFFER_MS,
  MAX_RETRY_ATTEMPTS,
  INITIAL_RETRY_DELAY_MS,
};
