// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { AccessToken } from "@azure/identity";
import { WebApi } from "azure-devops-node-api";

async function getCurrentUserDetails(tokenProvider: () => Promise<AccessToken>, connectionProvider: () => Promise<WebApi>) {
  try {
    const connection = await connectionProvider();
    const url = `${connection.serverUrl}/_apis/connectionData`;
    const token = (await tokenProvider()).token;
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(`Error fetching user details: ${data.message}`);
    }
    return data;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const isAuthError = message.includes("TokenCredentialAuthenticationError") ||
      message.includes("AADSTS") ||
      message.includes("access token");
    console.error(`[auth] getCurrentUserDetails failed | isAuthError=${isAuthError}, error=${message}`);
    throw error;
  }
}

export { getCurrentUserDetails };
