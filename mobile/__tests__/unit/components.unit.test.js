import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import * as Speech from "expo-speech";
import { speakText } from "../../src/api";
import LanguageActionBar from "../../src/components/LanguageActionBar";
import LanguageDropdown from "../../src/components/LanguageDropdown";
import { INTERFACE_LANGUAGES } from "../../src/i18n";

describe("mobile reusable components (unit)", () => {
  it("LanguageDropdown renders compact trigger and lets user pick an interface language", async () => {
    const onChange = jest.fn();
    const { getByLabelText, getByText, queryByText } = await render(
      <LanguageDropdown languages={INTERFACE_LANGUAGES.slice(0, 5)} value="en" onChange={onChange} variant="light" />
    );

    const trigger = getByLabelText("Interface Language Selector");
    await fireEvent.press(trigger);
    expect(getByText("Select Interface Language")).toBeTruthy();

    await fireEvent.press(getByText("हिन्दी (Hindi)"));
    expect(onChange).toHaveBeenCalledWith("hi");
    expect(queryByText("Select Interface Language")).toBeNull();
  });

  it("LanguageActionBar handles target chips, custom language, translate, listen, stop, and reset", async () => {
    const onChangeTargetLanguage = jest.fn();
    const onTranslate = jest.fn();
    const onListen = jest.fn();
    const onResetOriginal = jest.fn();

    const { getByText, getByPlaceholderText, queryByText } = await render(
      <LanguageActionBar
        targetLanguage="Hindi"
        onChangeTargetLanguage={onChangeTargetLanguage}
        onTranslate={onTranslate}
        onListen={onListen}
        hasTranslation={true}
        onResetOriginal={onResetOriginal}
      />
    );

    await fireEvent.press(getByText("Punjabi"));
    expect(onChangeTargetLanguage).toHaveBeenCalledWith("Punjabi");

    await fireEvent.press(getByText("🌐 Translate (Hindi)"));
    expect(onTranslate).toHaveBeenCalledWith("Hindi");

    await fireEvent.press(getByText("Other..."));
    await fireEvent.changeText(getByPlaceholderText("Type any language (e.g., Spanish, French)..."), "Spanish");
    expect(onChangeTargetLanguage).toHaveBeenLastCalledWith("Spanish");

    await fireEvent.press(getByText("🔊 Listen"));
    expect(onListen).toHaveBeenCalledWith("Spanish");

    await fireEvent.press(getByText("Original"));
    expect(onResetOriginal).toHaveBeenCalledTimes(1);

    expect(queryByText("⏹ Stop")).toBeNull();
    await act(async () => {
      await speakText("Sample product narrative", "en-IN");
    });

    await fireEvent.press(getByText("⏹ Stop"));
    expect(Speech.stop).toHaveBeenCalled();
    expect(queryByText("⏹ Stop")).toBeNull();
  });
});
