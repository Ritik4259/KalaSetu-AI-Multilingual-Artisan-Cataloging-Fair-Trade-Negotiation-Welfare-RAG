const { cleanup } = require("@testing-library/react-native");

global.FormData = class MockExpoFormData {
  constructor() {
    this._parts = [];
  }
  append(key, value) {
    this._parts.push([key, typeof value === "object" && value !== null ? value : String(value)]);
  }
  get(key) {
    const found = this._parts.find(([k]) => k === key);
    return found ? found[1] : null;
  }
  getAll(key) {
    return this._parts.filter(([k]) => k === key).map(([, v]) => v);
  }
  entries() {
    return this._parts[Symbol.iterator]();
  }
  [Symbol.iterator]() {
    return this.entries();
  }
};

jest.mock("react-native/Libraries/Modal/Modal", () => {
  const React = require("react");
  const { View } = require("react-native");
  function MockModal({ visible, children }) {
    return visible ? React.createElement(View, null, children) : null;
  }
  return { __esModule: true, default: MockModal };
});

jest.mock("expo-secure-store", () => {
  const store = new Map();
  return {
    getItemAsync: jest.fn(async (key) => (store.has(key) ? store.get(key) : null)),
    setItemAsync: jest.fn(async (key, val) => {
      store.set(key, String(val));
    }),
    deleteItemAsync: jest.fn(async (key) => {
      store.delete(key);
    }),
    __clear: () => store.clear(),
  };
});

jest.mock("expo-speech", () => {
  let speaking = false;
  let lastSpeech = null;
  return {
    speak: jest.fn((text, options = {}) => {
      speaking = true;
      lastSpeech = { text, options };
      options.onStart?.();
    }),
    stop: jest.fn(async () => {
      speaking = false;
      lastSpeech?.options?.onStopped?.();
    }),
    isSpeakingAsync: jest.fn(async () => speaking),
    __triggerDone: () => {
      speaking = false;
      lastSpeech?.options?.onDone?.();
    },
    __reset: () => {
      speaking = false;
      lastSpeech = null;
    },
  };
});

jest.mock("expo-file-system", () => {
  class MockFile {
    constructor(uri) {
      this.uri = uri;
    }
    async bytes() {
      return new Uint8Array([1, 2, 3, 4]);
    }
  }
  return { File: MockFile };
});

jest.mock("expo-image-manipulator", () => {
  const resize = jest.fn();
  const saveAsync = jest.fn(async () => ({
    uri: "file:///cache/normalized.jpg",
    width: 1280,
    height: 960,
  }));
  const renderAsync = jest.fn(async () => ({
    saveAsync,
    release: jest.fn(),
  }));
  return {
    SaveFormat: { JPEG: "jpeg", PNG: "png", WEBP: "webp" },
    ImageManipulator: {
      manipulate: jest.fn(() => {
        const ctx = {
          resize: (...args) => {
            resize(...args);
            return ctx;
          },
          renderAsync,
          release: jest.fn(),
        };
        return ctx;
      }),
    },
  };
});

jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: "file:///camera/photo.jpg", width: 2000, height: 1500, mimeType: "image/jpeg" }],
  })),
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: "content://gallery/photo.heic", width: 3000, height: 2000, mimeType: "image/heic" }],
  })),
}));

jest.mock("expo-audio", () => {
  const recorder = {
    uri: "file:///audio/voice_note.m4a",
    prepareToRecordAsync: jest.fn(async () => {}),
    record: jest.fn(),
    stop: jest.fn(async () => {}),
    getStatus: jest.fn(() => ({ url: "file:///audio/voice_note.m4a" })),
  };
  return {
    RecordingPresets: { HIGH_QUALITY: { extension: ".m4a" } },
    requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
    setAudioModeAsync: jest.fn(async () => {}),
    useAudioRecorder: jest.fn(() => recorder),
  };
});

jest.mock("expo-document-picker", () => ({
  getDocumentAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: "file:///docs/grant.pdf", name: "grant.pdf", mimeType: "application/pdf" }],
  })),
}));

jest.mock("expo-clipboard", () => ({
  setStringAsync: jest.fn(async () => {}),
}));

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    SafeAreaProvider: ({ children }) => React.createElement(View, null, children),
    SafeAreaView: ({ children, style }) => React.createElement(View, { style }, children),
  };
});

global.fetch = jest.fn();

afterEach(async () => {
  const { stopSpeaking } = require("../src/api");
  const SecureStore = require("expo-secure-store");
  const Speech = require("expo-speech");
  await cleanup();
  stopSpeaking();
  SecureStore.__clear();
  Speech.__reset();
  jest.clearAllMocks();
});
