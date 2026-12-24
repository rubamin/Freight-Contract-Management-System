import React from "react";
import { Box, Typography, Breadcrumbs, Link, Button, Paper, Stack } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";

import NavigateNextIcon from "@mui/icons-material/NavigateNext";
import HomeRoundedIcon from "@mui/icons-material/HomeRounded";

const PageHeader = ({
  title,
  subtitle,
  breadcrumbs = [],
  buttonText,
  buttonIcon,
  onButtonClick,
  actions, // optional extra nodes rendered next to the main button
}) => {
  return (
    <Paper
      elevation={0}
      sx={{
        mb: 2,
        px: { xs: 2, sm: 2.5 },
        py: 2,
        border: "1px solid",
        borderColor: "divider",
        borderLeft: "4px solid",
        borderLeftColor: "secondary.main",
        boxShadow: "none",
      }}
    >
      <Stack
        direction={{ xs: "column", md: "row" }}
        spacing={2}
        sx={{ justifyContent: "space-between", alignItems: { xs: "flex-start", md: "center" } }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Breadcrumbs
            separator={<NavigateNextIcon sx={{ fontSize: 16 }} />}
            sx={{ mb: 0.5, "& .MuiBreadcrumbs-li": { fontSize: 13 } }}
          >
            <Link
              component={RouterLink}
              to="/dashboard"
              underline="hover"
              color="text.secondary"
              sx={{ display: "flex", alignItems: "center", gap: 0.5, fontWeight: 500 }}
            >
              <HomeRoundedIcon sx={{ fontSize: 16 }} />
              Home
            </Link>

            {/* "Home" already opens the Dashboard, so a "Dashboard" crumb is not shown. */}
            {breadcrumbs.filter((item) => item.label !== "Dashboard").map((item, index) =>
              item.path ? (
                <Link
                  key={index}
                  component={RouterLink}
                  to={item.path}
                  underline="hover"
                  color="text.secondary"
                  sx={{ fontWeight: 500 }}
                >
                  {item.label}
                </Link>
              ) : (
                <Typography key={index} color="text.primary" fontWeight={600} sx={{ fontSize: 13 }}>
                  {item.label}
                </Typography>
              )
            )}
          </Breadcrumbs>

          <Typography variant="h5" sx={{ fontWeight: 700, color: "text.primary" }}>
            {title}
          </Typography>

          {subtitle && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
              {subtitle}
            </Typography>
          )}
        </Box>

        {(buttonText || actions) && (
          <Stack direction="row" spacing={1} sx={{ flexShrink: 0, flexWrap: "wrap" }}>
            {actions}
            {buttonText && (
              <Button variant="contained" startIcon={buttonIcon} onClick={onButtonClick} sx={{ px: 2.5 }}>
                {buttonText}
              </Button>
            )}
          </Stack>
        )}
      </Stack>
    </Paper>
  );
};

export default PageHeader;
