import { ToggleButton, ToggleButtonGroup } from "@mui/material";

const CompactTabs = ({ tabs = [], value, onChange }) => {
  if (!tabs.length) return null;
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={value}
      onChange={(_, next) => {
        if (next == null) return;
        onChange(next);
      }}
      sx={{
        width: "fit-content",
        maxWidth: "100%",
        flexWrap: "wrap",
        bgcolor: "#faf8f4",
        border: "1px solid #e7e0d4",
        gap: "2px",
        p: "2px",
        "& .MuiToggleButton-root": {
          px: 1.2,
          py: 0.35,
          textTransform: "none",
          fontSize: "0.78rem",
          fontWeight: 700,
          lineHeight: 1.4,
          border: "none",
          borderRadius: "6px !important",
          color: "var(--portal-ink)",
        },
        "& .Mui-selected": {
          bgcolor: "var(--portal-primary) !important",
          color: "#fff !important",
        },
      }}
    >
      {tabs.map((tab) => (
        <ToggleButton key={tab.value} value={tab.value}>
          {tab.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
};

export default CompactTabs;
