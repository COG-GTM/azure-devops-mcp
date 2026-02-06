// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { AccessToken } from "@azure/identity";
import { WebApi } from "azure-devops-node-api";

const TOKEN_EXPIRY_BUFFER_MS = 5 * 60 * 1000;
const MAX_RETRY_ATTEMPTS = 3;

function isTokenExpired(token: AccessToken): boolean {
  const now = Date.now();
  const expiresOn = token.expiresOnTimestamp;
  return now >= expiresOn - TOKEN_EXPIRY_BUFFER_MS;
}

async function getValidToken(tokenProvider: () => Promise<AccessToken>): Promise<string> {
  let token = await tokenProvider();
  
  if (isTokenExpired(token)) {
    console.error("[auth] Token expired or expiring soon, requesting fresh token");
    token = await tokenProvider();
    
    if (isTokenExpired(token)) {
      console.error("[auth] Fresh token is still expired");
      throw new Error("Unable to obtain a valid access token. The token is expired.");
    }
  }
  
  return token.token;
}

async function getCurrentUserDetails(tokenProvider: () => Promise<AccessToken>, connectionProvider: () => Promise<WebApi>) {
  const connection = await connectionProvider();
  const url = `${connection.serverUrl}/_apis/connectionData`;
  
  let lastError: Error | null = null;
  
  for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    try {
      const token = await getValidToken(tokenProvider);
      
      console.error(`[auth] Fetching user details (attempt ${attempt}/${MAX_RETRY_ATTEMPTS})`);
      
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        if (response.status === 401) {
          console.error(`[auth] Authentication failed (401) on attempt ${attempt}: ${data.message || "Unauthorized"}`);
          lastError = new Error(`Authentication failed: ${data.message || "The access token is invalid or expired"}`);
          continue;
        }
        throw new Error(`Error fetching user details: ${data.message}`);
      }
      
      console.error("[auth] Successfully fetched user details");
      return data;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error(`[auth] Error on attempt ${attempt}: ${errorMessage}`);
      
      if (errorMessage.includes("token") && errorMessage.toLowerCase().includes("expired")) {
        lastError = error instanceof Error ? error : new Error(errorMessage);
        continue;
      }
      
      throw error;
    }
  }
  
  console.error(`[auth] All ${MAX_RETRY_ATTEMPTS} attempts failed`);
  throw lastError || new Error("Failed to fetch user details after multiple attempts");
}

export { getCurrentUserDetails, isTokenExpired, getValidToken };
