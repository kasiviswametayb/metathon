// Demo Room Page
import { Box, Card, CardContent, Typography, Button, Chip, CircularProgress, Alert, Grid, TextField, List, ListItem, ListItemText, Avatar, Divider } from "@mui/material";
import { Send, Mic, VideocamOff, VolumeOff, PersonAdd, Description, Close } from "@mui/icons-material";
import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import type { Demo, DemoEvent } from "@metamate/shared-types";

export function DemoRoomPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [demo, setDemo] = useState<Demo | null>(null);
  const [events, setEvents] = useState<DemoEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [livekitToken, setLivekitToken] = useState<string | null>(null);
  const [participants, setParticipants] = useState<Array<{ identity: string; name: string; role: string }>>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!id) return;
    loadDemo();
    const interval = setInterval(loadEvents, 5000);
    return () => clearInterval(interval);
  }, [id]);

  const loadDemo = async () => {
    try {
      const res = await api.get(`/demos/${id}`);
      setDemo(res.data);
      // Get LiveKit token for this user
      const tokenRes = await api.post("/livekit/token", {
        roomName: res.data.livekitRoomName,
        participantName: "Host",
        participantIdentity: `host-${Date.now()}`,
        role: "host",
      });
      setLivekitToken(tokenRes.data.token);
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to load demo");
    } finally {
      setLoading(false);
    }
  };

  const loadEvents = async () => {
    if (!demo) return;
    try {
      const res = await api.get(`/analytics/demos/${id}/events?limit=100`);
      setEvents(res.data.events || []);
    } catch {}
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => { scrollToBottom(); }, [events]);

  const handleSendMessage = async () => {
    if (!message.trim() || sending) return;
    const text = message;
    setMessage("");
    setSending(true);
    try {
      // Send to agent via LiveKit data channel or API
      await api.post(`/analytics/events`, {
        demoId: id,
        eventType: "QUESTION_ASKED",
        metadata: { question: text, from: "host" },
      });
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to send");
    } finally {
      setSending(false);
    }
  };

  const handleEndDemo = async () => {
    if (!demo) return;
    try {
      await api.post(`/demos/${id}/end`);
      setDemo(d => d ? { ...d, status: "COMPLETED", endedAt: new Date() } : null);
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to end demo");
    }
  };

  const handleRequestHandoff = async () => {
    if (!demo) return;
    try {
      await api.post(`/analytics/events`, {
        demoId: id,
        eventType: "HANDOFF_REQUESTED",
        metadata: { reason: "Host requested specialist", from: "host" },
      });
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to request handoff");
    }
  };

  if (loading) return <Box sx={{ display: "flex", justifyContent: "center", mt: 8 }}><CircularProgress /></Box>;
  if (!demo) return <Alert severity="error">Demo not found</Alert>;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100vh" }}>
      {/* Header */}
      <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 2 }}>
        <Box>
          <Typography variant="h6" component="h1">Demo Room: {demo.demoId.slice(0, 8)}</Typography>
          <Typography variant="body2" color="text.secondary">Prospect: {demo.prospectName || "Anonymous"} • Product: {demo.productId.slice(0, 8)}</Typography>
        </Box>
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          <Chip label={demo.status} color={demo.status === "IN_PROGRESS" ? "primary" : demo.status === "COMPLETED" ? "success" : "default"} variant="outlined" />
          <Chip label={demo.mode} size="small" variant="outlined" />
          {livekitToken && <Chip label="LiveKit Connected" color="success" size="small" icon={<VideocamOff />} />}
        </Box>
      </Box>

      {/* Main Content */}
      <Grid container spacing={2} sx={{ flex: 1, overflow: "hidden", p: 2 }}>
        {/* Left: Product Screen / Agent Activity */}
        <Grid item xs={12} lg={8} sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
          {/* LiveKit Video would go here */}
          <Card sx={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
            <CardContent sx={{ flex: 1, display: "flex", flexDirection: "column", p: 2 }}>
              <Typography variant="h6" gutterBottom>Live Demo</Typography>
              {livekitToken ? (
                <Box sx={{ flex: 1, bgcolor: "grey.100", borderRadius: 2, display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
                  <Typography variant="body1" color="text.secondary">LiveKit video feed would appear here</Typography>
                  <Box sx={{ position: "absolute", bottom: 16, right: 16, display: "flex", gap: 1 }}>
                    <Button variant="outlined" size="small" startIcon={<Mic />}>Mute</Button>
                    <Button variant="outlined" size="small" startIcon={<VolumeOff />}>Mute Video</Button>
                  </Box>
                </Box>
              ) : (
                <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Typography color="text.secondary">Click "Start Demo" to generate LiveKit token</Typography>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Right: Chat / Agent Activity / Controls */}
        <Grid item xs={12} lg={4} sx={{ display: "flex", flexDirection: "column", gap: 2, minHeight: 0 }}>
          {/* Agent Activity */}
          <Card sx={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
            <CardContent sx={{ flex: 1, display: "flex", flexDirection: "column", p: 2 }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2 }}>
                <Typography variant="h6">Agent Activity</Typography>
                <Chip label="Active" color="success" size="small" />
              </Box>
              <Box sx={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 1 }}>
                {events.slice(-20).map((e, i) => (
                  <Chip key={i} label={`${e.eventType}: ${JSON.stringify(e.metadata).slice(0, 50)}`} size="small" variant="outlined" color={e.eventType.includes("FAILED") ? "error" : e.eventType.includes("HANDOFF") ? "warning" : "default"} />
                ))}
                {events.length === 0 && <Typography variant="body2" color="text.secondary">No activity yet</Typography>}
                <div ref={messagesEndRef} />
              </Box>
            </CardContent>
          </Card>

          {/* Participants */}
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Participants</Typography>
              <List dense>
                <ListItem>
                  <ListItemText primary="You (Host)" secondary="Demo Host" />
                  <Avatar sx={{ bgcolor: "primary.main" }}>H</Avatar>
                </ListItem>
                {demo.prospectName && (
                  <ListItem>
                    <ListItemText primary={demo.prospectName} secondary="Prospect" />
                    <Avatar sx={{ bgcolor: "secondary.main" }}>P</Avatar>
                  </ListItem>
                )}
                {participants.filter(p => p.role === "specialist").map(p => (
                  <ListItem key={p.identity}>
                    <ListItemText primary={p.name} secondary="Specialist" />
                    <Avatar sx={{ bgcolor: "success.main" }}>S</Avatar>
                  </ListItem>
                ))}
              </List>
            </CardContent>
          </Card>

          {/* Controls */}
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Controls</Typography>
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {demo.status === "IN_PROGRESS" && (
                  <>
                    <Button variant="outlined" startIcon={<PersonAdd />} onClick={handleRequestHandoff}>Request Specialist Handoff</Button>
                    <Button variant="contained" color="error" startIcon={<Close />} onClick={handleEndDemo}>End Demo</Button>
                  </>
                )}
                {demo.status === "CREATED" && (
                  <Button variant="contained" startIcon={<Description />} onClick={() => navigate(`/demos/${id}/room`)}>Start Demo</Button>
                )}
              </Box>
            </CardContent>
          </Card>

          {/* Quick Questions */}
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Quick Actions</Typography>
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <Button variant="outlined" size="small" onClick={() => setMessage("Show me the dashboard")}>Show Dashboard</Button>
                <Button variant="outlined" size="small" onClick={() => setMessage("How does customer management work?")}>Customer Management</Button>
                <Button variant="outlined" size="small" onClick={() => setMessage("Show me campaign analytics")}>Campaign Analytics</Button>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Message Input */}
      <Box sx={{ p: 2, borderTop: 1, borderColor: "divider", bgcolor: "grey.50" }}>
        <Box sx={{ display: "flex", gap: 1, maxWidth: 800, mx: "auto" }}>
          <TextField
            fullWidth
            placeholder="Type a message to the prospect or agent..."
            value={message}
            onChange={e => setMessage(e.target.value)}
            onKeyPress={e => e.key === "Enter" && handleSendMessage()}
            multiline
            maxRows={4}
            size="small"
          />
          <Button variant="contained" onClick={handleSendMessage} disabled={sending || !message.trim()} startIcon={<Send />}>
            {sending ? <CircularProgress size={20} color="inherit" /> : "Send"}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}