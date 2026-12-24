import React from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LabelList } from "recharts";
import { useTheme } from "@mui/material/styles";
import ChartCard, { ChartEmpty } from "./ChartCard";
import { formatAmount, formatCompactAmount, formatCount } from "./dashboardFormat";

const truncate = (text, max = 18) => (text && text.length > max ? `${text.slice(0, max - 1)}…` : text);

// Top vendors ranked by billed freight amount.
const TopVendorsChart = ({ data = [] }) => {
  const theme = useTheme();
  const ink = theme.palette.text.secondary;
  const height = Math.max(220, data.length * 38 + 20);

  const renderTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const row = payload[0].payload;
    return (
      <div style={{ background: "#fff", border: `1px solid ${theme.palette.divider}`, borderRadius: 6, padding: "8px 10px", fontSize: 12 }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>{row.vendorName}</div>
        <div>Billed: <b>{formatAmount(row.amount)}</b></div>
        <div>Invoices: <b>{formatCount(row.count)}</b></div>
      </div>
    );
  };

  return (
    <ChartCard title="Top Vendors by Billed Amount" subtitle="Total freight billed in the selected period">
      {data.length === 0 ? (
        <ChartEmpty message="No vendor data for this period." />
      ) : (
        <ResponsiveContainer width="100%" height={height}>
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 64, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={theme.palette.divider} />
            <XAxis type="number" tickFormatter={formatCompactAmount} tick={{ fontSize: 11, fill: ink }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="vendorName" width={130} tickFormatter={(v) => truncate(v)} tick={{ fontSize: 12, fill: ink }} axisLine={false} tickLine={false} />
            <Tooltip content={renderTooltip} cursor={{ fill: "rgba(15,23,42,0.04)" }} />
            <Bar dataKey="amount" fill={theme.palette.primary.main} radius={[0, 4, 4, 0]} maxBarSize={22}>
              <LabelList dataKey="amount" position="right" formatter={formatCompactAmount} style={{ fontSize: 11, fill: theme.palette.text.primary }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
};

export default TopVendorsChart;
