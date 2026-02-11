// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { AccessToken } from "@azure/identity";
import { packageVersion } from "./version.js";

export const apiVersion = "7.2-preview.1";
export const batchApiVersion = "5.0";
export const userAgent = `AzureDevOps.MCP/${packageVersion} (local)`

export const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;

export function isTokenExpiringSoon(token: AccessToken, bufferMs: number = TOKEN_REFRESH_BUFFER_MS): boolean {
  const expiresOnMs = token.expiresOnTimestamp;
  return Date.now() >= expiresOnMs - bufferMs;
}
