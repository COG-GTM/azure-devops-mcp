// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { AccessToken, DefaultAzureCredential } from "@azure/identity";

const AZURE_DEVOPS_SCOPE = "499b84ac-1321-427f-aa17-267ca6975798/.default";
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const MAX_RETRY_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 1000;

interface TokenManagerOptions {
  refreshBufferMs?: number;
  maxRetryAttempts?: number;
  baseRetryDelayMs?: number;
}

export class TokenManager {
  private credential: DefaultAzureCredential;
  private cachedToken: AccessToken | null = null;
  private refreshBufferMs: number;
  private maxRetryAttempts: number;
  private baseRetryDelayMs: number;

  constructor(options?: TokenManagerOptions) {
    process.env.AZURE_TOKEN_CREDENTIALS = "dev";
    this.credential = new DefaultAzureCredential();
    this.refreshBufferMs = options?.refreshBufferMs ?? TOKEN_REFRESH_BUFFER_MS;
    this.maxRetryAttempts = options?.maxRetryAttempts ?? MAX_RETRY_ATTEMPTS;
    this.baseRetryDelayMs = options?.baseRetryDelayMs ?? BASE_RETRY_DELAY_MS;
  }

  private isTokenExpiredOrExpiring(): boolean {
    if (!this.cachedToken) {
      return true;
    }
    const now = Date.now();
    const expiresAtMs = this.cachedToken.expiresOnTimestamp;
    return now >= expiresAtMs - this.refreshBufferMs;
  }

  private async delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async getToken(): Promise<AccessToken> {
    if (!this.isTokenExpiredOrExpiring() && this.cachedToken) {
      return this.cachedToken;
    }

    let lastError: Error = new Error("Token acquisition failed");

    for (let attempt = 1; attempt <= this.maxRetryAttempts; attempt++) {
      try {
        const token = await this.credential.getToken(AZURE_DEVOPS_SCOPE);
        this.cachedToken = token;
        if (attempt > 1) {
          console.error(
            `[auth] Token acquired after ${attempt} attempts | expiresOn=${new Date(token.expiresOnTimestamp).toISOString()}`
          );
        }
        return token;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        console.error(
          `[auth] Token acquisition attempt ${attempt}/${this.maxRetryAttempts} failed | error=${lastError.message}`
        );

        if (attempt < this.maxRetryAttempts) {
          const delayMs = this.baseRetryDelayMs * Math.pow(2, attempt - 1);
          console.error(`[auth] Retrying in ${delayMs}ms`);
          await this.delay(delayMs);

          this.credential = new DefaultAzureCredential();
        }
      }
    }

    console.error(
      `[auth] Token acquisition failed after ${this.maxRetryAttempts} attempts`
    );
    throw lastError;
  }

  clearCache(): void {
    this.cachedToken = null;
  }
}
