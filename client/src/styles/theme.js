import { createTheme } from "@mui/material/styles";

// App color tokens (the original navy / blue theme). Navy is the primary
// (buttons, titles), blue is the accent (active nav item, highlights).
// Pages can reference theme.palette.brand.* / theme.palette.sidebar.*
// instead of hex codes.
const NAVY = "#1E3A8A";
const NAVY_DARK = "#1E40AF";
const ACCENT_BLUE = "#2563EB";
const ACCENT_BLUE_DARK = "#1D4ED8";
const ACCENT_BLUE_SOFT = "#EFF6FF";
const TEXT_PRIMARY = "#1F2937";

const SIDEBAR_BACKGROUND = "#1E293B";
const SIDEBAR_TEXT_MUTED = "#CBD5E1";

const BORDER = "#E5E7EB";
const RADIUS = 4; // base corner radius; sx `borderRadius: 1.5` = 6px

const theme = createTheme({
  palette: {
    mode: "light",

    primary: {
      main: NAVY,
      light: "#3B82F6",
      dark: NAVY_DARK,
      contrastText: "#FFFFFF",
    },

    secondary: {
      main: ACCENT_BLUE,
      light: "#60A5FA",
      dark: ACCENT_BLUE_DARK,
      contrastText: "#FFFFFF",
    },

    brand: {
      navy: NAVY,
      blue: ACCENT_BLUE,
      blueSoft: ACCENT_BLUE_SOFT,
    },

    sidebar: {
      background: SIDEBAR_BACKGROUND,
      textMuted: SIDEBAR_TEXT_MUTED,
      activeItem: ACCENT_BLUE,
      activeBar: "#FFFFFF",
      hover: "rgba(255, 255, 255, 0.08)",
    },

    background: {
      default: "#F4F7FC",
      paper: "#FFFFFF",
    },

    text: {
      primary: TEXT_PRIMARY,
      secondary: "#6B7280",
    },

    divider: BORDER,

    success: { main: "#16A34A" },
    warning: { main: "#D97706" },
    error: { main: "#DC2626" },
    info: { main: "#0369A1" },
  },

  shape: {
    borderRadius: RADIUS,
  },

  typography: {
    fontFamily: ["Poppins", "Roboto", "Helvetica", "Arial", "sans-serif"].join(","),
    h1: { fontSize: "2.25rem", fontWeight: 700 },
    h2: { fontSize: "1.875rem", fontWeight: 700 },
    h3: { fontSize: "1.625rem", fontWeight: 700 },
    h4: { fontSize: "1.375rem", fontWeight: 700 },
    h5: { fontSize: "1.2rem", fontWeight: 600 },
    h6: { fontSize: "1rem", fontWeight: 600 },
    subtitle1: { fontWeight: 500 },
    body1: { fontSize: "0.92rem" },
    body2: { fontSize: "0.85rem", color: "#6B7280" },
    button: { textTransform: "none", fontWeight: 600 },
  },

  shadows: [
    "none",
    "0 1px 2px rgba(17,24,39,0.05)",
    "0 1px 3px rgba(17,24,39,0.07)",
    "0 2px 6px rgba(17,24,39,0.07)",
    "0 4px 10px rgba(17,24,39,0.08)",
    "0 6px 14px rgba(17,24,39,0.09)",
    "0 8px 18px rgba(17,24,39,0.10)",
    "0 10px 22px rgba(17,24,39,0.11)",
    "0 12px 26px rgba(17,24,39,0.12)",
    "0 14px 30px rgba(17,24,39,0.13)",
    "0 16px 34px rgba(17,24,39,0.14)",
    "0 18px 38px rgba(17,24,39,0.15)",
    "0 20px 42px rgba(17,24,39,0.16)",
    "0 22px 46px rgba(17,24,39,0.17)",
    "0 24px 50px rgba(17,24,39,0.18)",
    "0 26px 54px rgba(17,24,39,0.19)",
    "0 28px 58px rgba(17,24,39,0.20)",
    "0 30px 62px rgba(17,24,39,0.21)",
    "0 32px 66px rgba(17,24,39,0.22)",
    "0 34px 70px rgba(17,24,39,0.23)",
    "0 36px 74px rgba(17,24,39,0.24)",
    "0 38px 78px rgba(17,24,39,0.25)",
    "0 40px 82px rgba(17,24,39,0.26)",
    "0 42px 86px rgba(17,24,39,0.27)",
    "0 44px 90px rgba(17,24,39,0.28)",
  ],

  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: "#F4F7FC",
          margin: 0,
          padding: 0,
        },
      },
    },

    // Flat cards: hairline border + very light shadow, small corners.
    MuiPaper: {
      styleOverrides: {
        root: {
          borderRadius: 6,
          boxShadow: "0 1px 3px rgba(17,24,39,0.06)",
        },
        outlined: {
          boxShadow: "none",
          borderColor: BORDER,
        },
      },
    },

    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 6,
          border: `1px solid ${BORDER}`,
          boxShadow: "0 1px 3px rgba(17,24,39,0.06)",
        },
      },
    },

    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: RADIUS,
          minHeight: 38,
          fontWeight: 600,
          paddingLeft: 16,
          paddingRight: 16,
        },
        sizeSmall: { minHeight: 32 },
      },
    },

    MuiIconButton: {
      styleOverrides: { root: { borderRadius: RADIUS } },
    },

    MuiTextField: {
      defaultProps: { variant: "outlined", size: "small" },
    },

    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: RADIUS,
          background: "#FFFFFF",
        },
      },
    },

    // Tables: square corners, sticky-friendly solid header, compact rows.
    MuiTableContainer: {
      styleOverrides: {
        root: {
          borderRadius: 0,
          overflowY: "auto",
        },
      },
    },

    MuiTableHead: {
      styleOverrides: {
        root: {
          "& .MuiTableCell-head": {
            backgroundColor: "#F3F4F6",
            color: TEXT_PRIMARY,
            fontWeight: 700,
            fontSize: "0.8rem",
            whiteSpace: "nowrap",
            borderBottom: `1px solid ${BORDER}`,
          },
        },
      },
    },

    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: "#EEF0F3" },
      },
    },

    MuiTableRow: {
      styleOverrides: {
        root: {
          "&.MuiTableRow-hover:hover": { backgroundColor: "#F9FAFB" },
        },
      },
    },

    MuiDataGrid: {
      styleOverrides: {
        root: {
          borderRadius: 0,
          border: 0,
          "--DataGrid-containerBackground": "#F3F4F6",
        },
        columnHeaderTitle: { fontWeight: 700, fontSize: "0.8rem" },
      },
    },

    MuiChip: {
      styleOverrides: {
        root: { borderRadius: RADIUS, fontWeight: 500 },
      },
    },

    MuiAlert: {
      styleOverrides: { root: { borderRadius: RADIUS } },
    },

    MuiDialog: {
      styleOverrides: { paper: { borderRadius: 8 } },
    },

    MuiDialogTitle: {
      styleOverrides: { root: { fontWeight: 700, fontSize: "1.05rem" } },
    },

    MuiMenu: {
      styleOverrides: { paper: { borderRadius: 6 } },
    },

    MuiTooltip: {
      styleOverrides: { tooltip: { borderRadius: RADIUS } },
    },

    MuiDrawer: {
      styleOverrides: { paper: { borderRadius: 0 } },
    },

    MuiTab: {
      styleOverrides: { root: { textTransform: "none", fontWeight: 600 } },
    },
  },
});

export default theme;
