import React, { useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Chip,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  TextField,
  Tooltip,
  Checkbox,
  ListItemText,
  OutlinedInput,
} from "@mui/material";
import {
  Add,
  Delete,
  Download,
  Edit,
  FileDownload,
  Refresh,
  Visibility,
  RefreshRounded,
  FileDownloadOutlined,
} from "@mui/icons-material";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";

import PageHeader from "../../components/common/PageHeader";
import { getContractTypeLabel } from "../../constants/contractTypes";
import DeleteDialog from "../../components/common/DeleteDialog";
import LoadingOverlay from "../../components/common/LoadingOverlay";
import AppSnackbar from "../../components/common/AppSnackbar";
import FilterPanel from "../../components/common/FilterPanel";
import CustomDataGrid from "../../components/common/CustomDataGrid";
import useDebounce from "../../hooks/useDebounce";
import usePermissions from "../../hooks/usePermissions";

import {
  clearContractError,
  fetchContracts,
  fetchContractVendors,
  removeContract,
} from "../../redux/slices/contractSlice";
import { getContractDownloadUrl } from "../../redux/api/contractAPI";
import { getStoredToken } from "../../utils/storage";

// Status color mapping for contract badges
const statusColors = {
  DRAFT: "default",
  ACTIVE: "success",
  EXPIRED: "warning",
  CANCELLED: "error",
};

const statusOptions = ["Draft", "Active", "Expired", "Cancelled"];

// Utility helper to format date strings
const formatDate = (value) => {
  if (!value) return "-";
  return String(value).slice(0, 10);
};

// Utility helper to construct Excel export values safely
const buildExportValue = (value) => {
  if (value === null || value === undefined) return "";
  return `"${String(value).replace(/"/g, '""')}"`;
};

