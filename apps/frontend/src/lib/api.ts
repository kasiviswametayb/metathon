// API client
import axios from "axios";

export const api = axios.create({
  baseURL: "/api",
  headers: { "Content-Type": "application/json" },
  timeout: 30000,
});

api.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401) {
      // Token expired - handled by auth store
      window.location.href = "/login";
    }
    return Promise.reject(err);
  }
);