import React from "react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import { Typography } from "#/ui/typography";
import type { SettingsFieldSchema } from "#/types/settings";
import type { SettingsFormValues } from "#/utils/sdk-settings-schema";
import { cn } from "#/utils/utils";

export const AI_TUNING_TEMPERATURE_KEY = "llm.temperature";
export const AI_TUNING_TOP_P_KEY = "llm.top_p";

const DEFAULT_TEMPERATURE = 1;
const DEFAULT_TOP_P = 1;
const PRESET_TOLERANCE = 0.051;

const PRESETS = [
  {
    id: "precise",
    labelKey: I18nKey.SETTINGS$AI_TUNING_PRESET_PRECISE,
    temperature: 0.1,
    topP: 0.5,
  },
  {
    id: "balanced",
    labelKey: I18nKey.SETTINGS$AI_TUNING_PRESET_BALANCED,
    temperature: 0.7,
    topP: 0.9,
  },
  {
    id: "creative",
    labelKey: I18nKey.SETTINGS$AI_TUNING_PRESET_CREATIVE,
    temperature: 1.2,
    topP: 1,
  },
] as const;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function readNumber(
  value: string | boolean | undefined,
  fallback: number,
): number {
  if (typeof value === "boolean" || value === undefined || value === "") {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getColdnessPercent(temperature: number): number {
  return Math.round((1 - clamp(temperature, 0, 2) / 2) * 100);
}

interface AiTuningPanelProps {
  temperatureField?: SettingsFieldSchema;
  topPField?: SettingsFieldSchema;
  values: SettingsFormValues;
  isDisabled: boolean;
  onChange: (key: string, value: string) => void;
}

/**
 * Purpose-built control for the LLM sampling parameters that decide how
 * creative or deterministic the model is. Rendered in place of the generic
 * numeric inputs so temperature and Top P read as one "hot/cold" dial with
 * one-click presets.
 */
export function AiTuningPanel({
  temperatureField,
  topPField,
  values,
  isDisabled,
  onChange,
}: AiTuningPanelProps) {
  const { t } = useTranslation("openhands");

  if (!temperatureField && !topPField) return null;

  const temperatureFallback =
    typeof temperatureField?.default === "number"
      ? temperatureField.default
      : DEFAULT_TEMPERATURE;
  const topPFallback =
    typeof topPField?.default === "number" ? topPField.default : DEFAULT_TOP_P;

  const temperature = clamp(
    readNumber(values[AI_TUNING_TEMPERATURE_KEY], temperatureFallback),
    0,
    2,
  );
  const topP = clamp(
    readNumber(values[AI_TUNING_TOP_P_KEY], topPFallback),
    0,
    1,
  );
  const coldness = getColdnessPercent(temperature);

  const activePresetId = PRESETS.find(
    (preset) =>
      Math.abs(preset.temperature - temperature) < PRESET_TOLERANCE &&
      (!topPField || Math.abs(preset.topP - topP) < PRESET_TOLERANCE),
  )?.id;

  const applyPreset = (temperatureValue: number, topPValue: number) => {
    if (temperatureField) {
      onChange(AI_TUNING_TEMPERATURE_KEY, String(temperatureValue));
    }
    if (topPField) {
      onChange(AI_TUNING_TOP_P_KEY, String(topPValue));
    }
  };

  return (
    <div
      data-testid="ai-tuning-panel"
      className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4 xl:col-span-2"
    >
      <div className="flex flex-col gap-1">
        <Typography.Text className="text-sm font-medium text-foreground">
          {t(I18nKey.SETTINGS$AI_TUNING_TITLE)}
        </Typography.Text>
        <Typography.Text className="text-xs leading-5 text-tertiary-alt">
          {t(I18nKey.SETTINGS$AI_TUNING_DESCRIPTION)}
        </Typography.Text>
      </div>

      <div
        role="group"
        aria-label={t(I18nKey.SETTINGS$AI_TUNING_TITLE)}
        className="flex flex-wrap gap-2"
      >
        {PRESETS.map((preset) => {
          const isActive = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`ai-tuning-preset-${preset.id}`}
              aria-pressed={isActive}
              disabled={isDisabled}
              onClick={() => applyPreset(preset.temperature, preset.topP)}
              className={cn(
                "rounded-pill border border-border px-2.5 py-1 text-xs leading-5 text-foreground transition-colors hover:bg-interactive-hover disabled:cursor-not-allowed disabled:opacity-50",
                isActive && "bg-interactive-hover",
              )}
            >
              {t(preset.labelKey)}
            </button>
          );
        })}
      </div>

      {temperatureField ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="ai-tuning-temperature"
              className="text-xs text-foreground"
            >
              {t(I18nKey.SCHEMA$LLM$TEMPERATURE$LABEL)}
            </label>
            <span
              data-testid="ai-tuning-temperature-value"
              className="text-xs tabular-nums text-tertiary-alt"
            >
              {temperature.toFixed(1)}
            </span>
          </div>
          <input
            id="ai-tuning-temperature"
            data-testid="ai-tuning-temperature"
            type="range"
            min={0}
            max={2}
            step={0.1}
            value={temperature}
            disabled={isDisabled}
            aria-label={t(I18nKey.SCHEMA$LLM$TEMPERATURE$LABEL)}
            onChange={(event) =>
              onChange(AI_TUNING_TEMPERATURE_KEY, event.target.value)
            }
            className="w-full accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>
      ) : null}

      {topPField ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="ai-tuning-top-p"
              className="text-xs text-foreground"
            >
              {t(I18nKey.SCHEMA$LLM$TOP_P$LABEL)}
            </label>
            <span
              data-testid="ai-tuning-top-p-value"
              className="text-xs tabular-nums text-tertiary-alt"
            >
              {topP.toFixed(2)}
            </span>
          </div>
          <input
            id="ai-tuning-top-p"
            data-testid="ai-tuning-top-p"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={topP}
            disabled={isDisabled}
            aria-label={t(I18nKey.SCHEMA$LLM$TOP_P$LABEL)}
            onChange={(event) =>
              onChange(AI_TUNING_TOP_P_KEY, event.target.value)
            }
            className="w-full accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-foreground">
            {t(I18nKey.SETTINGS$AI_TUNING_COLDNESS)}
          </span>
          <span
            data-testid="ai-tuning-coldness-value"
            className="text-xs tabular-nums text-tertiary-alt"
          >
            {coldness}%
          </span>
        </div>
        <div
          role="meter"
          aria-label={t(I18nKey.SETTINGS$AI_TUNING_COLDNESS)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={coldness}
          className="h-1.5 w-full overflow-hidden rounded-pill bg-interactive-hover"
        >
          <div
            data-testid="ai-tuning-coldness-fill"
            className="h-full rounded-pill bg-foreground transition-all"
            style={{ width: `${coldness}%` }}
          />
        </div>
      </div>
    </div>
  );
}
