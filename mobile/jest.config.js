module.exports = {
  preset: "jest-expo",
  testTimeout: 15000,
  setupFilesAfterEnv: ["<rootDir>/__tests__/setup.js"],
  testMatch: ["**/__tests__/**/*.test.[jt]s?(x)"],
};
