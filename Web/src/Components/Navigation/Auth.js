import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import AuthLayout from '../Layout/AuthLayout';
import Home from '../Screen/Home/Home';
import Sales from '../Screen/Sales/Sales';
import HR from '../Screen/HR/HR';
import Managers from '../Screen/Managers/Managers';
import Users from '../Screen/Users/Users';
import Marketing from '../Screen/Marketing/Marketing';
import Resumes from '../Screen/Resumes/Resumes';
import BGC from '../Screen/BGC/BGC';
import Placement from '../Screen/Placement/Placement';
import Attendance from '../Screen/Attendance/Attendance';
import GBTConnect from '../Screen/GBTConnect/GBTConnect';
import Profile from '../Screen/Profile/Profile';
import SystemLogs from '../Screen/Logs/SystemLogs';

export default function Auth() {
  const userType = parseInt(localStorage.getItem('userType') || '1', 10);

  return (
    <AuthLayout>
      <Routes>
        {/* Core Accessible Routes */}
        <Route path="/" element={<Home />} />
        <Route path="/Home" element={<Home />} />
        <Route path="/Profile" element={<Profile />} />
        <Route path="/Attendance" element={<Attendance />} />
        <Route path="/Attendees" element={<Attendance />} />
        <Route path="/Attendies" element={<Attendance />} />
        <Route path="/Users" element={<Users />} />
        <Route path="/GBTConnect" element={<GBTConnect />} />
        <Route path="/Chat" element={<GBTConnect />} />
        <Route path="/Connect" element={<GBTConnect />} />

        {/* Type 2 (HR) has only Dashboard, Attendance, Users */}
        {/* Type 3 (Manager) and Type 1 (Admin) get Sales, Resumes, Marketing */}
        {userType !== 2 && (
          <>
            <Route path="/Sales" element={<Sales />} />
            <Route path="/Resumes" element={<Resumes />} />
            <Route path="/Resume" element={<Resumes />} />
            <Route path="/Marketing" element={<Marketing />} />
          </>
        )}

        {/* BGC, Placement, HR, Managers are NOT accessible to Type 3 (Manager) or Type 2 (HR) */}
        {userType === 1 && (
          <>
            <Route path="/BGC" element={<BGC />} />
            <Route path="/Placement" element={<Placement />} />
            <Route path="/HR" element={<HR />} />
            <Route path="/Managers" element={<Managers />} />
          </>
        )}

        <Route path="/Projects" element={<Home />} />
        <Route path="/Finance" element={<Home />} />
        <Route path="/Logs" element={<SystemLogs />} />
        <Route path="/SystemLogs" element={<SystemLogs />} />
        <Route path="/Settings" element={<Home />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthLayout>
  );
}
