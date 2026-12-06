import { Box, Card, CardContent, Typography } from "@mui/material";

const StatCard = ({ label, value, accent = "var(--portal-primary)", valueFontSize = "1.75rem" }) => (
  <Card
    sx={{
      border: "1px solid #e7e0d4",
      borderTop: `3px solid ${accent}`,
      borderRadius: 2,
      boxShadow: "none",
      background: "#fff",
    }}
  >
    <CardContent sx={{ p: 1.35, "&:last-child": { pb: 1.35 } }}>
      <Typography color="text.secondary" variant="body2" sx={{ fontWeight: 600, fontSize: "0.72rem" }}>
        {label}
      </Typography>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mt: 0.6 }}>
        <Box sx={{ width: 16, height: 10, borderRadius: 0.8, bgcolor: `${accent}22`, border: `1px solid ${accent}44` }} />
        <Typography sx={{ color: accent, fontWeight: 700, fontSize: valueFontSize, lineHeight: 1.2, textAlign: "right" }}>{value}</Typography>
      </Box>
    </CardContent>
  </Card>
);

export default StatCard;
