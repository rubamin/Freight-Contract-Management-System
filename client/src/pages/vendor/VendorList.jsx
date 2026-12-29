import React, { useEffect, useState } from "react";
import { 
  Box, 
  IconButton, 
  Button,
  Paper,
  TextField,
  MenuItem
} from "@mui/material";
import {
  Add,
  Edit,
  Delete,
  Visibility,
  CloudUpload
} from "@mui/icons-material";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import * as XLSX from "xlsx";
import axios from "axios";

import { fetchVendors, removeVendor } from "../../redux/slices/vendorSlice";
import useDebounce from "../../hooks/useDebounce";
import usePermissions from "../../hooks/usePermissions";

/* Common Shared UI Components */
import LoadingOverlay from "../../components/common/LoadingOverlay";
import DeleteDialog from "../../components/common/DeleteDialog";
import PageHeader from "../../components/common/PageHeader";
import PageCard from "../../components/common/PageCard";
import SearchPanel from "../../components/common/SearchPanel";
import StatusChip from "../../components/common/StatusChip";
import SkeletonTable from "../../components/common/SkeletonTable";
import EmptyState from "../../components/common/EmptyState";
import FilterPanel from "../../components/common/FilterPanel";
import CustomDataGrid from "../../components/common/CustomDataGrid";
import BulkUploadModal from "../../components/common/BulkUploadModal";
import { toBulkUploadMessage } from "../../utils/bulkUploadMessage";
import { SERVER_ORIGIN } from "../../constants/appConfig";

