import React from "react";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts";
import { Box, Stack, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import ChartCard, { ChartEmpty } from "./ChartCard";
import { getApprovalStatusConfig } from "../../constants/approvalWorkflow";
import { formatCompactAmount, formatCount } from "./dashboardFormat";

const NOT_SUBMITTED = "NOT_SUBMITTED";

const statusMeta = (status, theme) => {
  if (status === NOT_SUBMITTED) return { label: "Not Submitted", color: theme.palette.grey[400] };
  const config = getApprovalStatusConfig(status);
  return { label: config.label, color: theme.palette[config.color]?.main || theme.palette.grey[500] };
};

// Donut of invoices by approval status, with a labelled legend (count + amount)
// so status is never identified by colour alone.
const ApprovalStatusChart = ({ data = [] }) => {
  const theme = useTheme();
  const rows = data.map((row) => ({ ...row, ...statusMeta(row.status, theme) }));
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const visible = rows.filter((row) => row.count > 0);

  return (
    <ChartCard title="Approval Status" subtitle="Invoices by current approval state">
      {total === 0 ? (
        <ChartEmpty />
      ) : (
        <>
          <Box sx={{ position: "relative", height: 180 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip formatter={(value, name) => [formatCount(value), name]} />
                <Pie data={visible} dataKey="count" nameKey="label" innerRadius={58} outerRadius={82} paddingAngle={2} stroke="#fff" strokeWidth={2}>
                  {visible.map((row) => <Cell key={row.status} fill={row.color} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <Box sx={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
              <Typography variant="h5" fontWeight={700} lineHeight={1}>{formatCount(total)}</Typography>
              <Typography variant="caption" color="text.secondary">Invoices</Typography>
            </Box>
          </Box>
          <Stack spacing={1} sx={{ mt: 2 }}>
            {rows.map((row) => (
              <Stack key={row.status} direction="row" alignItems="center" spacing={1}>
                <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: row.color, flexShrink: 0 }} />
                <Typography variant="body2" sx={{ flexGrow: 1 }} noWrap>{row.label}</Typography>
                <Typography variant="body2" fontWeight={700}>{formatCount(row.count)}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ width: 78, textAlign: "right" }} noWrap>
                  {formatCompactAmount(row.amount)}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </>
      )}
    </ChartCard>
  );
};

export default ApprovalStatusChart;
