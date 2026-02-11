// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { AccessToken } from "@azure/identity";
import { WebApi } from "azure-devops-node-api";

const MAX_TOKEN_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 1000;

async function acquireTokenWithRetry(
  tokenProvider: () => Promise<AccessToken>,
  maxRetries: number = MAX_TOKEN_RETRIES
): Promise<AccessToken> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const token = await tokenProvider();
      if (attempt > 1) {
        console.error(
          JSON.stringify({
            level: "info",
            event: "token_retry_succeeded",
            attempt,
          })
        );
      }
      return token;
    } catch (error: unknown) {
      lastError = error;
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      console.error(
        JSON.stringify({
          level: "warn",
          event: "token_acquisition_failed",
          attempt,
          maxRetries,
          error: errorMessage,
        })
      );
      if (attempt < maxRetries) {
        const delay = BASE_RETRY_DELAY_MS * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  console.error(
    JSON.stringify({
      level: "error",
      event: "token_acquisition_exhausted",
      maxRetries,
    })
  );
  throw lastError;
}

async function getCurrentUserDetails(
  tokenProvider: () => Promise<AccessToken>,
  connectionProvider: () => Promise<WebApi>
) {
  const connection = await connectionProvider();
  const url = `${connection.serverUrl}/_apis/connectionData`;
  const accessToken = await acquireTokenWithRetry(tokenProvider);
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
        event: "user_details_fetch_failed",
        status: response.status,
        message: data.message,
      })
    );
    throw new Error(`Error fetching user details: ${data.message}`);
  }
  return data;
}

export { getCurrentUserDetails, acquireTokenWithRetry };
