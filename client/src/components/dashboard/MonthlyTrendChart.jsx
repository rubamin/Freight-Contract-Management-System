import React from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import { useTheme } from "@mui/material/styles";
import ChartCard, { ChartEmpty } from "./ChartCard";
import { formatCompactAmount, formatCount, formatMonth } from "./dashboardFormat";

// Month-wise invoices vs discrepancies (both counts, one axis). Billed
// amount is shown in the tooltip rather than on a second axis.
const MonthlyTrendChart = ({ data = [] }) => {
  const theme = useTheme();
  const ink = theme.palette.text.secondary;

  const renderTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    const row = payload[0].payload;
    return (
      <div style={{ background: "#fff", border: `1px solid ${theme.palette.divider}`, borderRadius: 6, padding: "8px 10px", fontSize: 12 }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>{formatMonth(label)}</div>
        <div>Invoices: <b>{formatCount(row.invoices)}</b></div>
        <div>Discrepancies: <b>{formatCount(row.discrepancies)}</b></div>
        <div>Billed: <b>{formatCompactAmount(row.amount)}</b></div>
      </div>
    );
  };

  return (
    <ChartCard title="Monthly Invoices & Discrepancies" subtitle="Invoice count per month and how many failed contract verification">
      {data.length === 0 ? (
        <ChartEmpty />
      ) : (
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={2}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={theme.palette.divider} />
            <XAxis dataKey="month" tickFormatter={formatMonth} tick={{ fontSize: 12, fill: ink }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: ink }} axisLine={false} tickLine={false} />
            <Tooltip content={renderTooltip} cursor={{ fill: "rgba(15,23,42,0.04)" }} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="invoices" name="Invoices" fill={theme.palette.primary.main} radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="discrepancies" name="Discrepancies" fill={theme.palette.error.main} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
};

export default MonthlyTrendChart;
