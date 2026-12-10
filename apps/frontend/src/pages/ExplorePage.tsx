// Explore Page
import { Box, Card, CardContent, Typography, Button, Chip, CircularProgress, Alert, Accordion, AccordionSummary, AccordionDetails, LinearProgress } from "@mui/material";
import { PlayArrow, Refresh, Visibility, ExpandMore } from "@mui/icons-material";
import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { api } from "../lib/api";

interface ExplorationStatus {
  productId: string;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "FAILED";
  progress: number;
  currentPage: string;
  pagesFound: number;
  featuresFound: number;
  workflowsFound: number;
  errors: string[];
  intelligence: any;
}

export function ExplorePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [status, setStatus] = useState<ExplorationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [polling, setPolling] = useState(false);

  useEffect(() => {
    if (!id) return;
    loadStatus();
    const interval = setInterval(() => {
      if (polling && status?.status === "IN_PROGRESS") loadStatus();
    }, 3000);
    return () => clearInterval(interval);
  }, [id, polling, status?.status]);

  const loadStatus = async () => {
    try {
      const res = await api.get(`/products/${id}`);
      const product = res.data;
      
      // Get exploration details from browser worker
      let exploration: any = {};
      try {
        const browserUrl = import.meta.env.VITE_BROWSER_WORKER_URL || "http://localhost:3003";
        const expRes = await fetch(`${browserUrl}/api/explore/status/${id}`);
        if (expRes.ok) exploration = await expRes.json();
      } catch {}
      
      setStatus({
        productId: product.productId,
        status: product.explorationStatus,
        progress: exploration.progress || (product.explorationStatus === "COMPLETED" ? 100 : product.explorationStatus === "IN_PROGRESS" ? 50 : 0),
        currentPage: exploration.currentPage || "",
        pagesFound: exploration.pagesFound || 0,
        featuresFound: exploration.featuresFound || 0,
        workflowsFound: exploration.workflowsFound || 0,
        errors: exploration.errors || [],
        intelligence: exploration.intelligence,
      });
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to load exploration status");
    } finally {
      setLoading(false);
    }
  };

  const handleStartExplore = async () => {
    try {
      setPolling(true);
      await api.post(`/products/${id}/explore`);
      loadStatus();
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to start exploration");
      setPolling(false);
    }
  };

  const handleRetry = () => {
    setError("");
    handleStartExplore();
  };

  if (loading) return <Box sx={{ display: "flex", justifyContent: "center", mt: 8 }}><CircularProgress /></Box>;
  if (!status) return <Alert severity="error">Product not found</Alert>;

  return (
    <Box>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 3 }}>
        <Box>
          <Typography variant="h4" component="h1">Explore Product</Typography>
          <Typography color="text.secondary">Product ID: {status.productId}</Typography>
        </Box>
        <Box sx={{ display: "flex", gap: 2 }}>
          {status.status === "IN_PROGRESS" && <Button variant="outlined" startIcon={<Refresh />} onClick={loadStatus} disabled={loading}>Refresh</Button>}
          {status.status === "PENDING" || status.status === "FAILED" ? (
            <Button variant="contained" startIcon={<PlayArrow />} onClick={handleStartExplore} disabled={loading}>
              {status.status === "FAILED" ? "Retry Exploration" : "Start Exploration"}
            </Button>
          ) : (
            <Button variant="outlined" startIcon={<Visibility />} onClick={() => navigate("/products")}>Back to Products</Button>
          )}
        </Box>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError("")}>{error}</Alert>}

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Status</Typography>
              <Chip label={status.status} size="large" color={status.status === "COMPLETED" ? "success" : status.status === "IN_PROGRESS" ? "primary" : status.status === "FAILED" ? "error" : "default"} />
              {status.status === "IN_PROGRESS" && (
                <Box sx={{ mt: 2 }}>
                  <Typography variant="body2" gutterBottom>Progress: {status.progress}%</Typography>
                  <LinearProgress variant="determinate" value={status.progress} sx={{ mt: 1 }} />
                  <Typography variant="caption" color="text.secondary">Current: {status.currentPage || "Starting..."}</Typography>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Pages Discovered</Typography>
              <Typography variant="h4">{status.pagesFound}</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Features Identified</Typography>
              <Typography variant="h4">{status.featuresFound}</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Workflows Found</Typography>
              <Typography variant="h4">{status.workflowsFound}</Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {status.errors.length > 0 && (
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Typography variant="h6" gutterBottom color="error">Errors</Typography>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
              {status.errors.map((err, i) => (
                <Chip key={i} label={err} color="error" variant="outlined" size="small" />
              ))}
            </Box>
          </CardContent>
        </Card>
      )}

      {status.intelligence && (
        <Box>
          <Typography variant="h6" gutterBottom>Product Intelligence</Typography>
          <Accordion defaultExpanded>
            <AccordionSummary expandIcon={<ExpandMore />}>
              <Typography variant="subtitle1">Overview</Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Typography variant="body2">{status.intelligence.productOverview}</Typography>
            </AccordionDetails>
          </Accordion>
          <Accordion>
            <AccordionSummary expandIcon={<ExpandMore />}>
              <Typography variant="subtitle1">Features ({status.intelligence.features?.length || 0})</Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {status.intelligence.features?.map((f: any, i: number) => (
                  <Chip key={i} label={`${f.name} (${Math.round(f.confidence * 100)}%)`} size="small" variant="outlined" />
                ))}
              </Box>
            </AccordionDetails>
          </Accordion>
          <Accordion>
            <AccordionSummary expandIcon={<ExpandMore />}>
              <Typography variant="subtitle1">Workflows ({status.intelligence.workflows?.length || 0})</Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {status.intelligence.workflows?.map((w: any, i: number) => (
                  <Chip key={i} label={w.name} size="small" variant="outlined" />
                ))}
              </Box>
            </AccordionDetails>
          </Accordion>
        </Box>
      )}
    </Box>
  );
}