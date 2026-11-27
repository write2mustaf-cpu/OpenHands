import { DEFAULT_PYTHON_SERVICE_URL } from "./python-project-service.api";

export const PYTHON_SERVICE_URL_STORAGE_KEY = "openhands.pythonServiceUrl";
export const PYTHON_SERVICE_TOKEN_STORAGE_KEY = "openhands.pythonServiceToken";

export function getStoredPythonServiceUrl(): string {
  try {
    return (
      window.localStorage.getItem(PYTHON_SERVICE_URL_STORAGE_KEY) ??
      DEFAULT_PYTHON_SERVICE_URL
    );
  } catch {
    return DEFAULT_PYTHON_SERVICE_URL;
  }
}

export function setStoredPythonServiceUrl(value: string): void {
  try {
    window.localStorage.setItem(PYTHON_SERVICE_URL_STORAGE_KEY, value);
  } catch {
    // The URL still applies for this session.
  }
}

export function getPythonServiceToken(): string {
  try {
    return (
      window.sessionStorage.getItem(PYTHON_SERVICE_TOKEN_STORAGE_KEY) ?? ""
    );
  } catch {
    return "";
  }
}

export function setPythonServiceToken(token: string): void {
  try {
    if (token) {
      window.sessionStorage.setItem(PYTHON_SERVICE_TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(PYTHON_SERVICE_TOKEN_STORAGE_KEY);
    }
  } catch {
    // The token still applies in memory for this render.
  }
}
