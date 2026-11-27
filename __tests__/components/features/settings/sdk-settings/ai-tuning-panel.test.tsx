import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AiTuningPanel } from "#/components/features/settings/sdk-settings/ai-tuning-panel";
import { SettingsFieldSchema } from "#/types/settings";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const buildField = (key: string): SettingsFieldSchema => ({
  key,
  label: key,
  section: "llm",
  section_label: "LLM",
  value_type: "number",
  default: null,
  choices: [],
  depends_on: [],
  prominence: "minor",
  secret: false,
  required: false,
});

const temperatureField = buildField("llm.temperature");
const topPField = buildField("llm.top_p");

describe("AiTuningPanel", () => {
  it("shows the temperature, Top P, and derived coldness", () => {
    render(
      <AiTuningPanel
        temperatureField={temperatureField}
        topPField={topPField}
        values={{ "llm.temperature": "0.7", "llm.top_p": "0.9" }}
        isDisabled={false}
        onChange={() => {}}
      />,
    );

    expect(screen.getByTestId("ai-tuning-temperature-value")).toHaveTextContent(
      "0.7",
    );
    expect(screen.getByTestId("ai-tuning-top-p-value")).toHaveTextContent(
      "0.90",
    );
    expect(screen.getByTestId("ai-tuning-coldness-value")).toHaveTextContent(
      "65%",
    );
  });

  it("applies a preset to both sampling parameters", () => {
    const onChange = vi.fn();
    render(
      <AiTuningPanel
        temperatureField={temperatureField}
        topPField={topPField}
        values={{ "llm.temperature": "0.7", "llm.top_p": "0.9" }}
        isDisabled={false}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByTestId("ai-tuning-preset-creative"));

    expect(onChange).toHaveBeenCalledWith("llm.temperature", "1.2");
    expect(onChange).toHaveBeenCalledWith("llm.top_p", "1");
  });

  it("reports slider changes as string form values", () => {
    const onChange = vi.fn();
    render(
      <AiTuningPanel
        temperatureField={temperatureField}
        topPField={topPField}
        values={{ "llm.temperature": "0.7", "llm.top_p": "0.9" }}
        isDisabled={false}
        onChange={onChange}
      />,
    );

    fireEvent.change(screen.getByTestId("ai-tuning-temperature"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByTestId("ai-tuning-top-p"), {
      target: { value: "0.5" },
    });

    expect(onChange).toHaveBeenCalledWith("llm.temperature", "0");
    expect(onChange).toHaveBeenCalledWith("llm.top_p", "0.5");
  });

  it("hides Top P when the schema does not expose it", () => {
    render(
      <AiTuningPanel
        temperatureField={temperatureField}
        values={{ "llm.temperature": "0.7" }}
        isDisabled={false}
        onChange={() => {}}
      />,
    );

    expect(screen.queryByTestId("ai-tuning-top-p")).not.toBeInTheDocument();
  });

  it("disables the controls when the form is read-only", () => {
    render(
      <AiTuningPanel
        temperatureField={temperatureField}
        topPField={topPField}
        values={{ "llm.temperature": "0.7", "llm.top_p": "0.9" }}
        isDisabled
        onChange={() => {}}
      />,
    );

    expect(screen.getByTestId("ai-tuning-temperature")).toBeDisabled();
    expect(screen.getByTestId("ai-tuning-top-p")).toBeDisabled();
    expect(screen.getByTestId("ai-tuning-preset-precise")).toBeDisabled();
  });

  it("updates coldness as the temperature rises", () => {
    const { rerender } = render(
      <AiTuningPanel
        temperatureField={temperatureField}
        values={{ "llm.temperature": "0" }}
        isDisabled={false}
        onChange={() => {}}
      />,
    );

    expect(screen.getByTestId("ai-tuning-coldness-value")).toHaveTextContent(
      "100%",
    );

    rerender(
      <AiTuningPanel
        temperatureField={temperatureField}
        values={{ "llm.temperature": "2" }}
        isDisabled={false}
        onChange={() => {}}
      />,
    );

    expect(screen.getByTestId("ai-tuning-coldness-value")).toHaveTextContent(
      "0%",
    );
  });
});
