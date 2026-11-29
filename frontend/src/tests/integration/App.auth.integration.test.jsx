import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import App from "../../App";
import { speakText } from "../../api";

function installFetchMock(overrides = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init = {}) => {
    const path = String(url);
    const method = (init.method || "GET").toUpperCase();

    if (overrides[path]) {
      return overrides[path](path, init);
    }
    if (path.endsWith("/auth/login") && method === "POST") {
      const body = JSON.parse(init.body);
      return {
        ok: true,
        json: async () => ({
          access_token: "jwt_seller_1",
          user: { user_id: "SLR-101", username: body.username, role: "seller", created_at: "2026-11-29" },
        }),
      };
    }
    if (path.endsWith("/auth/register") && method === "POST") {
      const body = JSON.parse(init.body);
      return {
        ok: true,
        json: async () => ({
          access_token: "jwt_buyer_1",
          user: { user_id: "BYR-201", username: body.username, role: body.role, created_at: "2026-11-29" },
        }),
      };
    }
    if (path.endsWith("/seller/products") || path.endsWith("/products") || path.endsWith("/orders")) {
      return { ok: true, json: async () => [] };
    }
    return { ok: true, json: async () => ({}) };
  });
}

describe("App Authentication, Language Switch, & Global Stop Audio (integration)", () => {
  it("validates auth fields, logs into Seller Studio, shows global Stop Audio bar on speech, and signs out", async () => {
    installFetchMock();
    render(<App />);

    // Interface language dropdown switches UI copy immediately
    fireEvent.change(screen.getByLabelText("Interface Language"), { target: { value: "hi" } });
    expect(screen.getByText("वापसी पर स्वागत है")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Interface Language"), { target: { value: "en" } });

    // Client-side validation for short username/password
    fireEvent.change(screen.getByPlaceholderText("e.g., rani_phulkari"), { target: { value: "a" } });
    fireEvent.change(screen.getByPlaceholderText("Minimum 4 characters"), { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign In to Workspace" }));
    expect(screen.getByText("Username must be at least 2 characters.")).toBeInTheDocument();

    // Valid login transitions into Seller workspace
    fireEvent.change(screen.getByPlaceholderText("e.g., rani_phulkari"), { target: { value: "rani_phulkari" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign In to Workspace" }));

    await waitFor(() => {
      expect(screen.getByText("Artisan Seller Studio")).toBeInTheDocument();
    });
    expect(localStorage.getItem("kalasetu_access_token")).toBe("jwt_seller_1");

    // Global Stop Audio button appears when TTS starts anywhere
    act(() => {
      speakText("Confirmation script reading aloud", "en-IN");
    });
    const stopBtn = screen.getByRole("button", { name: "⏹ Stop Audio" });
    fireEvent.click(stopBtn);
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "⏹ Stop Audio" })).not.toBeInTheDocument();

    // Sign out returns to Auth screen and clears token
    fireEvent.click(screen.getByRole("button", { name: "Sign Out" }));
    expect(localStorage.getItem("kalasetu_access_token")).toBeNull();
    expect(screen.getByText("Welcome back")).toBeInTheDocument();
  });

  it("registers a new Buyer account and restores/clears stored sessions cleanly", async () => {
    const fetchSpy = installFetchMock();
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
    fireEvent.click(screen.getByText("Buyer").closest("button"));
    fireEvent.change(screen.getByPlaceholderText("e.g., rani_phulkari"), { target: { value: "urban_buyer" } });
    fireEvent.change(screen.getByPlaceholderText("Minimum 4 characters"), { target: { value: "pass123" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Buyer Account" }));

    await waitFor(() => {
      expect(screen.getByText("Fair-Trade Craft Marketplace")).toBeInTheDocument();
    });
    const registerCall = fetchSpy.mock.calls.find(([u]) => String(u).endsWith("/auth/register"));
    expect(JSON.parse(registerCall[1].body)).toEqual({
      username: "urban_buyer",
      password: "pass123",
      role: "buyer",
    });
  });

  it("clears expired persisted token if /auth/me returns 401", async () => {
    localStorage.setItem("kalasetu_access_token", "expired_tok");
    installFetchMock({
      "http://localhost:8000/api/auth/me": async () => ({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ detail: "Token expired" }),
      }),
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText("Welcome back")).toBeInTheDocument();
    });
    expect(localStorage.getItem("kalasetu_access_token")).toBeNull();
  });
});
