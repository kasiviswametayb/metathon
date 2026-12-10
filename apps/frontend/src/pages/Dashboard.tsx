// Dashboard Page
import { Box, Grid, Card, CardContent, Typography, Button, Chip, CircularProgress, Alert } from "@mui/material";
import { Add, Visibility, PlayArrow, Analytics, Delete } from "@mui/icons-material";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import type { Product, Demo } from "@metamate/shared-types";

export function Dashboard() {
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [demos, setDemos] = useState<Demo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [productsRes, demosRes] = await Promise.all([
        api.get("/products?limit=5"),
        api.get("/demos?limit=10"),
      ]);
      setProducts(productsRes.data.products || []);
      setDemos(demosRes.data.demos || []);
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  };

  const handleNewProduct = () => navigate("/products");
  const handleNewDemo = () => navigate("/demos");
  const handleExplore = (id: string) => navigate(`/products/${id}/explore`);
  const handleDemoRoom = (id: string) => navigate(`/demos/${id}/room`);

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
        <Typography variant="h4" component="h1">Dashboard</Typography>
        <Box sx={{ display: "flex", gap: 2 }}>
          <Button variant="contained" startIcon={<Add />} onClick={handleNewProduct}>Add Product</Button>
          <Button variant="contained" startIcon={<PlayArrow />} onClick={handleNewDemo}>Start Demo</Button>
        </Box>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError("")}>{error}</Alert>}

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2 }}>
                <Typography variant="h6">Products ({products.length})</Typography>
                <Button size="small" startIcon={<Add />} onClick={handleNewProduct}>Add</Button>
              </Box>
              {products.length === 0 ? (
                <Typography color="text.secondary">No products yet. Add your first product to get started.</Typography>
              ) : (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  {products.map(p => (
                    <Box key={p.productId} sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", p: 1, borderBottom: 1, borderColor: "divider" }}>
                      <Box>
                        <Typography variant="body2" fontWeight={500}>{p.productName}</Typography>
                        <Typography variant="caption" color="text.secondary">{new URL(p.productUrl).hostname}</Typography>
                      </Box>
                      <Box sx={{ display: "flex", gap: 1 }}>
                        <Chip label={p.explorationStatus} size="small" color={p.explorationStatus === "COMPLETED" ? "success" : "warning"} variant="outlined" />
                        <Button size="small" startIcon={<Visibility />} onClick={() => handleExplore(p.productId)}>Explore</Button>
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2 }}>
                <Typography variant="h6">Recent Demos ({demos.length})</Typography>
                <Button size="small" startIcon={<PlayArrow />} onClick={handleNewDemo}>New Demo</Button>
              </Box>
              {demos.length === 0 ? (
                <Typography color="text.secondary">No demos yet. Start your first demo.</Typography>
              ) : (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  {demos.map(d => (
                    <Box key={d.demoId} sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", p: 1, borderBottom: 1, borderColor: "divider" }}>
                      <Box>
                        <Typography variant="body2" fontWeight={500}>{d.prospectName || "Anonymous Prospect"}</Typography>
                        <Typography variant="caption" color="text.secondary">{d.productId.slice(0, 8)} • {new Date(d.createdAt).toLocaleDateString()}</Typography>
                      </Box>
                      <Box sx={{ display: "flex", gap: 1 }}>
                        <Chip label={d.status} size="small" color={getStatusColor(d.status)} variant="outlined" />
                        {d.status === "IN_PROGRESS" && <Button size="small" startIcon={<Visibility />} onClick={() => handleDemoRoom(d.demoId)}>Join</Button>}
                        {d.status === "COMPLETED" && <Button size="small" startIcon={<Analytics />} onClick={() => handleDemoRoom(d.demoId)}>Report</Button>}
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}