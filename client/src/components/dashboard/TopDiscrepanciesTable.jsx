import React from "react";
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import ChartCard, { ChartEmpty } from "./ChartCard";
import ApprovalStatusChip from "../approvalWorkflow/ApprovalStatusChip";
import { formatDateDisplay } from "../../utils/dateFormat";
import { formatAmount } from "./dashboardFormat";

const HEAD_SX = { fontWeight: 700, color: "text.secondary", whiteSpace: "nowrap" };

// Invoices with the largest billed-vs-contract difference, for quick review.
const TopDiscrepanciesTable = ({ data = [] }) => (
  <ChartCard title="Largest Discrepancies" subtitle="Invoices whose billed amount differs most from the contract price">
    {data.length === 0 ? (
      <ChartEmpty message="No discrepancies in this period." />
    ) : (
      <TableContainer sx={{ overflowX: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell sx={HEAD_SX}>Invoice</TableCell>
              <TableCell sx={HEAD_SX}>Vendor</TableCell>
              <TableCell sx={HEAD_SX} align="right">Billed</TableCell>
              <TableCell sx={HEAD_SX} align="right">Contract</TableCell>
              <TableCell sx={HEAD_SX} align="right">Difference</TableCell>
              <TableCell sx={HEAD_SX}>Status</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {data.map((row) => (
              <TableRow key={row.invoiceId} hover>
                <TableCell>
                  <Typography variant="body2" fontWeight={600} noWrap>{row.invoiceNumber || "-"}</Typography>
                  <Typography variant="caption" color="text.secondary">{formatDateDisplay(row.invoiceDate)}</Typography>
                </TableCell>
                <TableCell sx={{ maxWidth: 160 }}>
                  <Typography variant="body2" noWrap title={row.vendorName}>{row.vendorName}</Typography>
                </TableCell>
                <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>{formatAmount(row.invoiceAmount)}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>{formatAmount(row.expectedAmount)}</TableCell>
                <TableCell
                  align="right"
                  sx={{ whiteSpace: "nowrap", fontWeight: 700, color: row.differenceAmount > 0 ? "error.main" : "success.main" }}
                >
                  {row.differenceAmount > 0 ? "+" : ""}
                  {formatAmount(row.differenceAmount)}
                </TableCell>
                <TableCell>
                  {row.approvalStatus === "NOT_SUBMITTED" ? (
                    <Typography variant="caption" color="text.secondary" noWrap>Not Submitted</Typography>
                  ) : (
                    <ApprovalStatusChip status={row.approvalStatus} />
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    )}
  </ChartCard>
);

export default TopDiscrepanciesTable;
