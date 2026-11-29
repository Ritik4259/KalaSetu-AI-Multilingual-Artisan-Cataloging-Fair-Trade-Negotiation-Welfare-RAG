import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import * as Speech from "expo-speech";
import App from "../../App";
import { speakText } from "../../src/api";
import { EN_UI } from "../../src/i18n";

describe("Mobile App Auth, Dropdown, SecureStore, & Stop Speech (integration)", () => {
  function mockAuthApi() {
    global.fetch.mockImplementation(async (url, init = {}) => {
      const path = String(url);
      if (path.endsWith("/auth/login")) {
        const b = JSON.parse(init.body);
        return {
          ok: true,
          json: async () => ({
            access_token: "mob_jwt_seller",
            user: { user_id: "SLR-9", username: b.username, role: "seller", created_at: "2026-11-29" },
          }),
        };
      }
      if (path.endsWith("/auth/register")) {
        const b = JSON.parse(init.body);
        return {
          ok: true,
          json: async () => ({
            access_token: "mob_jwt_buyer",
            user: { user_id: "BYR-9", username: b.username, role: b.role, created_at: "2026-11-29" },
          }),
        };
      }
      if (path.endsWith("/seller/products") || path.endsWith("/products") || path.endsWith("/orders")) {
        return { ok: true, json: async () => [] };
      }
      return { ok: true, json: async () => ({}) };
    });
  }

  it("uses compact language dropdown, toggles password visibility, signs in, stops playing speech globally, and signs out", async () => {
    mockAuthApi();
    const { getByText, getByPlaceholderText, getByLabelText, queryByText } = await render(<App />);

    await waitFor(() => {
      expect(getByText("Welcome back")).toBeTruthy();
    });

    // Language dropdown opens modal & changes AuthScreen copy to Hindi
    await fireEvent.press(getByLabelText("Interface Language Selector"));
    await fireEvent.press(getByText("हिन्दी (Hindi)"));
    expect(getByText("वापसी पर स्वागत है")).toBeTruthy();

    await fireEvent.press(getByLabelText("Interface Language Selector"));
    await fireEvent.press(getByText("English"));
    expect(getByText("Welcome back")).toBeTruthy();

    // Password field toggles Show / Hide cleanly
    const passInput = getByPlaceholderText("Minimum 4 characters");
    expect(passInput.props.secureTextEntry).toBe(true);
    await fireEvent.press(getByText("Show"));
    expect(getByPlaceholderText("Minimum 4 characters").props.secureTextEntry).toBe(false);
    await fireEvent.press(getByText("Hide"));
    expect(getByPlaceholderText("Minimum 4 characters").props.secureTextEntry).toBe(true);

    // Login submits cleanly and stores token in SecureStore
    await fireEvent.changeText(getByPlaceholderText("e.g., rani_phulkari"), "rani_mob");
    await fireEvent.changeText(getByPlaceholderText("Minimum 4 characters"), "secret12");
    await fireEvent.press(getByText(EN_UI.signInBtn));

    await waitFor(() => {
      expect(getByText(/Artisan Seller Studio/)).toBeTruthy();
    });
    expect(await SecureStore.getItemAsync("kalasetu_access_token")).toBe("mob_jwt_seller");

    // Global Stop banner appears while speech is playing and halts Speech on press
    await act(async () => {
      await speakText("Confirmation reading out loud", "en-IN");
    });
    const stopBanner = getByText("🔊 Speech audio playing — Tap here to Stop");
    await fireEvent.press(stopBanner);
    expect(Speech.stop).toHaveBeenCalled();
    expect(queryByText("🔊 Speech audio playing — Tap here to Stop")).toBeNull();

    // Sign out clears SecureStore and stops speech
    await fireEvent.press(getByText(EN_UI.signOut));
    await waitFor(() => {
      expect(getByText("Welcome back")).toBeTruthy();
    });
    expect(await SecureStore.getItemAsync("kalasetu_access_token")).toBeNull();
  });

  it("registers a Buyer account and clears invalid restored session tokens", async () => {
    await SecureStore.setItemAsync("kalasetu_access_token", "bad_token");
    global.fetch.mockImplementation(async (url, init = {}) => {
      const path = String(url);
      if (path.endsWith("/auth/me")) {
        return { ok: false, status: 401, text: async () => JSON.stringify({ detail: "Expired" }) };
      }
      if (path.endsWith("/auth/register")) {
        const b = JSON.parse(init.body);
        return {
          ok: true,
          json: async () => ({
            access_token: "buyer_reg_tok",
            user: { user_id: "BYR-5", username: b.username, role: b.role },
          }),
        };
      }
      return { ok: true, json: async () => [] };
    });

    const { getByText, getByPlaceholderText } = await render(<App />);
    await waitFor(() => {
      expect(getByText("Welcome back")).toBeTruthy();
    });
    expect(await SecureStore.getItemAsync("kalasetu_access_token")).toBeNull();

    await fireEvent.press(getByText(EN_UI.createAccount));
    await fireEvent.press(getByText(EN_UI.roleBuyerOption));
    await fireEvent.changeText(getByPlaceholderText("e.g., rani_phulkari"), "mobile_buyer");
    await fireEvent.changeText(getByPlaceholderText("Minimum 4 characters"), "pass999");
    await fireEvent.press(getByText(EN_UI.createBuyerBtn));

    await waitFor(() => {
      expect(getByText(/Fair-Trade Craft Marketplace/)).toBeTruthy();
    });
  });
});
