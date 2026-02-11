// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { AccessToken } from "@azure/identity";
import { WebApi } from "azure-devops-node-api";

async function getCurrentUserDetails(tokenProvider: () => Promise<AccessToken>, connectionProvider: () => Promise<WebApi>) {
  const connection = await connectionProvider();
  const url = `${connection.serverUrl}/_apis/connectionData`;
  const accessToken = await tokenProvider();
  if (!accessToken || !accessToken.token) {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Token is null or missing token value",
        service: "auth-service",
        operation: "getCurrentUserDetails",
        timestamp: new Date().toISOString(),
      })
    );
    throw new Error(
      "Authentication token is null or expired. Unable to fetch user details. " +
      "Please re-authenticate using 'az login'."
    );
  }
  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken.token}`,
      "Content-Type": "application/json",
    },
  });
  const data = await response.json();
  if (!response.ok) {
    console.error(
      JSON.stringify({
        level: "error",
        message: "Failed to fetch user details from Azure DevOps",
        service: "auth-service",
        operation: "getCurrentUserDetails",
        statusCode: response.status,
        timestamp: new Date().toISOString(),
      })
    );
    throw new Error(`Error fetching user details: ${data.message}`);
  }
  return data;
}

export { getCurrentUserDetails };
