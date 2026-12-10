// Analytics Page
import { Box, Card, CardContent, Typography, Grid, CircularProgress, Alert, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Chip, Tabs, Tab, useTheme } from "@mui/material";
import { useState, useEffect } from "react";
import { api } from "../lib/api";

export function AnalyticsPage() {
  const [summary, setSummary] = useState<any>(null);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState(0);
  const theme = useTheme();

  useEffect(() => {
    loadAnalytics();
  }, []);

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      const [summaryRes, reportRes] = await Promise.all([
        api.get("/analytics/summary"),
        api.get("/analytics/demos").catch(() => ({ data: { demos: [] } })),
      ]);
      setSummary(summaryRes.data);
      // Get latest demo report
      if (reportRes.data.demos?.length) {
        const latestDemo = reportRes.data.demos[0];
        const reportData = await api.get(`/analytics/demos/${latestDemo.demoId}/report`).catch(() => null);
        if (reportData) setReport(reportData.data);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to load analytics");
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <Box sx={{ display: "flex", justifyContent: "center", mt: 8 }}><CircularProgress /></Box>;

  return (
    <Box>
      <Typography variant="h4" component="h1" gutterBottom>Analytics</Typography>
      {error && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError("")}>{error}</Alert>}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 3 }}>
        <Tab label="Overview" />
        <Tab label="Features" />
        <Tab label="Questions" />
        <Tab label="Handoffs" />
        <Tab label="Latest Report" />
      </Tabs>

      {tab === 0 && summary && (
        <Grid container spacing={3}>
          <Grid item xs={12} md={4}>
            <Card><CardContent>
              <Typography variant="h6" color="text.secondary" gutterBottom>Total Demos</Typography>
              <Typography variant="h3">{summary.totalDemos}</Typography>
            </CardContent></Card>
          </Grid>
          <Grid item xs={12} md={4}>
            <Card><CardContent>
              <Typography variant="h6" color="text.secondary" gutterBottom>Total Events</Typography>
              <Typography variant="h3">{summary.totalEvents}</Typography>
            </CardContent></Card>
          </Grid>
          <Grid item xs={12} md={4}>
            <Card><CardContent>
              <Typography variant="h6" color="text.secondary" gutterBottom>Avg Duration</Typography>
              <Typography variant="h3">{(summary.averageDemoDurationMs / 60000).toFixed(1)} min</Typography>
            </CardContent></Card>
          </Grid>
        </Grid>
      )}

      {tab === 1 && summary?.topFeatures && (
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>Top Demonstrated Features</Typography>
            <TableContainer>
              <Table>
                <TableHead><TableRow><TableCell>Feature</TableCell><TableCell align="right">Count</TableCell></TableRow></TableHead>
                <TableBody>
                  {summary.topFeatures.map((f: any, i: number) => (
                    <TableRow key={i}><TableCell>{f._id}</TableCell><TableCell align="right"><Chip label={f.count} size="small" /></TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      )}

      {tab === 2 && summary?.topQuestions && (
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>Top Prospect Questions</Typography>
            <TableContainer>
              <Table>
                <TableHead><TableRow><TableCell>Question</TableCell><TableCell align="right">Count</TableCell></TableRow></TableHead>
                <TableBody>
                  {summary.topQuestions.map((q: any, i: number) => (
                    <TableRow key={i}><TableCell>{q._id}</TableCell><TableCell align="right"><Chip label={q.count} size="small" /></TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      )}

      {tab === 3 && summary?.handoffReasons && (
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>Handoff Reasons</Typography>
            <TableContainer>
              <Table>
                <TableHead><TableRow><TableCell>Reason</TableCell><TableCell align="right">Count</TableCell></TableRow></TableHead>
                <TableBody>
                  {summary.handoffReasons.map((h: any, i: number) => (
                    <TableRow key={i}><TableCell>{h._id}</TableCell><TableCell align="right"><Chip label={h.count} size="small" color="warning" /></TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      )}

      {tab === 4 && report && (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <Card><CardContent>
            <Typography variant="h6" gutterBottom>Demo Summary</Typography>
            <Typography variant="body1">{report.demoSummary}</Typography>
          </CardContent></Card>
          
          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <Card><CardContent>
                <Typography variant="h6" gutterBottom>Features Demonstrated</Typography>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                  {report.featuresDemonstrated.map((f: string, i: number) => <Chip key={i} label={f} size="small" variant="outlined" />)}
                </Box>
              </CardContent></Card>
            </Grid>
            <Grid item xs={12} md={6}>
              <Card><CardContent>
                <Typography variant="h6" gutterBottom>Questions Asked</Typography>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  {report.questions.map((q: any, i: number) => (
                    <Chip key={i} label={`${q.question} ${q.answered ? "✓" : "✗"}`} size="small" variant="outlined" color={q.answered ? "success" : "error"} />
                  ))}
                </Box>
              </CardContent></Card>
            </Grid>
            <Grid item xs={12} md={6}>
              <Card><CardContent>
                <Typography variant="h6" gutterBottom color="error">Unanswered Questions</Typography>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  {report.unansweredQuestions.map((q: string, i: number) => <Chip key={i} label={q} size="small" variant="outlined" color="error" />)}
                </Box>
              </CardContent></Card>
            </Grid>
            <Grid item xs={12} md={6}>
              <Card><CardContent>
                <Typography variant="h6" gutterBottom color="warning">Confusion Areas</Typography>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                  {report.confusionAreas.map((c: string, i: number) => <Chip key={i} label={c} size="small" variant="outlined" color="warning" />)}
                </Box>
              </CardContent></Card>
            </Grid>
            <Grid item xs={12} md={6}>
              <Card><CardContent>
                <Typography variant="h6" gutterBottom>Human Interventions</Typography>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  {report.humanInterventions.map((h: any, i: number) => (
                    <Chip key={i} label={`${h.reason} (${h.specialist})`} size="small" variant="outlined" />
                  ))}
                </Box>
              </CardContent></Card>
            </Grid>
            <Grid item xs={12} md={6}>
              <Card><CardContent>
                <Typography variant="h6" gutterBottom>Suggested Follow-ups</Typography>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  {report.suggestedFollowUps.map((f: string, i: number) => <Chip key={i} label={f} size="small" variant="outlined" />)}
                </Box>
              </CardContent></Card>
            </Grid>
            <Grid item xs={12} md={6}>
              <Card><CardContent>
                <Typography variant="h6" gutterBottom>Product Improvements</Typography>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  {report.productImprovementSuggestions.map((p: string, i: number) => <Chip key={i} label={p} size="small" variant="outlined" />)}
                </Box>
              </CardContent></Card>
            </Grid>
          </Grid>
        </Box>
      )}

      {tab === 4 && !report && (
        <Card><CardContent>
          <Typography variant="body1" color="text.secondary">No completed demos with reports yet.</Typography>
        </CardContent></Card>
      )}
    </Box>
  );
}