// Login Page
import { Box, Card, CardContent, TextField, Button, Typography, Alert, Link, CircularProgress } from "@mui/material";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore";

export function LoginPage() {
  const navigate = useNavigate();
  const { login, register, checkAuth } = useAuthStore();
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ email: "", password: "", name: "" });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (isLogin) {
        await login(form.email, form.password);
      } else {
        await register({ email: form.email, password: form.password, name: form.name });
      }
      navigate("/dashboard");
    } catch (err: any) {
      setError(err.response?.data?.error || "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", bgcolor: "grey.50", p: 2 }}>
      <Card sx={{ maxWidth: 400, width: "100%" }}>
        <CardContent sx={{ p: 4 }}>
          <Typography variant="h4" component="h1" gutterBottom align="center" sx={{ color: "primary.main", fontWeight: 700 }}>
            MetaMate
          </Typography>
          <Typography variant="body1" align="center" color="text.secondary" gutterBottom>
            {isLogin ? "Sign in to your account" : "Create a new account"}
          </Typography>
          
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          
          <form onSubmit={handleSubmit}>
            {!isLogin && (
              <TextField
                fullWidth
                label="Name"
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                required={!isLogin}
                sx={{ mb: 2 }}
                autoComplete="name"
              />
            )}
            <TextField
              fullWidth
              type="email"
              label="Email"
              value={form.email}
              onChange={e => setForm({ ...form, email: e.target.value })}
              required
              sx={{ mb: 2 }}
              autoComplete="email"
            />
            <TextField
              fullWidth
              type="password"
              label="Password"
              value={form.password}
              onChange={e => setForm({ ...form, password: e.target.value })}
              required
              sx={{ mb: 2 }}
              autoComplete={isLogin ? "current-password" : "new-password"}
            />
            <Button
              type="submit"
              fullWidth
              size="large"
              variant="contained"
              disabled={loading}
              sx={{ mb: 2 }}
            >
              {loading ? <CircularProgress size={24} color="inherit" /> : (isLogin ? "Sign In" : "Create Account")}
            </Button>
          </form>
          
          <Typography variant="body2" align="center" color="text.secondary">
            {isLogin ? "Don't have an account? " : "Already have an account? "}
            <Link onClick={e => { e.preventDefault(); setIsLogin(!isLogin); setForm({ email: "", password: "", name: "" }); }}>
              {isLogin ? "Sign Up" : "Sign In"}
            </Link>
          </Typography>
        </CardContent>
      </Card>
    </Box>
  );
}