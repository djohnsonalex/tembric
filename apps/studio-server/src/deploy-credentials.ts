import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, platform } from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface DeployCredentialKey {
  projectId: string;
  remoteRuntimeUrl: string;
}

export interface DeployCredentialStore {
  storageKind: "secure" | "session";
  canPersist: boolean;
  get(key: DeployCredentialKey): Promise<string | undefined>;
  set(key: DeployCredentialKey, deployToken: string): Promise<void>;
  delete(key: DeployCredentialKey): Promise<void>;
}

function normalizeCredentialKey(key: DeployCredentialKey): string {
  return createHash("sha256")
    .update(`${key.projectId}\0${key.remoteRuntimeUrl}`)
    .digest("hex");
}

export function createMemoryDeployCredentialStore(): DeployCredentialStore {
  const values = new Map<string, string>();

  return {
    storageKind: "session",
    canPersist: false,
    async get(key) {
      return values.get(normalizeCredentialKey(key));
    },
    async set(key, deployToken) {
      values.set(normalizeCredentialKey(key), deployToken);
    },
    async delete(key) {
      values.delete(normalizeCredentialKey(key));
    }
  };
}

function getWindowsCredentialDirectory(): string {
  const localAppData = process.env.LOCALAPPDATA ?? path.join(homedir(), "AppData", "Local");
  return path.join(localAppData, "Tembric", "credentials");
}

function getCredentialFilePath(key: DeployCredentialKey): string {
  return path.join(getWindowsCredentialDirectory(), `${normalizeCredentialKey(key)}.json`);
}

async function runPowerShell(script: string, env: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      env: {
        ...process.env,
        ...env
      },
      windowsHide: true,
      maxBuffer: 1024 * 1024
    }
  );

  return stdout.trim();
}

function createWindowsDpapiDeployCredentialStore(): DeployCredentialStore {
  return {
    storageKind: "secure",
    canPersist: true,
    async get(key) {
      const credentialPath = getCredentialFilePath(key);
      let payload: { encrypted_token?: string };

      try {
        payload = JSON.parse(await readFile(credentialPath, "utf8")) as typeof payload;
      } catch {
        return undefined;
      }

      if (!payload.encrypted_token) {
        return undefined;
      }

      return runPowerShell(
        [
          "Add-Type -AssemblyName System.Security;",
          "$encrypted=[Convert]::FromBase64String($env:TEMBRIC_CREDENTIAL_BLOB);",
          "$bytes=[Security.Cryptography.ProtectedData]::Unprotect($encrypted,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);",
          "[System.Text.Encoding]::UTF8.GetString($bytes)"
        ].join(""),
        {
          TEMBRIC_CREDENTIAL_BLOB: payload.encrypted_token
        }
      );
    },
    async set(key, deployToken) {
      const encryptedToken = await runPowerShell(
        [
          "Add-Type -AssemblyName System.Security;",
          "$bytes=[System.Text.Encoding]::UTF8.GetBytes($env:TEMBRIC_CREDENTIAL_VALUE);",
          "$encrypted=[Security.Cryptography.ProtectedData]::Protect($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);",
          "[Convert]::ToBase64String($encrypted)"
        ].join(""),
        {
          TEMBRIC_CREDENTIAL_VALUE: deployToken
        }
      );

      await mkdir(getWindowsCredentialDirectory(), { recursive: true });
      await writeFile(
        getCredentialFilePath(key),
        JSON.stringify({
          encrypted_token: encryptedToken,
          updated_at: new Date().toISOString()
        }, null, 2),
        "utf8"
      );
    },
    async delete(key) {
      await rm(getCredentialFilePath(key), { force: true });
    }
  };
}

export function createDefaultDeployCredentialStore(): DeployCredentialStore {
  if (platform() === "win32") {
    return createWindowsDpapiDeployCredentialStore();
  }

  return createMemoryDeployCredentialStore();
}
