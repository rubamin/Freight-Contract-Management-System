import React from "react";
import { Box, Typography } from "@mui/material";
import PageCard from "../common/PageCard";

// Titled card wrapper shared by every dashboard panel.
const ChartCard = ({ title, subtitle, action, children, sx }) => (
  <PageCard sx={{ p: 2.5, height: "100%", display: "flex", flexDirection: "column", minWidth: 0, ...sx }}>
    <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1, mb: 2 }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="subtitle1" fontWeight={700} noWrap>{title}</Typography>
        {subtitle && <Typography variant="caption" color="text.secondary">{subtitle}</Typography>}
      </Box>
      {action}
    </Box>
    <Box sx={{ flexGrow: 1, minWidth: 0 }}>{children}</Box>
  </PageCard>
);

export const ChartEmpty = ({ message = "No data for this period." }) => (
  <Box sx={{ py: 8, textAlign: "center" }}>
    <Typography variant="body2" color="text.secondary">{message}</Typography>
  </Box>
);

export default ChartCard;
