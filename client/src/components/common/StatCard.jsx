import React from "react";
import { Card, CardContent, Box, Typography, Avatar } from "@mui/material";

// Accent per status; the left border and icon tile share it.
const COLOR_MAP = {
  primary: { accent: "#2563EB", soft: "#EFF6FF" },
  success: { accent: "#16A34A", soft: "#ECFDF3" },
  error: { accent: "#DC2626", soft: "#FEF2F2" },
  warning: { accent: "#D97706", soft: "#FFFBEB" },
  info: { accent: "#0369A1", soft: "#F0F9FF" },
};

const StatCard = ({ title, value, subtitle, icon, color = "primary" }) => {
  const tone = COLOR_MAP[color] || COLOR_MAP.primary;

  return (
    <Card
      elevation={0}
      sx={{
        width: "100%",
        height: "100%",
        borderLeft: `4px solid ${tone.accent}`,
      }}
    >
      <CardContent
        sx={{
          minWidth: 190,
          p: 2.25,
          "&:last-child": { pb: 2.25 },
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 2,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          {(subtitle || title) && (
            <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 500, mb: 0.5 }} noWrap>
              {subtitle || title}
            </Typography>
          )}
          <Typography variant="h4" sx={{ fontWeight: 700, color: "text.primary", lineHeight: 1.2 }}>
            {value}
          </Typography>
        </Box>

        <Avatar variant="rounded" sx={{ bgcolor: tone.soft, color: tone.accent, width: 46, height: 46, borderRadius: 1.5 }}>
          {icon}
        </Avatar>
      </CardContent>
    </Card>
  );
};

export default StatCard;
