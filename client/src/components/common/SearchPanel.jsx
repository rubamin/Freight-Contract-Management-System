import React from "react";
import { Box, TextField, InputAdornment, IconButton } from "@mui/material";
import { Search, Refresh, FilterList } from "@mui/icons-material";

// children: extra actions (e.g. a Bulk Upload button) shown after the icons.
const SearchPanel = ({ value, onChange, placeholder, onRefresh, onFilter, children, sx = {} }) => {
  return (
    <Box sx={{ display: "flex", gap: 2, mb: 3, width: "100%", alignItems: "center", ...sx }}>
      <TextField
        fullWidth
        placeholder={placeholder || "Search..."}
        value={value}
        onChange={onChange}
        size="small"
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <Search color="action" />
              </InputAdornment>
            ),
          },
        }}
        sx={{ background: "#fff", borderRadius: 1.5 }}
      />

      {onRefresh && (
        <IconButton onClick={onRefresh} color="primary" sx={{ border: "1px solid #E2E8F0", borderRadius: 1.5 }}>
          <Refresh />
        </IconButton>
      )}

      {onFilter && (
        <IconButton onClick={onFilter} color="primary" sx={{ border: "1px solid #E2E8F0", borderRadius: 1.5 }}>
          <FilterList />
        </IconButton>
      )}

      {children}
    </Box>
  );
};

export default SearchPanel;