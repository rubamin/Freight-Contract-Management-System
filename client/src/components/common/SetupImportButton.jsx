import React, { useState } from "react";
import { Button, Menu, MenuItem } from "@mui/material";
import { CloudUpload } from "@mui/icons-material";

import SetupImportDialog from "./SetupImportDialog";
import { SETUP_IMPORT_INFO } from "../../constants/setupImport";

// "Bulk Upload" button of the admin set-up pages. With several types it
// opens a menu to choose what to upload.
const SetupImportButton = ({ types, onSaved, disabled }) => {
  const [anchor, setAnchor] = useState(null);
  const [openType, setOpenType] = useState(null);

  const choose = (type) => {
    setAnchor(null);
    setOpenType(type);
  };

  return (
    <>
      <Button
        variant="outlined"
        startIcon={<CloudUpload />}
        disabled={disabled}
        onClick={(event) => (types.length === 1 ? choose(types[0]) : setAnchor(event.currentTarget))}
        sx={{ whiteSpace: "nowrap", flexShrink: 0 }}
      >
        Bulk Upload
      </Button>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {types.map((type) => <MenuItem key={type} onClick={() => choose(type)}>{SETUP_IMPORT_INFO[type].label}</MenuItem>)}
      </Menu>
      {openType && <SetupImportDialog type={openType} onClose={() => setOpenType(null)} onSaved={onSaved} />}
    </>
  );
};

export default SetupImportButton;
