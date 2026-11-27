import React from "react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import { BrandButton } from "#/components/features/settings/brand-button";
import { SettingsInput } from "#/components/features/settings/settings-input";
import { SettingsSwitch } from "#/components/features/settings/settings-switch";
import {
  AgentCanvasNative,
  isAndroidNative,
  type DeviceInfo,
  type NetworkStatus,
} from "#/lib/native/agent-canvas-native";
import {
  DEFAULT_PYTHON_SERVICE_URL,
  PythonProjectService,
  PythonServiceError,
  formatBytes,
  type PythonProjectAnalysis,
  type PythonServiceHealth,
} from "#/api/python-service/python-project-service.api";

const SERVICE_URL_STORAGE_KEY = "openhands.pythonServiceUrl";

function storedServiceUrl(): string {
  try {
    return (
      window.localStorage.getItem(SERVICE_URL_STORAGE_KEY) ??
      DEFAULT_PYTHON_SERVICE_URL
    );
  } catch {
    return DEFAULT_PYTHON_SERVICE_URL;
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof PythonServiceError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border-subtle bg-surface-raised p-3">
      <dt className="text-xs text-tertiary-light">{label}</dt>
      <dd className="mt-1 break-words text-sm text-contrast">{value}</dd>
    </div>
  );
}