const VendorList = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { vendors, loading, totalRecords } = useSelector((state) => state.vendor);
  const { token } = useSelector((state) => state.auth);
  const { canAdd, canEdit, loaded: permissionsLoaded } = usePermissions();

  /* Live Search Configuration States */
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 500);

  /* Pagination Controls States */
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);

  /* Server Side Grid Sorting States */
  const [sortModel, setSortModel] = useState([
    {
      field: "VendorID",
      sort: "desc",
    },
  ]);

  /* Action Delete Dialog Flow States */
  const [deleteDialog, setDeleteDialog] = useState(false);
  const [selectedVendor, setSelectedVendor] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  /* Bulk Upload Popup Modal State */
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadProcessing, setUploadProcessing] = useState(false);
  const [uploadMessage, setUploadMessage] = useState(null);

  /* Advance Layer Filtering Controls States */
  const [showFilters, setShowFilters] = useState(false);
  // Applied status filter, and the one being picked in the filter panel.
  const [statusFilter, setStatusFilter] = useState("");
  const [draftStatusFilter, setDraftStatusFilter] = useState("");

  /* Effect Hook to Load Paginated Vendors from Server API Endpoint */
  useEffect(() => {
    dispatch(
      fetchVendors({
        page: page + 1,
        pageSize,
        search: debouncedSearch,
        status: statusFilter,
        sortField: sortModel[0]?.field || "VendorID",
        sortOrder: sortModel[0]?.sort?.toUpperCase() || "DESC",
      })
    );
  }, [dispatch, page, pageSize, debouncedSearch, statusFilter, sortModel]);

  /* Trigger Dialog Window for deleting profile record row item */
  const handleDeleteClick = (id) => {
    setSelectedVendor(id);
    setDeleteDialog(true);
  };

  /* Dispatches Async Action to confirm the delete processing loop */
  const handleDeleteConfirm = async () => {
    try {
      setDeleteLoading(true);
      const result = await dispatch(removeVendor(selectedVendor));

      if (removeVendor.fulfilled.match(result)) {
        dispatch(
          fetchVendors({
            page: page + 1,
            pageSize,
            search: debouncedSearch,
            status: statusFilter,
            sortField: sortModel[0]?.field || "VendorID",
            sortOrder: sortModel[0]?.sort?.toUpperCase() || "DESC",
          })
        );
      }
      setDeleteDialog(false);
    } finally {
      setDeleteLoading(false);
    }
  };

  /* Function to Download Excel Template matching Vendor attributes */
  const handleDownloadTemplate = () => {
    const templateData = [
      {
        VendorCode: "VEND001",
        VendorName: "Sample Transport Co.",
        Address: "123 Industrial Area, City",
        ContactPerson: "John Doe",
        Email: "sample@vendor.com",
        MobileNo: "9876543210",
        PANNo: "ABCDE1234F",
        IsActive: 1,
        GSTNumber1: "24AAAAA0000A1Z5",
        GSTNumber2: "27BBBBB1111B2Z6",
        GSTNumber3: "",
        GSTNumber4: ""
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(templateData);

    const objectKeys = Object.keys(templateData[0]);
    const columnWidths = objectKeys.map((key) => {
      const maxLength = Math.max(
        key.length,
        ...templateData.map((row) => (row[key] ? row[key].toString().length : 0))
      );
      return { wch: maxLength + 5 };
    });
    worksheet["!cols"] = columnWidths;

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "VendorTemplate");

    XLSX.writeFile(workbook, "Vendor_Bulk_Upload_Template.xlsx");
  };

  /* Handle selection of Excel file inside the modal */
  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setSelectedFile(file);
    setUploadMessage(null);
  };

  /* Handle Submission of Excel File to Backend API Endpoint */
  const handleBulkUploadSubmit = async () => {
    if (!selectedFile) {
      alert("Please select an Excel file first.");
      return;
    }

    try {
      setUploadProcessing(true);
      setUploadMessage(null);

      const formData = new FormData();
      formData.append("file", selectedFile);

      const response = await axios.post(`${SERVER_ORIGIN}/api/vendors/bulk-upload`, formData, {
        headers: {
          "Content-Type": "multipart/form-data",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
      });

      if (response.data.success) {
        const result = toBulkUploadMessage(response.data);
        setUploadMessage(result);
        // Stays open when rows failed, so the reasons can be read.
        if (result.type === "success") {
          setTimeout(() => {
            setUploadModalOpen(false);
            setSelectedFile(null);
            setUploadMessage(null);
          }, 1500);
        }

        dispatch(
          fetchVendors({
            page: page + 1,
            pageSize,
            search: debouncedSearch,
            status: statusFilter,
            sortField: sortModel[0]?.field || "VendorID",
            sortOrder: sortModel[0]?.sort?.toUpperCase() || "DESC",
          })
        );
      }
    } catch (error) {
      console.error("Bulk upload submission failed:", error);
      setUploadMessage({ 
        type: "error", 
        text: error.response?.data?.message || "Failed to upload vendors spreadsheet." 
      });
    } finally {
      setUploadProcessing(false);
    }
  };

  /* Column Structural Layout mapping properties schema */
  const columns = [
    {
      field: "VendorCode",
      headerName: "Vendor Code",
      width: 110,
      headerAlign: "center",
      align: "center",
    },
    {
      field: "VendorName",
      headerName: "Vendor Name",
      flex: 1,
      minWidth: 160,
    },
    {
      field: "PANNo",
      headerName: "PAN Number",
      width: 120,
      headerAlign: "center",
      align: "center",
    },
    {
      field: "MobileNo",
      headerName: "Mobile Number",
      width: 120,
      headerAlign: "center",
      align: "center",
    },
    {
      field: "Email",
      headerName: "Email Address",
      flex: 1,
      minWidth: 200,
    },
    {
      field: "IsActive",
      headerName: "Status",
      width: 110,
      headerAlign: "center",
      align: "center",
      renderCell: (params) => (
        <StatusChip status={params.value ? "active" : "inactive"} />
      ),
    },
    {
      field: "Action",
      headerName: "Actions",
      width: 140,
      sortable: false,
      filterable: false,
      align: "center",
      headerAlign: "center",
      renderCell: (params) => (
        <Box sx={{ display: "flex", justifyContent: "center", gap: 0.5 }}>
          <IconButton
            color="primary"
            size="small"
            onClick={() => navigate(`/vendors/view/${params.row.VendorID}`)}
          >
            <Visibility fontSize="small" />
          </IconButton>

          <IconButton
            color="warning"
            size="small"
            onClick={() => navigate(`/vendors/edit/${params.row.VendorID}`)}
            sx={{ display: permissionsLoaded && canEdit("vendors") ? "inline-flex" : "none" }}
          >
            <Edit fontSize="small" />
          </IconButton>

          <IconButton
            color="error"
            size="small"
            onClick={() => handleDeleteClick(params.row.VendorID)}
          >
            <Delete fontSize="small" />
          </IconButton>
        </Box>
      ),
    },
  ];

  return (
    <Box 
      className="page-container" 
      sx={{ 
        width: "100%", 
        display: "flex", 
        flexDirection: "column",
        boxSizing: "border-box"
      }}
    >
      {/* Header with Add Vendor - same layout as the other masters */}
      <PageHeader 
          title="Vendor Master"
          subtitle="Manage all vendor records from a single place."
          breadcrumbs={[
            { label: "Dashboard", path: "/dashboard" },
            { label: "Master" },
            { label: "Vendor" },
          ]}
          buttonText="Add Vendor"
          buttonIcon={<Add />}
          onButtonClick={() => navigate("/vendors/add")}
        />


      {/* Search + Bulk Upload, same as Destination Master */}
      <Paper sx={{ p: 2, mb: 2 }}>
      <SearchPanel
        sx={{ mb: 0 }}
        value={search}
        onChange={(e) => {
          // A new search starts again from the first page.
          setPage(0);
          setSearch(e.target.value);
        }}
        placeholder="Search Vendor Name, Vendor Code, PAN, GST, Mobile or Email..."
        onRefresh={() =>
          dispatch(
            fetchVendors({
              page: page + 1,
              pageSize,
              search: debouncedSearch,
              status: statusFilter,
              sortField: sortModel[0]?.field || "VendorID",
              sortOrder: sortModel[0]?.sort?.toUpperCase() || "DESC",
            })
          )
        }
        onFilter={() => setShowFilters((prev) => !prev)}
      >
        {permissionsLoaded && canAdd("vendors") && (
          <Button
            variant="outlined"
            startIcon={<CloudUpload />}
            sx={{ whiteSpace: "nowrap", flexShrink: 0 }}
            onClick={() => setUploadModalOpen(true)}
          >
            Bulk Upload
          </Button>
        )}
      </SearchPanel>
      </Paper>

      {/* Filters context expansion container wrapper panel node */}
      <FilterPanel
        open={showFilters}
        onApply={() => {
          setPage(0);
          setStatusFilter(draftStatusFilter);
        }}
        onReset={() => {
          setPage(0);
          setSearch("");
          setDraftStatusFilter("");
          setStatusFilter("");
        }}
      >
        <TextField
          select
          size="small"
          label="Status"
          value={draftStatusFilter}
          onChange={(e) => setDraftStatusFilter(e.target.value)}
          sx={{ minWidth: 220 }}
        >
          <MenuItem value="">All</MenuItem>
          <MenuItem value="active">Active</MenuItem>
          <MenuItem value="inactive">Inactive</MenuItem>
        </TextField>
      </FilterPanel>

      {/* Master Content Data Table Display Card component using CustomDataGrid */}
      <PageCard
        sx={{
          width: "100%",
          borderRadius: 1.5,
          overflow: "hidden",
          p: 0,
        }}
      >
        {loading ? (
          <SkeletonTable rows={10} columns={7} />
        ) : vendors.length === 0 ? (
          <EmptyState
            title="No Vendors Found"
            description="There are no vendors available. Start by adding your first vendor."
            buttonText="Add Vendor"
            buttonIcon={<Add />}
            onButtonClick={() => navigate("/vendors/add")}
          />
        ) : (
          <CustomDataGrid
            rows={vendors}
            columns={columns}
            getRowId={(row) => row.VendorID}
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
        )}
      </PageCard>

      {/* Bulk Upload Modal Component using BulkUploadModal */}
      <BulkUploadModal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        title="Bulk Vendor Upload via Excel"
        description="Download the standard template containing fields for Vendor attributes and up to 4 GST numbers, fill in your records, and upload the completed spreadsheet below."
        onDownloadTemplate={handleDownloadTemplate}
        selectedFile={selectedFile}
        onFileSelect={handleFileSelect}
        uploadMessage={uploadMessage}
        uploadProcessing={uploadProcessing}
        onSubmit={handleBulkUploadSubmit}
      />

      {/* Item Delete Record action verification popup prompt window dialog */}
      <DeleteDialog
        open={deleteDialog}
        loading={deleteLoading}
        title="Delete Vendor"
        message="Are you sure you want to delete this vendor?"
        onClose={() => setDeleteDialog(false)}
        onConfirm={handleDeleteConfirm}
      />

      {/* Global blocking transparent loader dashboard spinner overlay */}
      <LoadingOverlay open={loading} message="Loading Vendors..." />
    </Box>
  );
};

export default VendorList;