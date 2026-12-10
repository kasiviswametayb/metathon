// Settings Page
import { Box, Card, CardContent, Typography, TextField, Button, Switch, FormControlLabel, Divider, Alert, CircularProgress } from "@mui/material";
import { useState, useEffect } from "react";
import { useAuthStore } from "../store/authStore";
import { api } from "../lib/api";

export function SettingsPage() {
  const { user, logout } = useAuthStore();
  const [profile, setProfile] = useState({ name: "", email: "" });
  const [password, setPassword] = useState({ current: "", new: "", confirm: "" });
  const [notifications, setNotifications] = useState({ email: true, browser: true, handoff: true });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (user) setProfile({ name: user.name, email: user.email });
  }, [user]);

  const handleProfileSave = async () => {
    try {
      setSaving(true);
      await api.patch("/auth/me", { name: profile.name });
      setSuccess("Profile updated");
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to update");
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async () => {
    if (password.new !== password.confirm) { setError("Passwords don't match"); return; }
    if (password.new.length < 8) { setError("Password must be at least 8 characters"); return; }
    try {
      setSaving(true);
      await api.post("/auth/change-password", { current: password.current, new: password.new });
      setPassword({ current: "", new: "", confirm: "" });
      setSuccess("Password changed");
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to change password");
    } finally {
      setSaving(false);
    }
  };

  const handleNotificationSave = async () => {
    try {
      setSaving(true);
      await api.patch("/auth/notifications", notifications);
      setSuccess("Notifications updated");
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to update");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 800, mx: "auto" }}>
      <Typography variant="h4" component="h1" gutterBottom>Settings</Typography>

      {error && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError("")}>{error}</Alert>}
      {success && <Alert severity="success" sx={{ mb: 3 }} onClose={() => setSuccess("")}>{success}</Alert>>

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>Profile</Typography>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 400 }}>
            <TextField fullWidth label="Name" value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })} />
            <TextField fullWidth label="Email" value={profile.email} disabled helperText="Email cannot be changed" />
            <Button variant="contained" onClick={handleProfileSave} disabled={saving} startIcon={saving ? <CircularProgress size={20} color="inherit" /> : null}>
              Save Profile
            </Button>
          </Box>
        </CardContent>
      </Card>

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>Change Password</Typography>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 400 }}>
            <TextField fullWidth type="password" label="Current Password" value={password.current} onChange={e => setPassword({ ...password, current: e.target.value })} />
            <TextField fullWidth type="password" label="New Password" value={password.new} onChange={e => setPassword({ ...password, new: e.target.value })} helperText="At least 8 characters" />
            <TextField fullWidth type="password" label="Confirm New Password" value={password.confirm} onChange={e => setPassword({ ...password, confirm: e.target.value })} />
            <Button variant="contained" onClick={handlePasswordChange} disabled={saving} startIcon={saving ? <CircularProgress size={20} color="inherit" /> : null}>
              Change Password
            </Button>
          </Box>
        </CardContent>
      </Card>

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>Notifications</Typography>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <FormControlLabel control={<Switch checked={notifications.email} onChange={e => setNotifications({ ...notifications, email: e.target.checked })} />} label="Email notifications" />
            <FormControlLabel control={<Switch checked={notifications.browser} onChange={e => setNotifications({ ...notifications, browser: e.target.checked })} />} label="Browser notifications" />
            <FormControlLabel control={<Switch checked={notifications.handoff} onChange={e => setNotifications({ ...notifications, handoff: e.target.checked })} />} label="Handoff alerts" />
            <Button variant="outlined" onClick={handleNotificationSave} disabled={saving}>Save Preferences</Button>
          </Box>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>Danger Zone</Typography>
          <Typography variant="body2" color="text.secondary" paragraph>Once you delete your account, there is no going back. Please be certain.</Typography>
          <Button variant="contained" color="error" onClick={logout}>Sign Out</Button>
        </CardContent>
      </Card>
    </Box>
  );
}