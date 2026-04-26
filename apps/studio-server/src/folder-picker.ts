import { spawn } from "node:child_process";
import { homedir } from "node:os";
import * as path from "node:path";
import * as process from "node:process";

export interface PickDirectoryOptions {
  title?: string | undefined;
  initialDirectory?: string | undefined;
}

export type DirectoryPickerImplementation = (
  options?: PickDirectoryOptions
) => Promise<string | null>;

interface CommandResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

interface ErrorWithCode extends Error {
  code?: string;
}

function runCommand(command: string, args: string[]): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    child.on("error", reject);
    child.on("close", (exitCode) => {
      resolve({
        exitCode,
        stdout,
        stderr
      });
    });
  });
}

function normalizePickedPath(rawPath: string): string | null {
  const trimmedPath = rawPath.trim();

  if (!trimmedPath) {
    return null;
  }

  return path.resolve(trimmedPath);
}

function escapePowerShellString(value: string): string {
  return value.replaceAll("'", "''");
}

function escapeAppleScriptString(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("\"", "\\\"");
}

function isMissingCommandError(error: unknown): error is ErrorWithCode {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function pickDirectoryWindows(options: PickDirectoryOptions): Promise<string | null> {
  const title = escapePowerShellString(options.title ?? "Select a folder");
  const initialDirectory = options.initialDirectory?.trim();
  const initialDirectoryScript = initialDirectory
    ? `$dialog.SelectedPath = '${escapePowerShellString(path.resolve(initialDirectory))}';`
    : "";
  const script = [
    "Add-Type -AssemblyName System.Windows.Forms",
    "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
    "$dialog.UseDescriptionForTitle = $true",
    `$dialog.Description = '${title}'`,
    initialDirectoryScript,
    "if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {",
    "  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
    "  Write-Output $dialog.SelectedPath",
    "}"
  ].filter(Boolean).join("; ");
  const result = await runCommand("powershell.exe", ["-NoProfile", "-STA", "-Command", script]);

  if (result.exitCode !== 0) {
    throw new Error(result.stderr.trim() || "Folder picker failed.");
  }

  return normalizePickedPath(result.stdout);
}

async function pickDirectoryMac(options: PickDirectoryOptions): Promise<string | null> {
  const prompt = escapeAppleScriptString(options.title ?? "Select a folder");
  const command = options.initialDirectory?.trim()
    ? `POSIX path of (choose folder with prompt "${prompt}" default location POSIX file "${escapeAppleScriptString(path.resolve(options.initialDirectory))}")`
    : `POSIX path of (choose folder with prompt "${prompt}")`;

  const result = await runCommand("osascript", ["-e", command]);

  if (result.exitCode === 0) {
    return normalizePickedPath(result.stdout);
  }

  if (result.stderr.includes("User canceled")) {
    return null;
  }

  throw new Error(result.stderr.trim() || "Folder picker failed.");
}

async function pickDirectoryLinux(options: PickDirectoryOptions): Promise<string | null> {
  const title = options.title ?? "Select a folder";
  const initialDirectory = options.initialDirectory?.trim()
    ? `${path.resolve(options.initialDirectory)}${path.sep}`
    : undefined;

  try {
    const zenityResult = await runCommand(
      "zenity",
      [
        "--file-selection",
        "--directory",
        `--title=${title}`,
        ...(initialDirectory ? [`--filename=${initialDirectory}`] : [])
      ]
    );

    if (zenityResult.exitCode === 0) {
      return normalizePickedPath(zenityResult.stdout);
    }

    if (zenityResult.exitCode === 1) {
      return null;
    }
  } catch (error) {
    if (!isMissingCommandError(error)) {
      throw error;
    }
  }

  try {
    const kdialogResult = await runCommand(
      "kdialog",
      [
        "--getexistingdirectory",
        initialDirectory ? path.resolve(initialDirectory) : path.resolve(homedir()),
        "--title",
        title
      ]
    );

    if (kdialogResult.exitCode === 0) {
      return normalizePickedPath(kdialogResult.stdout);
    }

    if (kdialogResult.exitCode === 1) {
      return null;
    }
  } catch (error) {
    if (!isMissingCommandError(error)) {
      throw error;
    }
  }

  throw new Error("No supported folder picker was found on this system.");
}

export function resolveDefaultProjectsDirectory(): string {
  return path.join(homedir(), "Documents", "Tembric");
}

export async function pickDirectory(
  options: PickDirectoryOptions = {}
): Promise<string | null> {
  if (process.platform === "win32") {
    return pickDirectoryWindows(options);
  }

  if (process.platform === "darwin") {
    return pickDirectoryMac(options);
  }

  if (process.platform === "linux") {
    return pickDirectoryLinux(options);
  }

  throw new Error(`Folder picker is not implemented for platform "${process.platform}".`);
}
