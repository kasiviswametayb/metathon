// Products Page
import { Box, Card, CardContent, Typography, Button, TextField, Dialog, DialogTitle, DialogContent, DialogActions, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Chip, IconButton, CircularProgress, Alert } from "@mui/material";
import { Add, Edit, Delete, Visibility, Explore } from "@mui/icons-material";
import { useState, useEffect } from "react";
import { api } from "../lib/api";
import type { Product, CreateProduct, UpdateProduct } from "@metamate/shared-types";

export function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<CreateProduct>({ productName: "", productUrl: "", allowedDomains: [""], description: "", authenticationMode: "PUBLIC" });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => { loadProducts(); }, []);

  const loadProducts = async () => {
    try {
      setLoading(true);
      const res = await api.get("/products?limit=50");
      setProducts(res.data.products || []);
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to load products");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenNew = () => {
    setEditing(null);
    setForm({ productName: "", productUrl: "", allowedDomains: [""], description: "", authenticationMode: "PUBLIC" });
    setDialogOpen(true);
  };

  const handleEdit = (product: Product) => {
    setEditing(product);
    setForm({ productName: product.productName, productUrl: product.productUrl, allowedDomains: product.allowedDomains, description: product.description || "", authenticationMode: product.authenticationMode });
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    try {
      setSubmitting(true);
      if (editing) {
        await api.patch(`/products/${editing.productId}`, form);
      } else {
        await api.post("/products", form);
      }
      setDialogOpen(false);
      loadProducts();
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to save product");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this product?")) return;
    try {
      await api.delete(`/products/${id}`);
      loadProducts();
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to delete");
    }
  };

  const handleExplore = (id: string) => {
    window.location.href = `/products/${id}/explore`;
  };

  const addDomain = () => setForm(f => ({ ...f, allowedDomains: [...f.allowedDomains, ""] }));
  const removeDomain = (i: number) => setForm(f => ({ ...f, allowedDomains: f.allowedDomains.filter((_, idx) => idx !== i) }));
  const updateDomain = (i: number, value: string) => setForm(f => ({ ...f, allowedDomains: f.allowedDomains.map((d, idx) => idx === i ? value : d) }));

  if (loading) return <Box sx={{ display: "flex", justifyContent: "center", mt: 8 }}><CircularProgress /></Box>;

  return (
    <Box>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 3 }}>
        <Typography variant="h4" component="h1">Products</Typography>
        <Button variant="contained" startIcon={<Add />} onClick={handleOpenNew}>Add Product</Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError("")}>{error}</Alert>}

      <Card>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>URL</TableCell>
                <TableCell>Allowed Domains</TableCell>
                <TableCell>Auth Mode</TableCell>
                <TableCell>Exploration</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {products.map(p => (
                <TableRow key={p.productId} hover>
                  <TableCell><strong>{p.productName}</strong></TableCell>
                  <TableCell><a href={p.productUrl} target="_blank" rel="noopener">{new URL(p.productUrl).hostname}</a></TableCell>
                  <TableCell>{p.allowedDomains.map(d => <Chip key={d} label={d} size="small" variant="outlined" sx={{ mr: 0.5 }} />)}</TableCell>
                  <TableCell><Chip label={p.authenticationMode} size="small" variant="outlined" /></TableCell>
                  <TableCell><Chip label={p.explorationStatus} size="small" color={p.explorationStatus === "COMPLETED" ? "success" : p.explorationStatus === "IN_PROGRESS" ? "primary" : p.explorationStatus === "FAILED" ? "error" : "default"} variant="outlined" /></TableCell>
                  <TableCell align="right">
                    <IconButton size="small" onClick={() => handleExplore(p.productId)} aria-label="Explore"><Explore fontSize="small" /></IconButton>
                    <IconButton size="small" onClick={() => handleEdit(p)} aria-label="Edit"><Edit fontSize="small" /></IconButton>
                    <IconButton size="small" color="error" onClick={() => handleDelete(p.productId)} aria-label="Delete"><Delete fontSize="small" /></IconButton>
                  </TableCell>
                </TableRow>
              ))}
              {products.length === 0 && <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>No products yet. Click "Add Product" to get started.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editing ? "Edit Product" : "Add Product"}</DialogTitle>
        <DialogContent dividers sx={{ pt: 0 }}>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 400 }}>
            <TextField fullWidth label="Product Name" value={form.productName} onChange={e => setForm({ ...form, productName: e.target.value })} required />
            <TextField fullWidth label="Product URL" type="url" value={form.productUrl} onChange={e => setForm({ ...form, productUrl: e.target.value })} required helperText="Must be a valid HTTP/HTTPS URL" />
            <TextField fullWidth label="Description" multiline rows={3} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            <Box>
              <Typography variant="body2" color="text.secondary" gutterBottom>Allowed Domains (one per line, use *.example.com for subdomains)</Typography>
              {form.allowedDomains.map((domain, i) => (
                <Box key={i} sx={{ display: "flex", gap: 1, mt: 1 }}>
                  <TextField size="small" value={domain} onChange={e => updateDomain(i, e.target.value)} placeholder="example.com" sx={{ flex: 1 }} />
                  {form.allowedDomains.length > 1 && <IconButton size="small" onClick={() => removeDomain(i)}><Delete fontSize="small" /></IconButton>}
                </Box>
              ))}
              <Button size="small" startIcon={<Add />} onClick={addDomain} variant="outlined">Add Domain</Button>
            </Box>
            <TextField fullWidth select label="Authentication Mode" value={form.authenticationMode} onChange={e => setForm({ ...form, authenticationMode: e.target.value as any })}>
              <option value="PUBLIC">Public (no auth)</option>
              <option value="SANDBOX_LOGIN">Sandbox Login</option>
              <option value="MANUAL_LOGIN_REQUIRED">Manual Login Required</option>
            </TextField>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} disabled={submitting}>Cancel</Button>
          <Button variant="contained" onClick={handleSubmit} disabled={submitting}>{submitting ? <CircularProgress size={20} color="inherit" /> : "Save"}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}