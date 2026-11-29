import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { stopSpeaking } from "../api";

class MockSpeechSynthesisUtterance {
  constructor(text) {
    this.text = text;
    this.lang = "en-IN";
    this.onend = null;
    this.onerror = null;
  }
}

Object.defineProperty(globalThis, "SpeechSynthesisUtterance", {
  writable: true,
  value: MockSpeechSynthesisUtterance,
});

Object.defineProperty(window, "speechSynthesis", {
  writable: true,
  value: {
    speaking: false,
    pending: false,
    speak: vi.fn((utt) => {
      window.speechSynthesis.speaking = true;
      window.speechSynthesis._lastUtterance = utt;
    }),
    cancel: vi.fn(() => {
      window.speechSynthesis.speaking = false;
      window.speechSynthesis._lastUtterance = null;
    }),
  },
});

if (!URL.createObjectURL) {
  URL.createObjectURL = vi.fn(() => "blob:http://localhost/mock-preview");
}

Object.defineProperty(navigator, "clipboard", {
  configurable: true,
  value: { writeText: vi.fn().mockResolvedValue(undefined) },
});

afterEach(() => {
  cleanup();
  stopSpeaking();
  localStorage.clear();
  vi.clearAllMocks();
});
