import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import AuthLayout from '../Layout/AuthLayout';
import Home from '../Screen/Home/Home';
import Sales from '../Screen/Sales/Sales';
import Users from '../Screen/Users/Users';
import Marketing from '../Screen/Marketing/Marketing';
import Resumes from '../Screen/Resumes/Resumes';
import BGC from '../Screen/BGC/BGC';
import Placement from '../Screen/Placement/Placement';
import Pipeline from '../Screen/Pipeline/Pipeline';
import { getCurrentUserType, isManagementType } from '../Utils/roles';
import Attendance from '../Screen/Attendance/Attendance';
import GBTConnect from '../Screen/GBTConnect/GBTConnect';
import Profile from '../Screen/Profile/Profile';
import SystemLogs from '../Screen/Logs/SystemLogs';
import Applications from '../Screen/Applications/Applications';
import Meet from '../Screen/Meet/Meet';
import Activity from '../Screen/Activity/Activity';
import Mail from '../Screen/Office/Mail/Mail';
import Docs from '../Screen/Office/Docs/Docs';
import Sheets from '../Screen/Office/Sheets/Sheets';
import CallProvider from '../Calls/CallProvider';
import PersonalHome from '../Screen/Home/PersonalHome';
import { isPersonal } from '../Utils/workspace';

export default function Auth() {
  const userType = getCurrentUserType();
  const mgmt = isManagementType(userType);

  // Personal spaces: just Docs, Sheets, Mail and the profile (no chat, calls or company pages)
  if (isPersonal()) {
    return (
      <AuthLayout>
        <Routes>
          <Route path="/" element={<PersonalHome />} />
          <Route path="/Home" element={<PersonalHome />} />
          <Route path="/Profile" element={<Profile />} />
          <Route path="/Mail" element={<Mail />} />
          <Route path="/Mail/:folder" element={<Mail />} />
          <Route path="/Mail/:folder/:thread" element={<Mail />} />
          <Route path="/Docs" element={<Docs />} />
          <Route path="/Docs/:id" element={<Docs />} />
          <Route path="/Sheets" element={<Sheets />} />
          <Route path="/Sheets/:id" element={<Sheets />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <CallProvider>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/Home" element={<Home />} />
        <Route path="/Profile" element={<Profile />} />
        <Route path="/Pipeline" element={<Pipeline />} />
        <Route path="/Attendance" element={<Attendance />} />
        <Route path="/Attendees" element={<Navigate to="/Attendance" replace />} />
        <Route path="/Attendies" element={<Navigate to="/Attendance" replace />} />
        <Route path="/Users" element={<Users />} />
        <Route path="/GBTConnect" element={<GBTConnect />} />
        <Route path="/Activity" element={<Activity />} />
        <Route path="/Mail" element={<Mail />} />
        <Route path="/Mail/:folder" element={<Mail />} />
        <Route path="/Mail/:folder/:thread" element={<Mail />} />
        <Route path="/Docs" element={<Docs />} />
        <Route path="/Docs/:id" element={<Docs />} />
        <Route path="/Sheets" element={<Sheets />} />
        <Route path="/Sheets/:id" element={<Sheets />} />
        <Route path="/Meet" element={<Meet />} />
        <Route path="/Meet/:code" element={<Meet />} />
        <Route path="/Chat" element={<Navigate to="/GBTConnect" replace />} />
        <Route path="/Connect" element={<Navigate to="/GBTConnect" replace />} />

        {/* Department screens — the server decides who may load data in each */}
        <Route path="/Sales" element={<Sales />} />
        <Route path="/Resumes" element={<Resumes />} />
        <Route path="/Resume" element={<Navigate to="/Resumes" replace />} />
        {/* Marketing: Admin, HR and Managers only — staff (type 4) are sent to the dashboard */}
        <Route path="/Marketing" element={mgmt ? <Marketing /> : <Navigate to="/" replace />} />
        <Route path="/Applications" element={<Applications />} />
        <Route path="/Placement" element={<Placement />} />
        <Route path="/BGC" element={<BGC />} />

        {/* HR / Managers directories are filtered views of Users */}
        {mgmt && <Route path="/HR" element={<Users initialRoleFilter="2" />} />}
        {mgmt && <Route path="/Managers" element={<Users initialRoleFilter="3" />} />}

        {userType === 1 && <Route path="/Logs" element={<SystemLogs />} />}
        {userType === 1 && <Route path="/SystemLogs" element={<SystemLogs />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </CallProvider>
    </AuthLayout>
  );
}
