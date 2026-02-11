// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { AccessToken } from "@azure/identity";
import { WebApi } from "azure-devops-node-api";

interface AuthenticatedUserData {
  authenticatedUser: {
    id: string;
    descriptor: string;
    subjectDescriptor: string;
    providerDisplayName: string;
  };
  authorizedUser: {
    id: string;
    descriptor: string;
    subjectDescriptor: string;
    providerDisplayName: string;
  };
  instanceId: string;
  deploymentId: string;
  deploymentType: string;
}

async function getCurrentUserDetails(
  tokenProvider: () => Promise<AccessToken>,
  connectionProvider: () => Promise<WebApi>
): Promise<AuthenticatedUserData> {
  const connection = await connectionProvider();
  const serverUrl = connection.serverUrl;
  if (!serverUrl) {
    throw new Error("Azure DevOps server URL is not configured on the connection.");
  }

  const url = `${serverUrl}/_apis/connectionData`;

  const accessToken = await tokenProvider();
  if (!accessToken?.token) {
    throw new Error(
      "Failed to retrieve authentication token. Ensure credentials are valid and not expired."
    );
  }

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken.token}`,
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    let errorDetail = response.statusText;
    try {
      const errorBody = await response.json();
      errorDetail = errorBody.message ?? errorDetail;
    } catch {
      // response body is not JSON; keep statusText
    }
    throw new Error(
      `Error fetching user details (HTTP ${response.status}): ${errorDetail}`
    );
  }

  const data: AuthenticatedUserData = await response.json();

  if (!data?.authenticatedUser?.id) {
    throw new Error(
      "Authentication response missing required 'authenticatedUser.id' field. The token may be invalid or the user may lack permissions."
    );
  }

  return data;
}

export { getCurrentUserDetails, AuthenticatedUserData };
