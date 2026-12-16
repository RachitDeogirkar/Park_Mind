import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ParkMindProvider, useParkMind } from '@/services/ParkMindContext';
import { ToastContainer } from '@/components/common/ToastContainer';

import { DriverLayout } from '@/layouts/DriverLayout';
import { AdminLayout } from '@/layouts/AdminLayout';

import { LandingLoginPage } from '@/pages/auth/LandingLoginPage';
import { UserHomePage } from '@/pages/driver/UserHomePage';
import { InteractiveMapPage } from '@/pages/driver/InteractiveMapPage';
import { ZoneDetailsPage } from '@/pages/driver/ZoneDetailsPage';
import { SessionsPage } from '@/pages/driver/SessionsPage';
import { SavedLocationsPage } from '@/pages/driver/SavedLocationsPage';
import { NotificationsPage } from '@/pages/driver/NotificationsPage';
import { ProfileSettingsPage } from '@/pages/driver/ProfileSettingsPage';
import { EmergencyInfoPage } from '@/pages/driver/EmergencyInfoPage';

import { AdminLoginPage } from '@/pages/admin/AdminLoginPage';
import { AdminOverviewPage } from '@/pages/admin/AdminOverviewPage';
import { AdminMapPage } from '@/pages/admin/AdminMapPage';
import { ZoneManagementPage } from '@/pages/admin/ZoneManagementPage';
import { OccupancyAnalyticsPage } from '@/pages/admin/OccupancyAnalyticsPage';
import { UserReportsPage } from '@/pages/admin/UserReportsPage';
import { DemandHeatmapPage } from '@/pages/admin/DemandHeatmapPage';
import { PredictionAnalyticsPage } from '@/pages/admin/PredictionAnalyticsPage';
import { AdminSettingsPage } from '@/pages/admin/AdminSettingsPage';

const AdminProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authRole } = useParkMind();
  if (authRole !== 'admin') {
    return <Navigate to="/admin/login" replace />;
  }
  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <ParkMindProvider>
      <BrowserRouter>
        <ToastContainer />
        <Routes>
          {/* Public / Auth */}
          <Route path="/" element={<LandingLoginPage />} />
          <Route path="/login" element={<LandingLoginPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />

          {/* User / Driver Dashboard */}
          <Route path="/driver" element={<DriverLayout />}>
            <Route index element={<Navigate to="/driver/home" replace />} />
            <Route path="home" element={<UserHomePage />} />
            <Route path="map" element={<InteractiveMapPage />} />
            <Route path="zones/:zoneId" element={<ZoneDetailsPage />} />
            <Route path="sessions" element={<SessionsPage />} />
            <Route path="saved" element={<SavedLocationsPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="profile" element={<ProfileSettingsPage />} />
            <Route path="emergency" element={<EmergencyInfoPage />} />
          </Route>

          {/* Protected Admin / Municipal Dashboard */}
          <Route
            path="/admin"
            element={
              <AdminProtectedRoute>
                <AdminLayout />
              </AdminProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/admin/overview" replace />} />
            <Route path="overview" element={<AdminOverviewPage />} />
            <Route path="map" element={<AdminMapPage />} />
            <Route path="zones" element={<ZoneManagementPage />} />
            <Route path="analytics" element={<OccupancyAnalyticsPage />} />
            <Route path="reports" element={<UserReportsPage />} />
            <Route path="heatmap" element={<DemandHeatmapPage />} />
            <Route path="predictions" element={<PredictionAnalyticsPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ParkMindProvider>
  );
};

export default App;
