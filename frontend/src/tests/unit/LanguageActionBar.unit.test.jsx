import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { speakText } from "../../api";
import LanguageActionBar from "../../components/LanguageActionBar";

describe("LanguageActionBar component (unit)", () => {
  it("triggers translate, custom language input, listen, reset, and stop speaking", () => {
    const onChangeTargetLanguage = vi.fn();
    const onTranslate = vi.fn();
    const onListen = vi.fn();
    const onResetOriginal = vi.fn();

    render(
      <LanguageActionBar
        targetLanguage="Hindi"
        onChangeTargetLanguage={onChangeTargetLanguage}
        onTranslate={onTranslate}
        onListen={onListen}
        hasTranslation={true}
        onResetOriginal={onResetOriginal}
      />
    );

    const select = screen.getByLabelText("Select Language");
    fireEvent.change(select, { target: { value: "Punjabi" } });
    expect(onChangeTargetLanguage).toHaveBeenCalledWith("Punjabi");

    fireEvent.click(screen.getByText("🌐 Translate"));
    expect(onTranslate).toHaveBeenCalledWith("Hindi");

    fireEvent.change(select, { target: { value: "__custom__" } });
    const customInput = screen.getByPlaceholderText("Type any language...");
    fireEvent.change(customInput, { target: { value: "French" } });
    expect(onChangeTargetLanguage).toHaveBeenLastCalledWith("French");

    fireEvent.click(screen.getByText("🔊 Listen"));
    expect(onListen).toHaveBeenCalledWith("French");

    fireEvent.click(screen.getByText("Show Original"));
    expect(onResetOriginal).toHaveBeenCalledTimes(1);

    expect(screen.queryByText("⏹ Stop")).not.toBeInTheDocument();

    act(() => {
      speakText("Sample craft description", "en-IN");
    });

    const stopBtn = screen.getByText("⏹ Stop");
    fireEvent.click(stopBtn);
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();
    expect(screen.queryByText("⏹ Stop")).not.toBeInTheDocument();
  });
});