export function NativeRuntimeSettings() {
  const { t } = useTranslation("openhands");
  const [isAndroid, setIsAndroid] = React.useState(false);
  const [device, setDevice] = React.useState<DeviceInfo | null>(null);
  const [network, setNetwork] = React.useState<NetworkStatus | null>(null);
  const [nativeError, setNativeError] = React.useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [keepAwake, setKeepAwake] = React.useState(false);

  const [serviceUrl, setServiceUrl] = React.useState(storedServiceUrl);
  const [serviceToken, setServiceToken] = React.useState("");
  const [workspacePath, setWorkspacePath] = React.useState("");
  const [health, setHealth] = React.useState<PythonServiceHealth | null>(null);
  const [analysis, setAnalysis] = React.useState<PythonProjectAnalysis | null>(
    null,
  );
  const [pythonError, setPythonError] = React.useState<string | null>(null);
  const [isTesting, setIsTesting] = React.useState(false);
  const [isAnalyzing, setIsAnalyzing] = React.useState(false);

  const refreshNative = React.useCallback(async () => {
    if (!isAndroidNative()) return;
    setIsRefreshing(true);
    setNativeError(null);
    try {
      const [nextDevice, nextNetwork] = await Promise.all([
        AgentCanvasNative.getDeviceInfo(),
        AgentCanvasNative.getNetworkStatus(),
      ]);
      setDevice(nextDevice);
      setNetwork(nextNetwork);
    } catch (error) {
      setNativeError(errorMessage(error));
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    const android = isAndroidNative();
    setIsAndroid(android);
    if (android) void refreshNative();
  }, [refreshNative]);

  const saveServiceUrl = (value: string) => {
    setServiceUrl(value);
    try {
      window.localStorage.setItem(SERVICE_URL_STORAGE_KEY, value);
    } catch {
      // The URL still applies for this session.
    }
  };

  const testService = async () => {
    setIsTesting(true);
    setPythonError(null);
    setHealth(null);
    try {
      const nextHealth = await PythonProjectService.health(
        serviceUrl,
        serviceToken,
      );
      setHealth(nextHealth);
      saveServiceUrl(serviceUrl);
    } catch (error) {
      setPythonError(errorMessage(error));
    } finally {
      setIsTesting(false);
    }
  };

  const analyzeWorkspace = async () => {
    if (!workspacePath.trim()) return;
    setIsAnalyzing(true);
    setPythonError(null);
    setAnalysis(null);
    try {
      const nextAnalysis = await PythonProjectService.analyze(
        serviceUrl,
        workspacePath.trim(),
        { token: serviceToken },
      );
      setAnalysis(nextAnalysis);
      saveServiceUrl(serviceUrl);
    } catch (error) {
      setPythonError(errorMessage(error));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const shareDiagnostics = async () => {
    const report = [
      "OpenHands Agent Canvas diagnostics",
      device
        ? `${device.manufacturer} ${device.model} · Android ${device.androidVersion} · app ${device.appVersion}`
        : "device unavailable",
      network
        ? `network ${network.type} · metered ${network.metered}`
        : "network unavailable",
      health
        ? `python ${health.python} · service ${health.version}`
        : "python service not checked",
      analysis
        ? `workspace ${analysis.root} · ${analysis.file_count} files · ${formatBytes(analysis.total_bytes)}`
        : "workspace not analyzed",
    ].join("\n");
    try {
      await AgentCanvasNative.shareText(
        report,
        t(I18nKey.SETTINGS$NATIVE_SHARE),
      );
    } catch (error) {
      setNativeError(errorMessage(error));
    }
  };

  const toggleKeepAwake = async (enabled: boolean) => {
    try {
      const applied = await AgentCanvasNative.setKeepScreenOn(enabled);
      setKeepAwake(applied);
    } catch (error) {
      setNativeError(errorMessage(error));
    }
  };

  const openAppSettings = async () => {
    try {
      await AgentCanvasNative.openAppSettings();
    } catch (error) {
      setNativeError(errorMessage(error));
    }
  };

  return (
    <div className="flex flex-col gap-6" data-testid="native-runtime-settings">
      <section className="rounded-lg border border-border bg-base-secondary p-5">
        <h3 className="text-base font-medium text-contrast">
          {t(I18nKey.SETTINGS$NATIVE_DEVICE_TITLE)}
        </h3>
        <p className="mt-1 text-sm leading-5 text-tertiary-light">
          {t(I18nKey.SETTINGS$NATIVE_DEVICE_DESCRIPTION)}
        </p>

        {!isAndroid ? (
          <p className="mt-4 rounded-md bg-surface-raised p-3 text-sm text-tertiary-light">
            {t(I18nKey.SETTINGS$NATIVE_NOT_ANDROID)}
          </p>
        ) : (
          <>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <Metric
                label={t(I18nKey.SETTINGS$NATIVE_DEVICE_TITLE)}
                value={
                  device
                    ? `${device.manufacturer} ${device.model} · Android ${device.androidVersion}`
                    : "—"
                }
              />
              <Metric
                label={t(I18nKey.COMMON$STATUS)}
                value={
                  network
                    ? `${network.type}${network.connected ? "" : " · offline"}`
                    : "—"
                }
              />
              <Metric
                label={t(I18nKey.SETTINGS$APP_UPDATE_VERSION_LABEL)}
                value={
                  device ? `${device.appVersion} (${device.versionCode})` : "—"
                }
              />
              <Metric
                label={t(I18nKey.SETTINGS$LANGUAGE)}
                value={device?.locale ?? "—"}
              />
            </dl>

            {nativeError && (
              <p role="alert" className="mt-3 text-sm text-danger">
                {nativeError}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <BrandButton
                variant="secondary"
                type="button"
                isDisabled={isRefreshing}
                onClick={() => void refreshNative()}
              >
                {t(I18nKey.BUTTON$REFRESH)}
              </BrandButton>
              <BrandButton
                variant="secondary"
                type="button"
                isDisabled={!device}
                onClick={() => void shareDiagnostics()}
              >
                {t(I18nKey.SETTINGS$NATIVE_SHARE)}
              </BrandButton>
              <BrandButton
                variant="secondary"
                type="button"
                onClick={() => void openAppSettings()}
              >
                {t(I18nKey.SETTINGS$NATIVE_OPEN_SETTINGS)}
              </BrandButton>
            </div>

            <div className="mt-4">
              <SettingsSwitch
                testId="keep-screen-on-switch"
                isToggled={keepAwake}
                onToggle={(enabled) => void toggleKeepAwake(enabled)}
              >
                {t(I18nKey.SETTINGS$NATIVE_KEEP_AWAKE)}
              </SettingsSwitch>
            </div>
          </>
        )}
      </section>

      <section className="rounded-lg border border-border bg-base-secondary p-5">
        <h3 className="text-base font-medium text-contrast">
          {t(I18nKey.SETTINGS$PYTHON_TITLE)}
        </h3>
        <p className="mt-1 text-sm leading-5 text-tertiary-light">
          {t(I18nKey.SETTINGS$PYTHON_DESCRIPTION)}
        </p>

        <div className="mt-4 flex flex-col gap-4">
          <SettingsInput
            testId="python-service-url-input"
            name="python-service-url"
            type="url"
            label={t(I18nKey.SETTINGS$BASE_URL)}
            value={serviceUrl}
            onChange={saveServiceUrl}
            inputDir="ltr"
            placeholder={DEFAULT_PYTHON_SERVICE_URL}
          />
          <SettingsInput
            testId="python-service-token-input"
            name="python-service-token"
            type="password"
            label={t(I18nKey.AUTOMATIONS$GIT_SYNC$FIELD_TOKEN)}
            value={serviceToken}
            onChange={setServiceToken}
            inputDir="ltr"
            showOptionalTag
          />
          <SettingsInput
            testId="python-workspace-path-input"
            name="python-workspace-path"
            type="text"
            label={t(I18nKey.AUTOMATIONS$GIT_SYNC$FIELD_PATH)}
            value={workspacePath}
            onChange={setWorkspacePath}
            inputDir="ltr"
          />

          <div className="flex flex-wrap gap-3">
            <BrandButton
              variant="secondary"
              type="button"
              isDisabled={isTesting}
              onClick={() => void testService()}
            >
              {t(I18nKey.MCP$TEST_BUTTON)}
            </BrandButton>
            <BrandButton
              variant="primary"
              type="button"
              isDisabled={isAnalyzing || !workspacePath.trim()}
              onClick={() => void analyzeWorkspace()}
            >
              {isAnalyzing
                ? t(I18nKey.SETTINGS$PYTHON_ANALYZING)
                : t(I18nKey.SETTINGS$PYTHON_ANALYZE)}
            </BrandButton>
          </div>

          {health && (
            <p
              className="text-sm text-feedback-success"
              data-testid="python-service-health"
            >
              {`${t(I18nKey.STATUS$CONNECTED)} · Python ${health.python}${
                health.version ? ` · ${health.version}` : ""
              }`}
            </p>
          )}

          {pythonError && (
            <p role="alert" className="text-sm text-danger">
              {pythonError}
            </p>
          )}

          {analysis && (
            <div className="flex flex-col gap-3" data-testid="python-analysis">
              <dl className="grid gap-3 sm:grid-cols-2">
                <Metric
                  label={t(I18nKey.COMMON$FILES)}
                  value={analysis.file_count.toLocaleString()}
                />
                <Metric
                  label={t(I18nKey.SETTINGS$PYTHON_SIZE)}
                  value={formatBytes(analysis.total_bytes)}
                />
                <Metric
                  label={t(I18nKey.SETTINGS$PYTHON_LANGUAGES)}
                  value={
                    analysis.languages.length
                      ? analysis.languages
                          .slice(0, 5)
                          .map((item) => `${item.name} (${item.files})`)
                          .join(", ")
                      : "—"
                  }
                />
                <Metric
                  label={t(I18nKey.SETTINGS$PYTHON_SYMBOLS)}
                  value={(analysis.symbols?.total ?? 0).toLocaleString()}
                />
                <Metric
                  label={t(I18nKey.CONVERSATION$OVERVIEW_GIT)}
                  value={
                    analysis.git.is_repo
                      ? `${analysis.git.branch ?? "—"} · ${analysis.git.files.length} ${t(I18nKey.SETTINGS$PYTHON_DIRTY)}`
                      : "—"
                  }
                />
              </dl>
              {analysis.stack.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {analysis.stack.map((item) => (
                    <span
                      key={item}
                      className="rounded-full border border-border-subtle px-2.5 py-1 text-xs text-tertiary-light"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
