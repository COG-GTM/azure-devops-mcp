// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { AccessToken, TokenCredential } from "@azure/identity";

const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const MAX_RETRY_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 1000;

export class TokenManager {
  private cachedToken: AccessToken | null = null;
  private credential: TokenCredential;
  private scope: string;

  constructor(credential: TokenCredential, scope: string) {
    this.credential = credential;
    this.scope = scope;
  }

  private isTokenExpiringSoon(token: AccessToken): boolean {
    return Date.now() >= token.expiresOnTimestamp - TOKEN_REFRESH_BUFFER_MS;
  }

  private async sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async getToken(): Promise<AccessToken> {
    if (this.cachedToken && !this.isTokenExpiringSoon(this.cachedToken)) {
      return this.cachedToken;
    }

    let lastError: Error | undefined;
    for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
      try {
        const token = await this.credential.getToken(this.scope);
        if (!token) {
          throw new Error("Credential returned null token");
        }
        if (this.isTokenExpiringSoon(token)) {
          console.error(
            JSON.stringify({
              level: "WARN",
              component: "auth",
              message: "Acquired token is already near expiration",
              expiresOnTimestamp: token.expiresOnTimestamp,
              attempt,
            })
          );
        }
        this.cachedToken = token;
        console.error(
          JSON.stringify({
            level: "INFO",
            component: "auth",
            message: "Access token acquired successfully",
            expiresOnTimestamp: token.expiresOnTimestamp,
            attempt,
          })
        );
        return token;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        console.error(
          JSON.stringify({
            level: "ERROR",
            component: "auth",
            message: "Token acquisition failed",
            error: lastError.message,
            attempt,
            maxAttempts: MAX_RETRY_ATTEMPTS,
          })
        );
        if (attempt < MAX_RETRY_ATTEMPTS) {
          const delay = BASE_RETRY_DELAY_MS * Math.pow(2, attempt - 1);
          await this.sleep(delay);
        }
      }
    }

    throw new Error(
      `Failed to acquire Azure DevOps token after ${MAX_RETRY_ATTEMPTS} attempts: ${lastError?.message}`
    );
  }

  resetCache(): void {
    this.cachedToken = null;
  }
}
