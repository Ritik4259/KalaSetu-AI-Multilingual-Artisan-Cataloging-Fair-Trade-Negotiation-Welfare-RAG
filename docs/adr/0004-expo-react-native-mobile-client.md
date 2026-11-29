# 0004. Separate Expo React Native Mobile Client

Status: accepted

We maintain `mobile/` as a standalone Expo (React Native) client targeting Android `.apk` distribution via EAS Build alongside the existing `frontend/` React web application. Both clients communicate with the same FastAPI backend (`https://kalasetu-ai-backend.onrender.com/api`) and use native mobile modules (`expo-image-picker`, `expo-audio`, `expo-document-picker`, `expo-speech`, `expo-secure-store`) in place of browser Web APIs.
