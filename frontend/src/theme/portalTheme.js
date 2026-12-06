export const THEME_PRESETS = {
  navy: {
    id: "navy",
    label: "Campus",
    hint: "Light university green",
    primary: "#0f6b4c",
    secondary: "#9a6b2f",
    navy: "#14342c",
    ink: "#1a3d34",
    header: "#0e3d32",
    sidebarFrom: "#ffffff",
    sidebarTo: "#f7f4ee",
    accent: "#e2b04a",
    bg: "#f4f1ea",
  },
  emerald: {
    id: "emerald",
    label: "Emerald",
    hint: "Calm green campus",
    primary: "#0f766e",
    secondary: "#b45309",
    navy: "#134e4a",
    ink: "#115e59",
    header: "#0f766e",
    sidebarFrom: "#ffffff",
    sidebarTo: "#f0fdfa",
    accent: "#fbbf24",
    bg: "#f3faf7",
  },
  royal: {
    id: "royal",
    label: "Royal",
    hint: "Soft academic purple",
    primary: "#6d28d9",
    secondary: "#9a3412",
    navy: "#3b0764",
    ink: "#5b21b6",
    header: "#5b21b6",
    sidebarFrom: "#ffffff",
    sidebarTo: "#f5f3ff",
    accent: "#e9d5ff",
    bg: "#f6f4fb",
  },
  slate: {
    id: "slate",
    label: "Slate",
    hint: "Quiet grey workspace",
    primary: "#334155",
    secondary: "#0369a1",
    navy: "#0f172a",
    ink: "#1e293b",
    header: "#1e293b",
    sidebarFrom: "#ffffff",
    sidebarTo: "#f8fafc",
    accent: "#7dd3fc",
    bg: "#f4f6f8",
  },
};

export const resolveTheme = (themeId) => THEME_PRESETS[themeId] || THEME_PRESETS.navy;

export const applyPortalCssVars = (branding) => {
  const palette = resolveTheme(branding?.theme);
  const root = document.documentElement;
  const vars = {
    "--portal-primary": palette.primary,
    "--portal-secondary": palette.secondary,
    "--portal-navy": palette.navy,
    "--portal-ink": palette.ink,
    "--portal-header": palette.header,
    "--portal-sidebar-from": palette.sidebarFrom,
    "--portal-sidebar-to": palette.sidebarTo,
    "--portal-accent": palette.accent,
    "--portal-bg": palette.bg,
  };
  Object.entries(vars).forEach(([key, value]) => root.style.setProperty(key, value));
  document.title = `${branding?.tagline || palette.label} | ${branding?.university_name || ""}`.replace(/\s+\|\s+$/, "");
};

export const buildMuiThemeOptions = (branding) => {
  const palette = resolveTheme(branding?.theme);
  return {
    shape: { borderRadius: 12 },
    palette: {
      primary: { main: palette.primary },
      secondary: { main: palette.secondary },
      background: { default: palette.bg, paper: "#ffffff" },
      text: { primary: palette.navy, secondary: "#5f6b62" },
    },
    typography: {
      fontFamily: '"Plus Jakarta Sans", Inter, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif',
      fontSize: 15,
      h6: { fontWeight: 800 },
      subtitle1: { fontWeight: 700 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: { background: palette.bg },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            backgroundImage: "none",
            boxShadow: "0 1px 2px rgba(20, 40, 30, 0.05)",
          },
        },
      },
      MuiButton: {
        styleOverrides: {
          root: {
            fontSize: "0.9rem",
            textTransform: "none",
            borderRadius: 8,
            fontWeight: 700,
            boxShadow: "none",
          },
          contained: {
            boxShadow: "none",
            "&:hover": { boxShadow: "none" },
          },
          outlined: { borderColor: "#d9d1c3" },
        },
      },
      MuiIconButton: {
        styleOverrides: { root: { borderRadius: 8 } },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            backgroundColor: "#fff",
            "& .MuiOutlinedInput-notchedOutline": { borderColor: "#ddd4c6" },
            "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: palette.primary },
            "&.Mui-focused": { boxShadow: `0 0 0 3px ${palette.primary}22` },
          },
        },
      },
      MuiSelect: {
        styleOverrides: { select: { fontWeight: 600 } },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            borderRadius: 6,
            margin: "2px 6px",
            fontSize: "0.9rem",
            "&.Mui-selected": { backgroundColor: `${palette.primary}16` },
          },
        },
      },
      MuiChip: {
        styleOverrides: { root: { fontWeight: 700, borderRadius: 999 } },
      },
      MuiTab: {
        styleOverrides: { root: { textTransform: "none", fontWeight: 700, minHeight: 40 } },
      },
      MuiTabs: {
        styleOverrides: { root: { minHeight: 40 } },
      },
      MuiTableRow: {
        styleOverrides: {
          root: { "&:hover": { backgroundColor: `${palette.primary}0c` } },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          head: {
            fontWeight: 700,
            color: palette.ink,
            background: "#faf8f4",
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            borderRadius: 10,
            border: "1px solid #e7e0d4",
            boxShadow: "0 12px 28px rgba(20, 40, 30, 0.1)",
          },
        },
      },
    },
  };
};