const ContractList = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { canEdit, loaded: permissionsLoaded } = usePermissions();

  const {
    contracts,
    vendors,
    totalRecords,
    loading,
    deleting,
    error,
  } = useSelector((state) => state.contract);

  // Filter and search tracking states
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 500);

  const [filters, setFilters] = useState({
    vendorIds: [],
    status: "",
    validFrom: "",
    validTo: "",
  });

  // Pagination and sorting states
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [sortModel, setSortModel] = useState([
    {
      field: "ContractID",
      sort: "desc",
    },
  ]);

  // Dialog and feedback states
  const [selectedContractId, setSelectedContractId] = useState(null);
  const [deleteDialog, setDeleteDialog] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [snackbar, setSnackbar] = useState({
    open: false,
    severity: "success",
    message: "",
  });

  // Format contract rows for DataGrid display
  const rows = useMemo(
    () =>
      contracts.map((contract) => ({
        ...contract,
        VendorName: contract.vendor?.VendorName || "-",
        ContractTypeLabel: getContractTypeLabel(contract.ContractType),
        ContactPerson: contract.ContactPerson || contract.vendor?.ContactPerson || "-",
        ValidityFrom: formatDate(contract.ContractStartDate),
        ValidityTo: formatDate(contract.ContractEndDate),
        CreatedDate: formatDate(contract.CreatedAt),
      })),
    [contracts]
  );

  // Load paginated and filtered contracts from backend API
  const loadContracts = () => {
    dispatch(
      fetchContracts({
        page: page + 1,
        pageSize,
        search: debouncedSearch,
        vendorId: filters.vendorIds.join(","),
        status: filters.status,
        validFrom: filters.validFrom,
        validTo: filters.validTo,
        sortField: sortModel[0]?.field || "ContractID",
        sortOrder: sortModel[0]?.sort?.toUpperCase() || "DESC",
      })
    );
  };

  // Fetch vendors on mount
  useEffect(() => {
    dispatch(fetchContractVendors());
  }, [dispatch]);

  // Reload contracts on state or filter changes
  useEffect(() => {
    loadContracts();
  }, [page, pageSize, debouncedSearch, filters, sortModel]);

  // Handle standard filter value changes
  const handleFilterChange = (event) => {
    const { name, value } = event.target;
    queueMicrotask(() => {
      setPage(0);
      setFilters((prev) => ({ ...prev, [name]: value }));
    });
  };

  // Handle multi-select vendor filter changes
  const handleVendorMultiSelectChange = (event) => {
    const { value } = event.target;
    queueMicrotask(() => {
      setPage(0);
      setFilters((prev) => ({
        ...prev,
        vendorIds: typeof value === "string" ? value.split(",") : value,
      }));
    });
  };

  // Clear all active filters and search queries
  const handleClearFilters = () => {
    queueMicrotask(() => {
      setSearch("");
      setPage(0);
      setFilters({ vendorIds: [], status: "", validFrom: "", validTo: "" });
    });
  };

  // Confirm and process contract deletion
  const handleDeleteConfirm = async () => {
    const result = await dispatch(removeContract(selectedContractId));
    if (removeContract.fulfilled.match(result)) {
      setSnackbar({
        open: true,
        severity: "success",
        message: "Contract deleted successfully.",
      });
      setDeleteDialog(false);
      loadContracts();
      return;
    }
    setSnackbar({
      open: true,
      severity: "error",
      message: result.payload || "Failed to delete contract.",
    });
  };

  // Handle file download for Contract PDF/Excel (task item 6). Fetched with
  // the auth header attached and streamed to a Blob rather than
  // window.open()'ing the URL directly - the download route sits behind
  // authMiddleware, and a plain window.open() request carries no
  // Authorization header, so it would always 401.
  const handleDownload = async ({ id, type }) => {
    try {
      const token = getStoredToken();
      const response = await fetch(getContractDownloadUrl({ id, type }), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!response.ok) {
        throw new Error(`Failed to download contract ${type}.`);
      }

      const blob = await response.blob();
      const extension = type === "pdf" ? "pdf" : "xlsx";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Contract-${id}.${extension}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setSnackbar({
        open: true,
        severity: "error",
        message: err.message || `Failed to download contract ${type}.`,
      });
    }
  };

  // Handle data export to Excel spreadsheet
  const handleExport = () => {
    const headers = [
      "Contract Type", "Contact Person", "Vendor Name", "PAN Number", "Validity From",
      "Validity To", "Status", "Created Date",
    ];

    const lines = rows.map((row) =>
      [
        row.ContractTypeLabel, row.ContactPerson, row.VendorName, row.VendorPAN, row.ValidityFrom,
        row.ValidityTo, row.Status, row.CreatedDate,
      ]
        .map(buildExportValue)
        .join(",")
    );

    const blob = new Blob([[headers.join(","), ...lines].join("\n")], {
      type: "application/vnd.ms-excel;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "contracts.xls";
    link.click();
    URL.revokeObjectURL(url);
  };

  // DataGrid table columns configuration
  const columns = [
    { field: "ContractTypeLabel", headerName: "Contract Type", width: 190, sortable: false },
    { field: "ContactPerson", headerName: "Contact Person", width: 160 },
    { field: "VendorName", headerName: "Vendor Name", width: 160 },
    { field: "VendorPAN", headerName: "PAN Number", width: 120 },
    { field: "ValidityFrom", headerName: "Validity From", width: 120 },
    { field: "ValidityTo", headerName: "Validity To", width: 120 },
    {
      field: "Status",
      headerName: "Status",
      width: 110,
      renderCell: (params) => {
        const status = String(params.value || "Draft").toUpperCase();
        return (
          <Chip label={params.value || "Draft"} color={statusColors[status] || "default"} size="small" />
        );
      },
    },
    { field: "CreatedDate", headerName: "Created Date", width: 120 },
    {
      field: "Action",
      headerName: "Actions",
      width: 290,
      sortable: false,
      renderCell: (params) => (
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.25 }}>
          <Tooltip title="View Contract">
            <IconButton
              size="small"
              color="primary"
              onClick={() => navigate(`/contracts/view/${params.row.ContractID}`)}
              aria-label="view contract"
            >
              <Visibility fontSize="small" />
            </IconButton>
          </Tooltip>

          <Tooltip title="Edit Contract">
            <IconButton
              size="small"
              color="warning"
              onClick={() => navigate(`/contracts/edit/${params.row.ContractID}`)}
              aria-label="edit contract"
              // Bug fix (task item 17): Edit is hidden, not just disabled,
              // for users without Contract Master Edit permission.
              sx={{ display: permissionsLoaded && canEdit("contracts") ? "inline-flex" : "none" }}
            >
              <Edit fontSize="small" />
            </IconButton>
          </Tooltip>

          <Tooltip title="Download as PDF">
            <IconButton
              size="small"
              color="primary"
              onClick={() => handleDownload({ id: params.row.ContractID, type: "pdf" })}
              aria-label="download contract as pdf"
            >
              <Download fontSize="small" />
            </IconButton>
          </Tooltip>

          <Tooltip title="Download as Excel">
            <IconButton
              size="small"
              color="success"
              onClick={() => handleDownload({ id: params.row.ContractID, type: "excel" })}
              aria-label="download contract as excel"
            >
              <FileDownload fontSize="small" />
            </IconButton>
          </Tooltip>

          <Tooltip title="Delete">
            <IconButton
              size="small"
              color="error"
              onClick={() => {
                setSelectedContractId(params.row.ContractID);
                setDeleteDialog(true);
              }}
              aria-label="delete contract"
            >
              <Delete fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      ),
    },
  ];

  return (
    <Box sx={{ p: 3, width: "100%" }}>
      {/* Page Header Component */}
      <PageHeader
        title="Contract Master"
        breadcrumbs={[
          { label: "Dashboard", path: "/dashboard" },
          { label: "Contract Master" },
        ]}
        buttonText="Create Contract"
        buttonIcon={<Add />}
        onButtonClick={() => navigate("/contracts/add")}
        actions={
          <>
            <Tooltip title="Refresh">
              <IconButton onClick={loadContracts} aria-label="Refresh contracts" sx={{ border: "1px solid", borderColor: "divider" }}>
                <RefreshRounded />
              </IconButton>
            </Tooltip>
            <Tooltip title="Export">
              <IconButton onClick={handleExport} aria-label="Export contracts" sx={{ border: "1px solid", borderColor: "divider" }}>
                <FileDownloadOutlined />
              </IconButton>
            </Tooltip>
          </>
        }
      />

      {/* Reusable Search & Filter Panel */}
      <Paper sx={{ p: 2, mb: 2 }}>
        <Box sx={{ display: "flex", gap: 2, alignItems: "center", flexWrap: "wrap" }}>
          <Box sx={{ flex: 1, minWidth: "250px" }}>
            <TextField
              fullWidth
              size="small"
              placeholder="Search Contract No, Vendor, Contact Person, PAN..."
              value={search}
              onChange={(e) => {
                queueMicrotask(() => {
                  setPage(0);
                  setSearch(e.target.value);
                });
              }}
            />
          </Box>
          <Button
            variant="outlined"
            onClick={() => setShowFilters((prev) => !prev)}
            startIcon={<Refresh />}
          >
            {showFilters ? "Hide Filters" : "Advanced Filters"}
          </Button>
        </Box>

        {/* Expandable Advanced Filter Panel */}
        <FilterPanel
          open={showFilters}
          onApply={loadContracts}
          onReset={handleClearFilters}
          applyText="Apply"
          resetText="Clear"
        >
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, mt: 1 }}>
            {/* Vendor Multi-Select */}
            <Box sx={{ flex: { xs: "1 1 100%", md: "1 1 calc(33.333% - 16px)" } }}>
              <FormControl fullWidth size="small">
                <InputLabel>Vendors</InputLabel>
                <Select
                  multiple
                  label="Vendors"
                  name="vendorIds"
                  value={filters.vendorIds}
                  onChange={handleVendorMultiSelectChange}
                  input={<OutlinedInput label="Vendors" size="small" />}
                  renderValue={(selected) =>
                    selected
                      .map((id) => vendors.find((v) => String(v.VendorID) === String(id))?.VendorName || id)
                      .join(", ")
                  }
                >
                  {vendors.map((vendor) => (
                    <MenuItem key={vendor.VendorID} value={vendor.VendorID}>
                      <Checkbox checked={filters.vendorIds.indexOf(vendor.VendorID) > -1} size="small" />
                      <ListItemText primary={vendor.VendorName} />
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>

            {/* Status Select */}
            <Box sx={{ flex: { xs: "1 1 100%", md: "1 1 calc(33.333% - 16px)" } }}>
              <FormControl fullWidth size="small">
                <InputLabel>Status</InputLabel>
                <Select label="Status" name="status" value={filters.status} onChange={handleFilterChange}>
                  <MenuItem value="">All</MenuItem>
                  {statusOptions.map((status) => (
                    <MenuItem key={status} value={status}>
                      {status}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>

            {/* Validity From Date */}
            <Box sx={{ flex: { xs: "1 1 100%", md: "1 1 calc(33.333% - 16px)" } }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Validity From"
                name="validFrom"
                value={filters.validFrom}
                onChange={handleFilterChange}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Box>

            {/* Validity To Date */}
            <Box sx={{ flex: { xs: "1 1 100%", md: "1 1 calc(33.333% - 16px)" } }}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Validity To"
                name="validTo"
                value={filters.validTo}
                onChange={handleFilterChange}
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: filters.validFrom || undefined } }}
              />
            </Box>
          </Box>
        </FilterPanel>
      </Paper>

      {/* Reusable Custom Data Grid Component */}
      <Paper sx={{ width: "100%", overflowX: "auto" }}>
        <CustomDataGrid
            rows={rows}
            columns={columns}
            getRowId={(row) => row.ContractID}
            loading={loading}
            totalRecords={totalRecords}
            page={page}
            pageSize={pageSize}
            onPaginationModelChange={(model) => {
              queueMicrotask(() => {
                setPage(model.page);
                setPageSize(model.pageSize);
              });
            }}
            sortModel={sortModel}
            onSortModelChange={(model) => {
              queueMicrotask(() => {
                setSortModel(model);
              });
            }}
          />
      </Paper>

      {/* Delete Confirmation Popup Dialog */}
      <DeleteDialog
        open={deleteDialog}
        loading={deleting}
        title="Delete Contract"
        message="Are you sure you want to delete this contract?"
        onClose={() => setDeleteDialog(false)}
        onConfirm={handleDeleteConfirm}
      />

      {/* Global Transparent Loader Overlay */}
      <LoadingOverlay open={loading} message="Loading Contracts..." />

      {/* Application Feedback Snackbar */}
      <AppSnackbar
        open={snackbar.open || Boolean(error)}
        severity={snackbar.open ? snackbar.severity : "error"}
        message={snackbar.open ? snackbar.message : error}
        onClose={() => {
          setSnackbar({ ...snackbar, open: false });
          dispatch(clearContractError());
        }}
      />
    </Box>
  );
};

export default ContractList;