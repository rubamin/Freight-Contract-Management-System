import React from "react";
import { Box, Paper, Typography, Stack } from "@mui/material";
import { Outlet } from "react-router-dom";
import { APP_NAME, COMPANY_NAME, LOGO_URL } from "../constants/branding";

const AuthLayout = () => {
  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        overflowY: "auto",
        bgcolor: "#F4F7FC",
        // Subtle charcoal band behind the card, echoing the logo colors.
        backgroundImage: "linear-gradient(180deg, #1E3A8A 0, #2563EB 42vh, #F4F7FC 42vh)",
        p: 2,
      }}
    >
      <Paper
        elevation={0}
        sx={{
          width: "100%",
          maxWidth: 440,
          borderRadius: "8px",
          overflow: "hidden",
          border: "1px solid #E5E7EB",
          boxShadow: "0 16px 40px rgba(17, 24, 39, 0.18)",
        }}
      >
        {/* Brand accent strip */}
        <Box sx={{ height: 4, bgcolor: "secondary.main" }} />

        <Box sx={{ p: { xs: 3, sm: 5 } }}>
          <Stack spacing={1.5} sx={{ alignItems: "center", mb: 4 }}>
            <Box
              component="img"
              src={LOGO_URL}
              alt={`${COMPANY_NAME} logo`}
              sx={{ height: 52, width: "auto", maxWidth: "100%" }}
            />
            <Typography
              variant="subtitle1"
              sx={{
                fontWeight: 600,
                color: "text.secondary",
                textAlign: "center",
                letterSpacing: 0.2,
              }}
            >
              {APP_NAME}
            </Typography>
          </Stack>

          {/* Login, Forgot / Set / Reset password */}
          <Outlet />
        </Box>
      </Paper>
    </Box>
  );
};

export default AuthLayout;
