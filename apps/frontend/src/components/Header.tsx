// Header component
import { AppBar, Toolbar, Typography, Button, IconButton, Menu, MenuItem, Avatar, Box } from "@mui/material";
import { Menu as MenuIcon, Dashboard, Inventory, Explore, VideoCall, Analytics, Settings, Logout } from "@mui/icons-material";
import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { Link } from "react-router-dom";

const menuItems = [
  { path: "/dashboard", label: "Dashboard", icon: <Dashboard /> },
  { path: "/products", label: "Products", icon: <Inventory /> },
  { path: "/demos", label: "Demos", icon: <VideoCall /> },
  { path: "/analytics", label: "Analytics", icon: <Analytics /> },
  { path: "/settings", label: "Settings", icon: <Settings /> },
];

export function Header() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [mobileMenu, setMobileMenu] = useState(false);

  const handleProfileMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
    setMobileMenu(false);
  };

  const handleLogout = () => {
    logout();
    handleMenuClose();
    navigate("/login");
  };

  return (
    <AppBar position="sticky" elevation={1} sx={{ zIndex: 1200 }}>
      <Toolbar>
        <Box sx={{ flexGrow: 1, display: "flex", alignItems: "center", gap: 2 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, color: "primary.main" }}>
            MetaMate
          </Typography>
          <Box sx={{ display: { xs: "none", md: "flex" }, gap: 1 }}>
            {menuItems.map(item => (
              <Button
                key={item.path}
                component={Link}
                to={item.path}
                startIcon={item.icon}
                sx={{
                  textTransform: "none",
                  color: location.pathname === item.path ? "primary.main" : "inherit",
                  fontWeight: location.pathname === item.path ? 600 : 400,
                }}
              >
                {item.label}
              </Button>
            ))}
          </Box>
        </Box>
        
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <IconButton onClick={() => setMobileMenu(true)} sx={{ display: { xs: "block", md: "none" } }}>
            <MenuIcon />
          </IconButton>
          
          <IconButton onClick={handleProfileMenuOpen} aria-label="account">
            <Avatar sx={{ width: 32, height: 32, fontSize: "0.875rem" }}>
              {user?.name?.charAt(0).toUpperCase() || "U"}
            </Avatar>
          </IconButton>
        </Box>
      </Toolbar>
      
      {/* Mobile Menu */}
      {mobileMenu && (
        <Box sx={{ position: "absolute", top: 64, right: 0, left: 0, bgcolor: "background.paper", boxShadow: 3, p: 2, display: "flex", flexDirection: "column", gap: 1 }}>
          {menuItems.map(item => (
            <Button
              key={item.path}
              component={Link}
              to={item.path}
              startIcon={item.icon}
              onClick={handleMenuClose}
              sx={{ justifyContent: "flex-start", textTransform: "none" }}
            >
              {item.label}
            </Button>
          ))}
          <Button onClick={handleLogout} startIcon={<Logout />} sx={{ justifyContent: "flex-start", textTransform: "none" }}>
            Logout
          </Button>
        </Box>
      )}
      
      {/* Profile Menu */}
      <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={handleMenuClose} transformOrigin={{ horizontal: "right", vertical: "top" }} anchorOrigin={{ horizontal: "right", vertical: "bottom" }}>
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="body2" color="text.secondary">{user?.email}</Typography>
          <Typography variant="subtitle2">{user?.role}</Typography>
        </Box>
        <MenuItem onClick={handleLogout}><Logout sx={{ mr: 1 }} /> Logout</MenuItem>
      </Menu>
    </AppBar>
  );
}