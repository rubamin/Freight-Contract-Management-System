import React, { useEffect, useState } from 'react';
import { Box } from '@mui/material';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import CurrencyRupeeIcon from '@mui/icons-material/CurrencyRupee';
import PendingActionsIcon from '@mui/icons-material/PendingActions';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlineOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';

import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import LoadingOverlay from '../../components/common/LoadingOverlay';
import AppSnackbar from '../../components/common/AppSnackbar';
import DashboardFilters from '../../components/dashboard/DashboardFilters';
import MonthlyTrendChart from '../../components/dashboard/MonthlyTrendChart';
import ApprovalStatusChart from '../../components/dashboard/ApprovalStatusChart';
import TopVendorsChart from '../../components/dashboard/TopVendorsChart';
import TopDiscrepanciesTable from '../../components/dashboard/TopDiscrepanciesTable';
import { formatCompactAmount, formatCount } from '../../components/dashboard/dashboardFormat';
import { APPROVAL_STATUS } from '../../constants/approvalWorkflow';
import * as dashboardService from '../../services/dashboardService';

const INITIAL_SUMMARY = {
    totalInvoices: 0,
    totalBilledAmount: 0,
    discrepancyCount: 0,
    discrepancyAmount: 0,
    activeContractCount: 0,
    approvalBreakdown: [],
    monthlyTrend: [],
    topVendors: [],
    topDiscrepancies: [],
};

const countFor = (breakdown, ...statuses) =>
    breakdown.filter((row) => statuses.includes(row.status)).reduce((sum, row) => sum + row.count, 0);

export default function Dashboard() {
    const [summary, setSummary] = useState(INITIAL_SUMMARY);
    const [loading, setLoading] = useState(true);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [draftRange, setDraftRange] = useState({ from: '', to: '' });
    const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'error' });

    const fetchSummary = async (range) => {
        setLoading(true);
        try {
            const params = {};
            if (range.from) params.from = range.from;
            if (range.to) params.to = range.to;

            const res = await dashboardService.getDashboardSummary(params);
            setSummary({ ...INITIAL_SUMMARY, ...(res.data?.data || {}) });
        } catch (err) {
            setSnackbar({
                open: true,
                severity: 'error',
                message: err.response?.data?.message || 'Failed to load dashboard data.',
            });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchSummary({ from: '', to: '' });
    }, []);

    const handleResetFilters = () => {
        const cleared = { from: '', to: '' };
        setDraftRange(cleared);
        fetchSummary(cleared);
    };

    const breakdown = summary.approvalBreakdown || [];
    const pendingCount = countFor(breakdown, APPROVAL_STATUS.PENDING_APPROVAL);
    const approvedCount = countFor(breakdown, APPROVAL_STATUS.APPROVED, APPROVAL_STATUS.PRE_APPROVED);

    const metricCards = [
        { key: 'invoices', title: 'Total Invoices', value: formatCount(summary.totalInvoices), icon: <ReceiptLongIcon />, color: 'primary' },
        { key: 'billed', title: 'Total Billed Amount', value: formatCompactAmount(summary.totalBilledAmount), icon: <CurrencyRupeeIcon />, color: 'info' },
        { key: 'pending', title: 'Pending for Approval', value: formatCount(pendingCount), icon: <PendingActionsIcon />, color: 'warning' },
        { key: 'approved', title: 'Approved Invoices', value: formatCount(approvedCount), icon: <TaskAltIcon />, color: 'success' },
        { key: 'discrepancies', title: 'Discrepancies', value: formatCount(summary.discrepancyCount), icon: <ErrorOutlineIcon />, color: 'error' },
        { key: 'contracts', title: 'Active Contracts', value: formatCount(summary.activeContractCount), icon: <DescriptionOutlinedIcon />, color: 'primary' },
    ];

    return (
        <Box sx={{ pb: 4, width: '100%' }}>
            <PageHeader
                title="Dashboard"
                subtitle="Freight invoice volume, billed amount, approvals and contract discrepancies."
                buttonText="Date Range"
                onButtonClick={() => setFiltersOpen((prev) => !prev)}
            />

            <DashboardFilters
                open={filtersOpen}
                from={draftRange.from}
                to={draftRange.to}
                onFromChange={(value) => setDraftRange((prev) => ({ ...prev, from: value }))}
                onToChange={(value) => setDraftRange((prev) => ({ ...prev, to: value }))}
                onApply={() => fetchSummary(draftRange)}
                onReset={handleResetFilters}
            />

            {/* KPI row */}
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)', xl: 'repeat(6, 1fr)' },
                    gap: 2,
                    mb: 2.5,
                }}
            >
                {metricCards.map((card) => (
                    <StatCard key={card.key} title={card.title} value={card.value} icon={card.icon} color={card.color} />
                ))}
            </Box>

            {/* Trend + approval status */}
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 2fr) minmax(0, 1fr)' },
                    gap: 2.5,
                    mb: 2.5,
                }}
            >
                <MonthlyTrendChart data={summary.monthlyTrend} />
                <ApprovalStatusChart data={breakdown} />
            </Box>

            {/* Vendors + discrepancies */}
            <Box
                sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' },
                    gap: 2.5,
                }}
            >
                <TopVendorsChart data={summary.topVendors} />
                <TopDiscrepanciesTable data={summary.topDiscrepancies} />
            </Box>

            <LoadingOverlay open={loading} message="Loading dashboard..." />

            <AppSnackbar
                open={snackbar.open}
                severity={snackbar.severity}
                message={snackbar.message}
                onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
            />
        </Box>
    );
}
