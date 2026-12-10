// Demos Page
import { Box, Card, CardContent, Typography, Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Chip, IconButton, CircularProgress, Alert, TextField, Dialog, DialogTitle, DialogContent, DialogActions, MenuItem } from "@mui/material";
import { Add, Visibility, PlayArrow, Analytics, Delete, Edit } from "@mui/icons-material";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import type { Demo, Product } from "@metamate/shared-types";

export function DemosPage() {
  const navigate = useNavigate();
  const [demos, setDemos] = useState<Demo[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState({ productId: "", prospectName: "", prospectEmail: "", mode: "AI_ONLY" });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [demosRes, productsRes] = await Promise.all([
        api.get("/demos?limit=50"),
        api.get("/products?limit=100"),
      ]);
      setDemos(demosRes.data.demos || []);
      setProducts(productsRes.data.products || []);
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to load demos");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    try {
      setSubmitting(true);
      await api.post("/demos", form);
      setDialogOpen(false);
      setForm({ productId: "", prospectName: "", prospectEmail: "", mode: "AI_ONLY" });
      loadData();
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to create demo");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartDemo = async (demo: Demo) => {
    try {
      const res = await api.post(`/demos/${demo.demoId}/start`);
      // Open demo room in new tab
      window.open(`/demos/${demo.demoId}/room`, "_blank");
      loadData();
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to start demo");
    }
  };

  const handleJoinDemo = (demoId: string) => {
    navigate(`/demos/${demoId}/room`);
  };

  const handleViewReport = (demoId: string) => {
    navigate(`/demos/${demoId}/room`);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "COMPLETED": return "success";
      case "IN_PROGRESS": return "primary";
      case "FAILED": return "error";
      default: return "default";
    }
  };

  if (loading) return <Box sx={{ display: "flex", justifyContent: "center", mt: 8 }}><CircularProgress /></Box>;

  return (
    <Box>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 3 }}>
        <Typography variant="h4" component="h1">Demos</Typography>
        <Button variant="contained" startIcon={<Add />} onClick={() => setDialogOpen(true)}>New Demo</Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError("")}>{error}</Alert>}

      <Card>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Prospect</TableCell>
                <TableCell>Product</TableCell>
                <TableCell>Mode</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Created</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {demos.map(d => (
                <TableRow key={d.demoId} hover>
                  <TableCell>
                    <Typography variant="body2" fontWeight={500}>{d.prospectName || "Anonymous"}</Typography>
                    <Typography variant="caption" color="text.secondary">{d.prospectEmail || ""}</Typography>
                  </TableCell>
                  <TableCell>{d.productId.slice(0, 8)}</TableCell>
                  <TableCell><Chip label={d.mode} size="small" variant="outlined" /></TableCell>
                  <TableCell><Chip label={d.status} size="small" color={getStatusColor(d.status)} variant="outlined" /></TableCell>
                  <TableCell>{new Date(d.createdAt).toLocaleString()}</TableCell>
                  <TableCell align="right">
                    {d.status === "CREATED" && <Button size="small" startIcon={<PlayArrow />} onClick={() => handleStartDemo(d)}>Start</Button>}
                    {d.status === "IN_PROGRESS" && <Button size="small" startIcon={<Visibility />} onClick={() => handleJoinDemo(d.demoId)}>Join</Button>}
                    {d.status === "COMPLETED" && <Button size="small" startIcon={<Analytics />} onClick={() => handleViewReport(d.demoId)}>Report</Button>}
                    <IconButton size="small" onClick={() => handleJoinDemo(d.demoId)} aria-label="View"><Visibility fontSize="small" /></IconButton>
                  </TableCell>
                </TableRow>
              ))}
              {demos.length === 0 && <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No demos yet. Click "New Demo" to create one.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Create New Demo</DialogTitle>
        <DialogContent dividers sx={{ pt: 0 }}>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 350 }}>
            <TextField fullWidth select label="Product" value={form.productId} onChange={e => setForm({ ...form, productId: e.target.value })} required>
              {products.map(p => <MenuItem key={p.productId} value={p.productId}>{p.productName}</MenuItem>)}
            </TextField>
            <TextField fullWidth label="Prospect Name" value={form.prospectName} onChange={e => setForm({ ...form, prospectName: e.target.value })} />
            <TextField fullWidth label="Prospect Email" type="email" value={form.prospectEmail} onChange={e => setForm({ ...form, prospectEmail: e.target.value })} />
            <TextField fullWidth select label="Mode" value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value as any })}>
              <MenuItem value="AI_ONLY">AI Only</MenuItem>
              <MenuItem value="AI_WITH_HUMAN">AI + Human Handoff</MenuItem>
            </TextField>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} disabled={submitting}>Cancel</Button>
          <Button variant="contained" onClick={handleSubmit} disabled={submitting || !form.productId}>{submitting ? <CircularProgress size={20} color="inherit" /> : "Create Demo"}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}